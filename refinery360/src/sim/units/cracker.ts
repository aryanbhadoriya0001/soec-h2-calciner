/**
 * Zone H - Steam cracker (ethylene plant): gas furnace (recycle ethane), liquid furnaces (naphtha, raffinate, UCO),
 * quench, cracked-gas compression, acetylene hydrogenation, cold-section separations.
 *
 * Ethane cracking: first-order molecular kinetics, Sundaram-Froment form (R-SF-1977) [L, verify constants]:
 *   C2H6 -> products,  k = A exp(-E/RT),  A = 4.652e13 1/s, E = 272.8 kJ/mol, X = 1 - exp(-k tau)
 * evaluated at the mean coil temperature (COT - 40 K [A]). Product carbon split per converted ethane [A].
 * Liquid feeds: lumped severity model [A]. Aromatic carbon in the feed does not crack: it goes to pyrolysis gasoline
 * (70 %) and pyrolysis fuel oil (30 %). Non-aromatic carbon is split over the products by a severity-dependent table
 * (typical public naphtha-cracking yields, R-ULLMANN-ETH ranges); the more paraffinic the feed, the more ethylene.
 * In BOTH furnaces the hydrogen product is the hydrogen left after every carbon-containing product has been formed
 * (exact C/H closure), so hydrogen-poor (aromatic) feeds automatically make less H2 and more fuel oil.
 * Cold section: component split with polymer-grade purity specs; the C2 and C3 splitters are sized by
 * Fenske-Underwood-Gilliland with relative volatilities from Peng-Robinson K-values at column conditions.
 * Ethane is recycled to extinction (converged by successive substitution).
 */
import { Stream } from "../stream/stream";
import { COMPONENTS, IDX, comp, elementMassFractions } from "../thermo/db";
import { CUT_TB_K, NCUT, carbonNumber } from "../thermo/cuts";
import { flashPT, streamEnthalpy } from "../thermo/flash";
import { R, MW_ELEM } from "../core/constants";
import { SimError, SimWarning } from "../core/errors";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { addByElement, putMolecule, putHydrocarbon, mixH } from "./chem";
import { fug } from "../unitops/column";
import { multiStage } from "../unitops/rotating";
import { kpi, settle, unitResult } from "./common";
import type { UnitResult } from "../unitops/types";

export const CRACKER_PARAMS: ParamSet = {
  COT: P(835, "C", "A", "Liquid furnace coil outlet temperature (severity)", 790, 870),
  COTgas: P(845, "C", "A", "Ethane furnace coil outlet temperature", 800, 880),
  tauGas: P(0.5, "s", "A", "Ethane furnace residence time", 0.2, 1.2),
  steamLiq: P(0.5, "kg/kg", "A", "Dilution steam, liquid feeds", 0.3, 0.9),
  steamGas: P(0.3, "kg/kg", "A", "Dilution steam, ethane", 0.2, 0.6),
  radEff: P(42, "%", "A", "Radiant efficiency (absorbed in coils / fired)", 35, 50),
  shpCredit: P(2.8, "MJ/kg", "A", "Heat per kg of super-high-pressure steam raised in TLEs + convection", 2.2, 3.5),
  shpShare: P(48, "%", "A", "Share of fired heat recovered as SHP steam", 30, 55),
  c2Purity: P(99.95, "mol%", "A", "Polymer-grade ethylene purity", 99.5, 99.99),
  c3Purity: P(99.5, "mol%", "A", "Polymer-grade propylene purity", 95, 99.9),
  cgcP: P(37, "bar", "A", "Cracked-gas compressor discharge", 30, 42),
};

const A_ETH = 4.652e13, E_ETH = 272.8e3; // Sundaram-Froment 1977 [L, verify]
/** Carbon split of converted ethane [A]. */
const ETH_C: Record<string, number> = { C2H4: 0.862, CH4: 0.05, C2H2: 0.008, C3H6: 0.024, BD: 0.03, BZ: 0.015, TOL: 0.006, "1C4=": 0.005 };
/** Non-aromatic carbon split for liquid feeds at medium severity (s = 0) and its slope per unit severity [A]. */
const LIQ_C: Record<string, [number, number]> = {
  CH4: [0.125, 0.012], C2H2: [0.006, 0.002], C2H4: [0.31, 0.022], C2H6: [0.038, 0.0], C3H6: [0.165, -0.015], C3H8: [0.004, 0],
  MA: [0.008, 0.001], BD: [0.052, -0.002], "1C4=": [0.028, -0.006], "iC4=": [0.022, -0.005], "2C4=": [0.012, -0.003], nC4: [0.004, -0.001],
  BZ: [0.07, 0.008], TOL: [0.035, 0.0], SM: [0.01, 0.001], PYG: [0.071, -0.012], PFO: [0.04, 0.007],
};

export interface CrackerResult {
  unit: UnitResult;
  products: { ethylene: Stream; propylene: Stream; h2: Stream; fuelGas: Stream; propane: Stream; crudeC4: Stream; pygas: Stream; pfo: Stream; water: Stream };
  ethaneRecycle: number; sec: number; c2fug: ReturnType<typeof fug>; c3fug: ReturnType<typeof fug>;
}

/** Ethane furnace: returns the effluent (no steam) and the conversion. */
function crackEthane(eth: Stream, COT: number, tau: number): { eff: Stream; X: number } {
  const Tm = COT - 40;
  const k = A_ETH * Math.exp(-E_ETH / (R * Tm));
  const X = 1 - Math.exp(-k * tau);
  const eff = eth.clone("ethane furnace effluent");
  const conv = eff.dk("C2H6") * X;
  eff.addD("C2H6", -conv);
  const C = conv * elementMassFractions(comp("C2H6")).C, H = conv - C;
  let hUsed = 0;
  for (const [id, f] of Object.entries(ETH_C)) hUsed += putMolecule(eff, id, f * C);
  const h2 = H - hUsed;
  if (h2 < 0) throw new SimError("U-600", "ethane cracking hydrogen balance negative");
  addByElement(eff, "H2", "H", h2);
  return { eff, X };
}

/** Liquid furnace (naphtha-type feeds): severity model with exact C/H closure. */
function crackLiquid(feed: Stream, COT: number) {
  const s = Math.max(-1.5, Math.min(1.5, (COT - 835) / 25));
  const eff = new Stream("liquid furnace effluent", COT + 273.15, 2e5);
  // feed elements; S -> H2S, N -> NH3 (caustic wash)
  const el = feed.elements();
  let Ctot = el.C, Htot = el.H;
  let Ca = 0; // aromatic carbon (cuts + discrete aromatics)
  for (let i = 0; i < NCUT; i++) if (feed.ar[i] > 0) { const ha = feed.h[i] / Math.max(1e-12, feed.hc(i)); Ca += feed.ar[i] * (1 - ha * 0.6); }
  for (const id of ["BZ", "TOL", "EB", "OX", "MX", "PX", "SM"]) Ca += feed.dk(id) * elementMassFractions(comp(id)).C;
  Ca = Math.min(Ca, 0.95 * Ctot);
  // paraffinicity of the non-aromatic part (P share of hydrocarbon) raises ethylene [A]
  let pMass = 0, hcMass = 0;
  for (let i = 0; i < NCUT; i++) { const hc = feed.hc(i); hcMass += hc; pMass += Math.max(0, hc - feed.ar[i] - feed.na[i]); }
  for (const id of ["iC5", "nC5", "nC6", "nC7", "C3H8", "nC4", "iC4", "C2H6"]) { pMass += feed.dk(id); hcMass += feed.dk(id); }
  for (const id of ["MCP", "CH", "MCH"]) hcMass += feed.dk(id);
  const Pf = hcMass > 0 ? pMass / hcMass : 0.5;
  const fEth = 0.8 + 0.4 * Pf; // ethylene multiplier [A]
  // sulphur and nitrogen
  if (el.S > 0) { addByElement(eff, "H2S", "S", el.S); Htot -= (el.S / MW_ELEM.S) * 2 * MW_ELEM.H; }
  if (el.N > 0) { addByElement(eff, "NH3", "N", el.N); Htot -= (el.N / MW_ELEM.N) * 3 * MW_ELEM.H; }
  const Cna = Ctot - Ca;
  const split: Record<string, number> = {};
  for (const [k, [a, b]] of Object.entries(LIQ_C)) split[k] = Math.max(0.0005, a + b * s);
  split.C2H4 *= fEth;
  const sum = Object.values(split).reduce((x, y) => x + y, 0);
  // Build the effluent for a given share psi of the non-aromatic light-product carbon that is
  // diverted to (hydrogen-poor) fuel oil. psi = 0 is the correlation; psi > 0 is only used when
  // the feed cannot supply the hydrogen the correlation asks for (H-poor, naphthenic or aromatic
  // feeds), so that H is conserved exactly. hUsed is linear in psi.
  const build = (psi: number) => {
    const e = new Stream("cracked products", eff.T, eff.P);
    const pygas = new Stream("raw pyrolysis gasoline", 313.15, 6e5), pfo = new Stream("pyrolysis fuel oil", 353.15, 6e5);
    let hUsed = 0, Cdiv = 0;
    for (const [k, f] of Object.entries(split)) {
      let C = (Cna * f) / sum;
      if (k === "PYG") { for (let i = 0; i < 4; i++) hUsed += putHydrocarbon(pygas, i, C / 4, mixH(i, 0.3, 0.4, 0.3) * 0.93, 0.25, 0.3); continue; } // dienes/olefins: H-poor [A]
      if (k === "PFO") { for (let i = 9; i < 21; i++) hUsed += putHydrocarbon(pfo, i, C / 12, 0.085, 0.85, 0.05); continue; }
      Cdiv += psi * C; C *= 1 - psi;
      hUsed += putMolecule(e, k, C);
    }
    if (Cdiv > 0) for (let i = 12; i < 24; i++) hUsed += putHydrocarbon(pfo, i, Cdiv / 12, 0.075, 0.95, 0.0);
    // aromatic carbon: 70 % to pygas BTX, 30 % to PFO (alkyl-aromatics condense) [A]
    const CaPyg = 0.7 * Ca, CaPfo = 0.3 * Ca;
    hUsed += putMolecule(e, "BZ", 0.35 * CaPyg) + putMolecule(e, "TOL", 0.35 * CaPyg) + putMolecule(e, "MX", 0.12 * CaPyg) + putMolecule(e, "EB", 0.05 * CaPyg);
    for (let i = 5; i < 9; i++) hUsed += putHydrocarbon(pygas, i, (0.13 * CaPyg) / 4, 0.095, 0.95, 0.0);
    for (let i = 12; i < 24; i++) hUsed += putHydrocarbon(pfo, i, CaPfo / 12, 0.075, 0.95, 0.0);
    e.addFlows(pygas).addFlows(pfo);
    return { e, hUsed };
  };
  const h2Min = 0.004 * feed.mass; // cracking always makes some H2 [A]
  let psi = 0;
  let built = build(0);
  if (Htot - built.hUsed < h2Min) {
    const b1 = build(1);
    const slope = b1.hUsed - built.hUsed; // < 0
    psi = slope < 0 ? Math.min(1, (Htot - h2Min - built.hUsed) / slope) : 1;
    built = build(psi);
  }
  const h2 = Htot - built.hUsed;
  if (h2 < 0) throw new SimError("U-600", `liquid cracking hydrogen balance negative even with all light products diverted (feed ${(100 * Ca / Ctot).toFixed(0)} % aromatic carbon)`);
  eff.addFlows(built.e);
  addByElement(eff, "H2", "H", h2);
  // metals / salt (if any) leave with PFO
  for (let i = 0; i < NCUT; i++) if (feed.met[i] > 0) { eff.met[NCUT - 1] += feed.met[i]; eff.m[NCUT - 1] += feed.met[i]; }
  eff.salt = feed.salt;
  return { eff, Pf, s, psi };
}

/** Relative volatility of a over b from Peng-Robinson K-values in a binary at T, P. */
function alphaPR(a: string, b: string, T: number, Pa: number): number {
  const s = Stream.of("binary", T, Pa, { [a]: 0.5, [b]: 0.5 });
  const r = flashPT(s, T, Pa);
  const ia = r.mix.sp.findIndex((x) => x.id === a), ib = r.mix.sp.findIndex((x) => x.id === b);
  const Ka = r.K[ia], Kb = r.K[ib];
  return Number.isFinite(Ka / Kb) && Ka / Kb > 1 ? Ka / Kb : NaN;
}

/** Caustic wash, selective hydrogenation and cold-section splits of the compressed cracked gas (C4- species). */
function coldSection(gasIn: Stream, p: ReturnType<typeof reader>) {
  const gas = new Stream("cracked gas", 313.15, 37e5);
  for (let j = 0; j < COMPONENTS.length; j++) { const c = COMPONENTS[j]; if (!(c.Tb && c.Tb > 300 && c.atoms.C) && c.id !== "H2O") gas.d[j] = gasIn.d[j]; }
  // caustic wash: H2S/CO2 removed (NaOH consumption 2.35 kg per kg H2S [stoichiometric Na2S])
  const acid = gas.dk("H2S") + gas.dk("CO2");
  const caustic = 2.35 * gas.dk("H2S") + 1.82 * gas.dk("CO2");
  const spentCaustic = Stream.of("acid gas to spent caustic", 313, 3e5, { H2S: gas.dk("H2S"), CO2: gas.dk("CO2"), NH3: gas.dk("NH3") });
  gas.setD("H2S", 0); gas.setD("CO2", 0); gas.setD("NH3", 0);
  // ---- acetylene converter: C2H2 + H2 -> C2H4 (selectivity 70 %), rest over-hydrogenated to C2H6 [A] (tail-end)
  const c2h2 = gas.dk("C2H2") / comp("C2H2").MW; // kmol
  const sel = 0.7;
  gas.setD("C2H2", 0);
  gas.addD("C2H4", c2h2 * sel * comp("C2H4").MW); gas.addD("C2H6", c2h2 * (1 - sel) * comp("C2H6").MW);
  gas.addD("H2", -(c2h2 * sel + 2 * c2h2 * (1 - sel)) * comp("H2").MW);
  // MAPD (MA) to propylene in the C3 hydrogenation (selectivity 60 %) [A]
  const ma = gas.dk("MA") / comp("MA").MW; gas.setD("MA", 0);
  gas.addD("C3H6", ma * 0.6 * comp("C3H6").MW); gas.addD("C3H8", ma * 0.4 * comp("C3H8").MW);
  gas.addD("H2", -(ma * 0.6 + 2 * ma * 0.4) * comp("H2").MW);
  if (gas.dk("H2") < 0) throw new SimError("U-600", "not enough hydrogen for acetylene/MAPD hydrogenation");
  // ---- cold section: demethaniser / cold box, deethaniser, C2 splitter, depropaniser, C3 splitter, debutaniser
  const c2p = p.si("c2Purity"), c3p = p.si("c3Purity");
  const ethylene = Stream.of("Polymer-grade ethylene", 243, 19e5, {});
  const ethane = gas.dk("C2H6"), ethyl = gas.dk("C2H4");
  const ethRecC2 = 0.998 * ethyl;
  ethylene.setD("C2H4", ethRecC2);
  const c2h6InProd = Math.min(ethane, (ethRecC2 / comp("C2H4").MW) * ((1 - c2p) / c2p) * comp("C2H6").MW);
  ethylene.setD("C2H6", c2h6InProd);
  const propylene = Stream.of("Polymer-grade propylene", 313, 20e5, {});
  const c3h6 = 0.99 * gas.dk("C3H6");
  propylene.setD("C3H6", c3h6);
  const c3h8InProd = Math.min(gas.dk("C3H8"), (c3h6 / comp("C3H6").MW) * ((1 - c3p) / c3p) * comp("C3H8").MW);
  propylene.setD("C3H8", c3h8InProd);
  const propane = Stream.of("Propane (to LPG)", 313, 20e5, { C3H8: gas.dk("C3H8") - c3h8InProd, C3H6: gas.dk("C3H6") - c3h6 });
  const crudeC4 = Stream.of("Crude C4 (butadiene-rich)", 313, 8e5, {});
  for (const id of ["BD", "1C4=", "iC4=", "2C4=", "nC4", "iC4"]) crudeC4.setD(id, gas.dk(id));
  const h2 = Stream.of("Cracker hydrogen (cold box, 95 mol%)", 313, 30e5, { H2: 0.92 * gas.dk("H2") });
  const ch4inH2 = ((h2.dk("H2") / 2.01588) * (0.05 / 0.95)) * comp("CH4").MW;
  h2.setD("CH4", Math.min(ch4inH2, gas.dk("CH4")));
  const fuelGas = Stream.of("Cracker fuel gas (methane-rich)", 313, 6e5, { H2: gas.dk("H2") - h2.dk("H2"), CH4: gas.dk("CH4") - h2.dk("CH4"), C2H4: gas.dk("C2H4") - ethRecC2, N2: gas.dk("N2"), CO: gas.dk("CO") });
  // ethane: product C2 splitter bottoms recycled (already used in the loop above: recycle = total ethane - ethane in product)
  const ethaneOut = ethane - c2h6InProd;
  // remaining recycle mismatch closes into the recycle stream (reported); the loop used the same quantity
  return { ethylene, propylene, propane, crudeC4, h2, fuelGas, spentCaustic, caustic, ethaneOut, ethyl, ethane, acid };
}

export function runCracker(liquidFeeds: Stream[], ov?: Overrides, freshEthane?: Stream): CrackerResult {
  const p = reader(CRACKER_PARAMS, ov);
  const warnings: SimWarning[] = [];
  const liq = new Stream("cracker liquid feed", 298.15, 6e5);
  for (const f of liquidFeeds) liq.addFlows(f);
  if (liq.mass <= 0 && !(freshEthane && freshEthane.mass > 0)) throw new SimError("U-600", "no cracker feed");
  // light species in the liquid feed (C2-C4 paraffins) crack like the liquid lump in this model
  const lr = liq.mass > 0 ? crackLiquid(liq, p.raw("COT")) : { eff: new Stream("none"), Pf: 0, s: 0, psi: 0 };
  if (lr.psi > 1e-6) warnings.push({ where: "U-600", severity: "warning", message: `Liquid furnace feed is hydrogen-poor: ${(100 * lr.psi).toFixed(0)} % of the light-olefin carbon predicted by the correlation was moved to pyrolysis fuel oil to conserve hydrogen. Feed a more paraffinic naphtha.` });
  // ethane recycle loop: recycle = all ethane leaving the C2 splitter bottoms (see coldSection), to extinction
  let ethRec = 0, gasEff = new Stream("ethane furnace effluent"), X = 0;
  const fresh = freshEthane?.dk("C2H6") ?? 0;
  const runGas = (rec: number) => {
    if (fresh + rec <= 0) return { eff: new Stream("ethane furnace effluent"), X: 0 };
    return crackEthane(Stream.of("ethane furnace feed", 873, 3e5, { C2H6: fresh + rec }), p.si("COTgas"), p.raw("tauGas"));
  };
  for (let it = 0; it < 200; it++) {
    const r = runGas(ethRec); gasEff = r.eff; X = r.X;
    const e = lr.eff.clone(); e.addFlows(gasEff);
    const newRec = coldSection(e, p).ethaneOut;
    const done = Math.abs(newRec - ethRec) < 1e-13 * Math.max(1, newRec);
    ethRec = newRec;
    if (done) break;
  }
  { const r = runGas(ethRec); gasEff = r.eff; X = r.X; }
  // combined effluent
  const eff = lr.eff.clone("cracked gas"); eff.addFlows(gasEff);
  // ---- energy: furnace absorbed duty (formation basis): products at COT - feed + steam at crossover 600 C
  const steamLiq = p.raw("steamLiq") * liq.mass, steamGas = p.raw("steamGas") * (fresh + ethRec);
  const feedHot = liq.clone(); feedHot.addFlows(Stream.of("e", 873, 3e5, { C2H6: fresh + ethRec })); feedHot.T = 873.15; feedHot.P = 3e5; settle(feedHot);
  const prodHot = eff.clone(); prodHot.T = p.si("COT"); prodHot.P = 2e5; prodHot.vf = 1; prodHot.phase = "V";
  const Hin = streamEnthalpy(feedHot), Hout = flashPT(prodHot, p.si("COT"), 2e5).H;
  const Qabs = Math.max(0, Hout - Hin) + (steamLiq + steamGas) * 2.2e3 * (p.si("COT") - 873.15); // + steam superheat (cp ~2.2 kJ/kg/K)
  const fired = Qabs / p.si("radEff");
  const shp = (p.si("shpShare") * fired) / (p.raw("shpCredit") * 1e6);
  // ---- quench + CGC: water out, liquids out
  const water = Stream.of("dilution steam condensate", 313.15, 3e5, { H2O: steamLiq + steamGas });
  const gas = new Stream("cracked gas to CGC", 313.15, 1.5e5);
  const pygas = new Stream("Raw pyrolysis gasoline", 313.15, 6e5), pfo = new Stream("Pyrolysis fuel oil", 353.15, 6e5);
  for (let i = 0; i < NCUT; i++) {
    const tb = CUT_TB_K[i] - 273.15;
    const to = tb < 200 ? pygas : pfo;
    for (const f of ["m", "h", "s1", "s2", "n", "met", "ar", "na", "ccr"] as const) to[f][i] += eff[f][i];
  }
  pfo.salt = eff.salt;
  for (let j = 0; j < COMPONENTS.length; j++) {
    const c = COMPONENTS[j];
    const v = eff.d[j];
    if (v <= 0) continue;
    if (c.Tb && c.Tb > 300 && c.atoms.C) pygas.d[j] += v; else gas.d[j] += v; // C5+ discrete to pygas
  }
  let molG = 0; for (let j = 0; j < COMPONENTS.length; j++) molG += gas.d[j] / COMPONENTS[j].MW;
  const MWg = gas.mass / molG;
  const cgc = multiStage(gas.mass, MWg, 1.22, 0.97, 313.15, 1.5e5, p.si("cgcP"), 5, 0.78, 313.15);
  const cs = coldSection(gas, p);
  const { ethylene, propylene, propane, crudeC4, h2, fuelGas, spentCaustic, caustic, ethaneOut, ethyl, ethane } = cs;
  // ---- FUG sizing of the C2 and C3 splitters with PR relative volatilities
  const aC2 = alphaPR("C2H4", "C2H6", 248.15, 19e5) || 1.55;
  const aC3 = alphaPR("C3H6", "C3H8", 318.15, 18e5) || 1.12;
  const zC2 = ethyl / (ethyl + ethane * comp("C2H4").MW / comp("C2H6").MW);
  const c2fug = fug([aC2, 1], [zC2, 1 - zC2], 0, 1, 0.998, 0.995, 1, 1.15);
  const zC3 = gas.dk("C3H6") / (gas.dk("C3H6") + gas.dk("C3H8"));
  const c3fug = fug([aC3, 1], [zC3, 1 - zC3], 0, 1, 0.99, 0.95, 1, 1.15);
  // pygas also receives C5+ species already routed; water
  settle(pygas); settle(pfo);
  // SEC: fired energy per tonne ethylene
  const sec = (fired - shp * p.raw("shpCredit") * 1e6 * 0) / ethylene.mass / 1e6; // GJ/t = MJ/kg
  const yieldsBase = liq.mass + fresh;
  const y = (s: Stream) => (100 * s.mass) / Math.max(1e-12, yieldsBase);
  if (lr.Pf < 0.4 && liq.mass > 0) warnings.push({ where: "U-600", severity: "info", message: `Liquid feed paraffinicity ${(100 * lr.Pf).toFixed(0)} %: naphthenic/aromatic feeds give less ethylene and more fuel oil` });
  const kpis = {
    feed: kpi("Fresh feed (liquids + ethane)", yieldsBase * 3.6, "t/h", 1),
    cot: kpi("Liquid furnace COT (severity)", p.raw("COT"), "degC", 0),
    pf: kpi("Feed paraffinicity", 100 * lr.Pf, "wt%", 0),
    eth: kpi("Ethylene", ethylene.mass * 3.6, "t/h", 1),
    ethY: kpi("Ethylene yield (on fresh feed)", y(ethylene), "wt%", 1),
    proY: kpi("Propylene yield", y(propylene), "wt%", 1),
    pe: kpi("Propylene / ethylene ratio", propylene.mass / Math.max(1e-12, ethylene.mass), "-", 2, "falls as severity rises"),
    c4: kpi("Crude C4 yield", y(crudeC4), "wt%", 1),
    pyg: kpi("Pyrolysis gasoline yield", y(pygas), "wt%", 1),
    pfo: kpi("Pyrolysis fuel oil yield", y(pfo), "wt%", 1),
    h2: kpi("Hydrogen (95 %) to network", h2.dk("H2") * 3.6, "t/h", 2),
    X: kpi("Ethane conversion per pass", 100 * X, "%", 1),
    rec: kpi("Ethane recycle", ethRec * 3.6, "t/h", 1),
    fired: kpi("Furnace fired duty", fired / 1e6, "MW", 0),
    sec: kpi("Specific fired energy", sec, "GJ/t ethylene", 1),
    cgc: kpi("Cracked-gas compressor power", cgc.power / 1e6, "MW", 1),
    c2N: kpi("C2 splitter stages (FUG)", c2fug.N, "-", 0, `alpha ${aC2.toFixed(2)}, R ${c2fug.R.toFixed(2)}`),
    c3N: kpi("C3 splitter stages (FUG)", c3fug.N, "-", 0, `alpha ${aC3.toFixed(3)}, R ${c3fug.R.toFixed(1)}`),
    caustic: kpi("Caustic (NaOH) consumption", caustic * 3.6 * 24, "t/d", 2),
  };
  const steamIn = Stream.of("dilution steam", 873, 5e5, { H2O: steamLiq + steamGas });
  const unit = unitResult({
    id: "U-600", name: "Steam cracker (ethylene plant)",
    inlets: { liq, freshEth: freshEthane ?? new Stream("no fresh ethane"), steamIn },
    outlets: { ethylene, propylene, h2, fuelGas, propane, crudeC4, pygas, pfo, water, spentCaustic, recycleBalance: Stream.of("ethane recycle residual (convergence)", 240, 20e5, { C2H6: Math.max(0, ethaneOut - ethRec) }) },
    kpis, warnings,
    utilities: { firedDuty: Qabs, firedEfficiency: p.si("radEff"), steamHP: -shp, power: cgc.power + 0.35 * cgc.power /* refrigeration [A] */, coolingDuty: cgc.cooling },
    model: { name: "Molecular ethane kinetics + severity lumped liquid cracking with exact C/H closure; FUG cold section", status: "illustrative", basis: "Sundaram-Froment ethane (R-SF-1977) [L, verify]; liquid yields [A] in R-ULLMANN-ETH ranges" },
  });
  return { unit, products: { ethylene, propylene, h2, fuelGas, propane, crudeC4, pygas, pfo, water }, ethaneRecycle: ethRec, sec, c2fug, c3fug };
}
