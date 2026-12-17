/**
 * Hydrogen management: steam methane reformer (SMR) + high-temperature shift + PSA, and the refinery H2 network.
 *
 * SMR outlet and HTS outlet are at CHEMICAL EQUILIBRIUM computed from the component database (no fitted yields):
 *   (1) CH4 + H2O <=> CO + 3 H2      K1 = exp(-dG1/RT)  (ideal gas, 1 bar standard state)
 *   (2) CO  + H2O <=> CO2 + H2       K2 = exp(-dG2/RT)
 * with an approach-to-equilibrium temperature [A]. C2+ in natural gas is assumed fully reformed (pre-reformer),
 * so the initial state is written in CH4 / H2 (H2 may start negative; the extents restore it). Extents are solved
 * by nested Brent iterations (Smith and Missen, R-SMITH-MISSEN).
 * PSA: H2 recovery and product purity are ASSUMPTIONS [A] (typical public ranges 85-90 %, 99.9 mol%).
 * Furnace: absorbed duty = H(syngas, T_out) - H(feed, T_in) on the formation basis (the reaction heat is inside);
 * fired heat = duty / radiant efficiency; PSA tail gas is burnt first, natural gas makes up the rest.
 * CO2 = every carbon atom of feed + fuel (element balance), split into "process" and "combustion" CO2.
 */
import { Stream } from "../stream/stream";
import { COMPONENTS, IDX, comp, gApparent, hIG } from "../thermo/db";
import { R } from "../core/constants";
import { brent } from "../core/numerics";
import { SimError, SimWarning } from "../core/errors";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { kpi, unitResult } from "./common";
import type { UnitResult } from "../unitops/types";

export const SMR_PARAMS: ParamSet = {
  Tout: P(860, "C", "A", "Reformer tube outlet temperature", 750, 920),
  Pout: P(25, "bar", "A", "Reformer outlet pressure", 10, 40),
  SC: P(3.0, "mol/mol", "A", "Steam to carbon ratio", 2.0, 5),
  Tin: P(540, "C", "A", "Mixed feed inlet temperature", 450, 650),
  approach: P(10, "K", "A", "Approach to SMR equilibrium (K evaluated at T_out - approach)", 0, 40),
  Thts: P(370, "C", "A", "High-temperature shift outlet temperature", 320, 450),
  psaRec: P(88, "%", "A", "PSA hydrogen recovery", 70, 95),
  psaPurity: P(99.9, "mol%", "A", "PSA product purity (balance CH4)", 95, 99.999),
  radEff: P(50, "%", "A", "Radiant efficiency (absorbed / fired, LHV)", 35, 60),
  xCH4: P(93, "mol%", "A", "Natural gas CH4 (generic composition)", 70, 100),
  xC2H6: P(4, "mol%", "A", "Natural gas C2H6", 0, 15),
  xC3H8: P(1, "mol%", "A", "Natural gas C3H8", 0, 8),
  xCO2: P(1, "mol%", "A", "Natural gas CO2", 0, 10),
  steamCredit: P(2.6, "MJ/kg", "A", "Waste heat per kg of HP steam raised (BFW to 40 bar superheated)", 2, 3.5),
};

/** Lower heating value of a gas stream, W (combustion to CO2, H2O vapour, SO2, N2 at 25 C), from Hf298. */
export function lhvW(s: Stream): number {
  let q = 0;
  const hf = (id: string) => COMPONENTS[IDX[id]].Hf298;
  for (let j = 0; j < COMPONENTS.length; j++) {
    const n = s.d[j] / (COMPONENTS[j].MW / 1000); // mol/s
    if (n <= 0) continue;
    const c = COMPONENTS[j], a = c.atoms;
    if (!a.C && !a.H && !a.S) continue;
    if (c.id === "H2O") continue;
    const prod = (a.C ?? 0) * hf("CO2") + ((a.H ?? 0) / 2) * hf("H2O") + (a.S ?? 0) * hf("SO2");
    q += n * (c.Hf298 - prod);
  }
  for (let i = 0; i < s.m.length; i++) if (s.m[i] > 0) q += s.m[i] * 42.5e6; // petroleum cuts: 42.5 MJ/kg [A]
  return q;
}

/** Natural gas stream with the configured generic composition. */
export function naturalGas(kgps: number, p: ReturnType<typeof reader>, T = 298.15, Pp = 30e5): Stream {
  const x: Record<string, number> = { CH4: p.si("xCH4"), C2H6: p.si("xC2H6"), C3H8: p.si("xC3H8"), CO2: p.si("xCO2") };
  x.N2 = Math.max(0, 1 - Object.values(x).reduce((a, b) => a + b, 0));
  const mw = Object.entries(x).reduce((a, [id, v]) => a + v * comp(id).MW, 0);
  const s = new Stream("Natural gas", T, Pp);
  for (const [id, v] of Object.entries(x)) s.setD(id, (kgps * v * comp(id).MW) / mw);
  return s;
}

interface Gas { CH4: number; H2O: number; CO: number; CO2: number; H2: number; N2: number }
const lnK = (rx: Record<string, number>, T: number) => -Object.entries(rx).reduce((a, [id, nu]) => a + nu * gApparent(comp(id), T), 0) / (R * T);

/** Equilibrium of reactions (1)+(2) from an initial state n0 (kmol/s) at T (K) and P (bar). */
export function smrEquilibrium(n0: Gas, T: number, Pbar: number, onlyShift = false): Gas {
  const K1 = Math.exp(lnK({ CO: 1, H2: 3, CH4: -1, H2O: -1 }, T));
  const K2 = Math.exp(lnK({ CO2: 1, H2: 1, CO: -1, H2O: -1 }, T));
  const state = (x1: number, x2: number): Gas => ({ CH4: n0.CH4 - x1, H2O: n0.H2O - x1 - x2, CO: n0.CO + x1 - x2, CO2: n0.CO2 + x2, H2: n0.H2 + 3 * x1 + x2, N2: n0.N2 });
  const tot = (g: Gas) => g.CH4 + g.H2O + g.CO + g.CO2 + g.H2 + g.N2;
  const solveX2 = (x1: number) => {
    const lo = Math.max(-(n0.CO2), -(n0.H2 + 3 * x1)) + 1e-14, hi = Math.min(n0.CO + x1, n0.H2O - x1) - 1e-14;
    const f = (x2: number) => { const g = state(x1, x2); return Math.log(g.CO2 * g.H2) - Math.log(g.CO * g.H2O) - Math.log(K2); };
    if (hi <= lo) return lo;
    return brent(f, lo, hi, 1e-15 * Math.max(1, n0.CH4 + n0.CO + n0.CO2));
  };
  if (onlyShift) return state(0, solveX2(0));
  const x1lo = Math.max(0, -n0.H2 / 3) + 1e-14, x1hi = Math.min(n0.CH4, n0.H2O) - 1e-12;
  const f1 = (x1: number) => {
    const x2 = solveX2(x1); const g = state(x1, x2); const nt = tot(g);
    return Math.log(g.CO * g.H2 ** 3) - Math.log(g.CH4 * g.H2O) + 2 * Math.log(Pbar / nt) - Math.log(K1);
  };
  const x1 = brent(f1, x1lo, x1hi, 1e-15 * Math.max(1, n0.CH4));
  return state(x1, solveX2(x1));
}

const toStream = (name: string, g: Gas, T: number, Pa: number) => {
  const s = new Stream(name, T, Pa);
  for (const [id, v] of Object.entries(g)) s.setD(id, Math.max(0, v) * comp(id).MW);
  return s;
};
const hGas = (g: Gas, T: number) => Object.entries(g).reduce((a, [id, v]) => a + v * 1000 * hIG(comp(id), T), 0); // W

export interface SmrResult {
  unit: UnitResult; h2: Stream; tailGas: Stream; ngFeed: Stream; ngFuel: Stream; flue: Stream;
  h2kgps: number; co2Process: number; co2Fuel: number; specificCO2: number; specificNG: number; steamExport: number;
  syngasDry: Record<string, number>;
}

/** Run the SMR plant for a natural-gas feed rate (kg/s). */
export function runSmr(ngFeedKgps: number, ov?: Overrides): SmrResult {
  const p = reader(SMR_PARAMS, ov);
  const warnings: SimWarning[] = [];
  if (!(ngFeedKgps > 0)) throw new SimError("U-500", "natural gas feed must be positive");
  const ng = naturalGas(ngFeedKgps, p);
  const kmol = (id: string) => ng.dk(id) / comp(id).MW;
  const C = kmol("CH4") + 2 * kmol("C2H6") + 3 * kmol("C3H8");
  const Hh = 4 * kmol("CH4") + 6 * kmol("C2H6") + 8 * kmol("C3H8");
  const steam = p.raw("SC") * C;
  const n0: Gas = { CH4: C, H2O: steam, CO: 0, CO2: kmol("CO2"), H2: Hh / 2 - 2 * C, N2: kmol("N2") };
  const Tout = p.si("Tout"), Pout = p.raw("Pout");
  const eqR = smrEquilibrium(n0, Tout - p.raw("approach"), Pout);
  const eqS = smrEquilibrium(eqR, p.si("Thts"), Pout - 1.5, true);
  // energy: reformer absorbed duty
  const steamS = Stream.of("process steam", p.si("Tin"), Pout * 1e5 + 3e5, { H2O: steam * comp("H2O").MW });
  const feedIn: Gas = { CH4: kmol("CH4"), H2O: steam, CO: 0, CO2: kmol("CO2"), H2: 0, N2: kmol("N2") };
  const Hin = hGas(feedIn, p.si("Tin")) + kmol("C2H6") * 1000 * hIG(comp("C2H6"), p.si("Tin")) + kmol("C3H8") * 1000 * hIG(comp("C3H8"), p.si("Tin"));
  const Qref = hGas(eqR, Tout) - Hin;
  const Qpgb = hGas(eqR, Tout) - hGas(eqR, p.si("Thts") - 20); // process-gas boiler + HTS feed cooling
  // PSA (dry gas): water knocked out
  const dry: Gas = { ...eqS, H2O: 0 };
  const rec = p.si("psaRec"), pur = p.si("psaPurity");
  const h2Prod = dry.H2 * rec;
  const ch4InProd = Math.min(dry.CH4, (h2Prod * (1 - pur)) / pur);
  const prod: Gas = { CH4: ch4InProd, H2O: 0, CO: 0, CO2: 0, H2: h2Prod, N2: 0 };
  const tail: Gas = { CH4: dry.CH4 - ch4InProd, H2O: 0, CO: dry.CO, CO2: dry.CO2, H2: dry.H2 - h2Prod, N2: dry.N2 };
  const h2 = toStream("SMR hydrogen (PSA product)", prod, 313.15, (Pout - 3) * 1e5);
  const tailGas = toStream("PSA tail gas", tail, 313.15, 1.3e5);
  const condensate = Stream.of("process condensate", 313.15, 20e5, { H2O: eqS.H2O * comp("H2O").MW });
  // furnace
  const fired = Qref / p.si("radEff");
  const lhvTail = lhvW(tailGas);
  const ngUnit = naturalGas(1, p);
  const lhvNG = lhvW(ngUnit); // W per kg/s
  const ngFuelKg = Math.max(0, (fired - lhvTail) / lhvNG);
  if (lhvTail > fired) warnings.push({ where: "U-500", severity: "info", message: "PSA tail gas exceeds the furnace demand: surplus to fuel gas header" });
  const ngFuel = naturalGas(ngFuelKg, p);
  // flue: everything burnt with 10 % excess air [A]
  const fuel = new Stream("SMR fuel"); fuel.addFlows(tailGas).addFlows(ngFuel);
  const e = fuel.elements();
  const kC = e.C / 12.0107, kH = e.H / 1.00794, kO = e.O / 15.9994;
  const o2 = (kC + kH / 4 - kO / 2) * 1.1;
  const flue = new Stream("SMR flue gas", 433.15, 1.02e5);
  flue.setD("CO2", kC * comp("CO2").MW); flue.setD("H2O", (kH / 2) * comp("H2O").MW); flue.setD("O2", (o2 / 1.1) * 0.1 * comp("O2").MW);
  flue.setD("N2", (o2 / 0.2095) * 0.7808 * comp("N2").MW + fuel.dk("N2")); flue.setD("Ar", (o2 / 0.2095) * 0.0093 * comp("Ar").MW);
  const air = Stream.of("SMR combustion air", 298.15, 1.02e5, { O2: o2 * comp("O2").MW, N2: (o2 / 0.2095) * 0.7808 * comp("N2").MW, Ar: (o2 / 0.2095) * 0.0093 * comp("Ar").MW });
  // carbon accounting
  const co2Process = (tail.CO2 + tail.CO + tail.CH4) * comp("CO2").MW; // all feed carbon leaves via the tail gas and is burnt
  const co2Fuel = (ngFuel.elements().C / 12.0107) * comp("CO2").MW;
  const steamProd = (Qpgb + 0.25 * fired) / (p.raw("steamCredit") * 1e6); // PGB + convection section [A] 25 % of fired heat
  const steamExport = steamProd - steam * comp("H2O").MW;
  const h2kg = h2.dk("H2");
  const dryTot = dry.CH4 + dry.CO + dry.CO2 + dry.H2 + dry.N2;
  const syngasDry = { H2: dry.H2 / dryTot, CO: dry.CO / dryTot, CO2: dry.CO2 / dryTot, CH4: dry.CH4 / dryTot, N2: dry.N2 / dryTot };
  const ch4Slip = eqR.CH4 / (eqR.CH4 + eqR.CO + eqR.CO2) ;
  const kpis = {
    ng: kpi("Natural gas (feed + fuel)", (ngFeedKgps + ngFuelKg) * 3.6, "t/h", 2),
    h2: kpi("Hydrogen product", h2kg * 3.6, "t/h", 2),
    h2Nm3: kpi("Hydrogen product", ((h2kg / 2.01588) * 22.414 * 3600) / 1000, "kNm3/h (0 C, 1 atm)", 1),
    Tout: kpi("Reformer outlet temperature", p.raw("Tout"), "degC", 0),
    slip: kpi("Methane slip (carbon basis, reformer outlet)", 100 * ch4Slip, "%", 2),
    co: kpi("CO after HTS (dry)", 100 * syngasDry.CO, "mol%", 2),
    duty: kpi("Reformer absorbed duty", Qref / 1e6, "MW", 1),
    fired: kpi("Fired heat (LHV)", fired / 1e6, "MW", 1),
    specNG: kpi("Natural gas per kg H2", (ngFeedKgps + ngFuelKg) / h2kg, "kg/kg", 2),
    specCO2: kpi("CO2 per kg H2 (process + fuel)", (co2Process + co2Fuel) / h2kg, "kg/kg", 2, "unabated grey hydrogen"),
    steam: kpi("Net HP steam export", steamExport * 3.6, "t/h", 1),
  };
  const unit = unitResult({
    id: "U-500", name: "SMR + HTS + PSA hydrogen plant",
    inlets: { ngFeed: ng, steam: steamS, ngFuel, air },
    outlets: { h2, flue, condensate },
    kpis,
    utilities: { steamHP: -steamExport, power: 0.5e3 * h2kg * 3600 /* 0.5 kWh/kg H2 [A] */ },
    warnings,
    model: { name: "Gibbs equilibrium (SMR + WGS) from DB dG, PSA split", status: "code-verified", basis: "Equilibrium constants from component DB (R-POLING-2001 data); PSA and efficiencies [A]" },
    profiles: { syngasDry },
  });
  return { unit, h2, tailGas, ngFeed: ng, ngFuel, flue, h2kgps: h2kg, co2Process, co2Fuel, specificCO2: (co2Process + co2Fuel) / h2kg, specificNG: (ngFeedKgps + ngFuelKg) / h2kg, steamExport, syngasDry };
}

/** Size the SMR for a hydrogen demand (kg/s): the model is linear in feed, so one scaling step is exact. */
export function smrForH2(h2Demand: number, ov?: Overrides): SmrResult | null {
  if (h2Demand <= 1e-9) return null;
  const unitRun = runSmr(1, ov);
  return runSmr(h2Demand / unitRun.h2kgps, ov);
}

export interface H2Node { name: string; h2: number; purity: number }
/** Refinery hydrogen balance: producers vs consumers, SMR fills the deficit (or the surplus goes to fuel). */
export function h2Balance(producers: H2Node[], consumers: H2Node[]) {
  const supply = producers.reduce((a, b) => a + b.h2, 0), demand = consumers.reduce((a, b) => a + b.h2, 0);
  return { supply, demand, deficit: Math.max(0, demand - supply), surplus: Math.max(0, supply - demand) };
}
