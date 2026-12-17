/**
 * Zone F - Hydrotreaters (NHT, KHT, DHDT, VGO-HT / FCC pretreater) and the first stage of the hydrocracker.
 *
 * Kinetics (trickle bed, isothermal at the weighted-average bed temperature WABT, plug flow in space time
 * tau = 1/LHSV), per pseudo-component i, structure after Froment/Ancheyta-type lumped HDT models
 * (R-KH-1996); every rate constant and adsorption constant here is an ASSUMPTION calibrated to give
 * typical public performance ranges, not data of any catalyst:
 *   reactive S   dS1/dtau = - a k1(T) f(Tb) S1 pH2^0.5 / (1 + K_H2S pH2S)^2
 *   refractory S dS2/dtau = - a k2(T) f(Tb) S2 pH2^0.5 / ((1 + K_H2S pH2S)^2 (1 + K_N N_ppm))
 *   nitrogen     dN/dtau  = - a k3(T) f(Tb) N  pH2
 *   aromatics    dA/dtau  = - a k4(T) [A - x_eq (A + Nn)],   x_eq = 1 / (1 + K_sat(T) pH2^3)
 *                K_sat = exp(-dH/(R T) + dS/R), dH = -200 kJ/mol ring (3 H2 x ~ -65 kJ/mol, literature range) [L];
 *                dS chosen so x_eq = 0.2 at 370 C and 60 bar H2 [A]  -> the well-known aromatics-saturation
 *                maximum appears automatically as WABT rises (equilibrium limitation).
 *   cracking     dC/dtau  = - a k5(T) C  for cuts above the product range (light ends + wild naphtha)
 *   k(T) = k_ref exp(-E/R (1/T - 1/613.15 K));  f(Tb) = exp(-(Tb - 450 K)/250 K) (bigger molecules react slower) [A]
 *
 * Element bookkeeping uses units/chem.ts, so H2 chemical consumption, H2S and NH3 are OUTPUTS that close the
 * H, S and N balances exactly. Heat of reaction is not typed in: the adiabatic temperature rise follows from the
 * formation-basis enthalpies of feed and product (PH flash).
 */
import { Stream } from "../stream/stream";
import { IDX } from "../thermo/db";
import { CUT_TB_K, NCUT, familyH } from "../thermo/cuts";
import { flashPT, flashPH, streamEnthalpy } from "../thermo/flash";
import { R } from "../core/constants";
import { brent } from "../core/numerics";
import { SimError, SimWarning } from "../core/errors";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { Ledger, hds, hdn, saturate, takeHydrocarbon, putHydrocarbon, putMolecule, mixH } from "./chem";
import { simpleSplitter } from "./fractionator";
import { flashDrum } from "../unitops/basic";
import { kpi, settle, unitResult } from "./common";
import type { UnitResult } from "../unitops/types";

export type HdtKind = "NHT" | "KHT" | "DHDT" | "VGOHT" | "HCU1" | "GHDS";

/** Shared kinetic parameters [A]. */
export const HDT_KINETICS: ParamSet = {
  k1: P(25, "1/h", "A", "Reactive-S HDS rate constant at 340 C"),
  E1: P(105, "kJ/mol", "A", "Reactive-S HDS activation energy (lit. range 80-140)"),
  k2: P(2.0, "1/h", "A", "Refractory-S HDS rate constant at 340 C"),
  E2: P(125, "kJ/mol", "A", "Refractory-S HDS activation energy"),
  k3: P(0.06, "1/h/bar", "A", "HDN rate constant at 340 C"),
  E3: P(140, "kJ/mol", "A", "HDN activation energy"),
  k4: P(0.9, "1/h", "A", "Aromatic saturation rate constant at 340 C"),
  E4: P(90, "kJ/mol", "A", "Aromatic saturation activation energy"),
  dHsat: P(-200, "kJ/mol", "L", "Mono-aromatic ring saturation enthalpy (3 H2)"),
  k5: P(0.004, "1/h", "A", "Mild hydrocracking rate constant at 340 C"),
  E5: P(200, "kJ/mol", "A", "Hydrocracking activation energy"),
  KH2S: P(0.35, "1/bar", "A", "H2S adsorption (inhibition) constant"),
  KN: P(0.004, "1/ppm", "A", "Organic-N inhibition constant on refractory HDS"),
};

const kindDefaults: Record<HdtKind, { WABT: number; P: number; LHSV: number; gasOil: number; cutLo: number; label: string; sSpec: number; washW: number; crackFromC: number }> = {
  NHT: { WABT: 336, P: 30, LHSV: 3, gasOil: 150, cutLo: 25, label: "Naphtha hydrotreater", sSpec: 0.5, washW: 0, crackFromC: 999 },
  KHT: { WABT: 335, P: 35, LHSV: 3, gasOil: 150, cutLo: 140, label: "Kerosene hydrotreater", sSpec: 50, washW: 3, crackFromC: 999 },
  DHDT: { WABT: 372, P: 65, LHSV: 0.8, gasOil: 350, cutLo: 160, label: "Diesel hydrotreater (ULSD)", sSpec: 10, washW: 5, crackFromC: 330 },
  VGOHT: { WABT: 390, P: 100, LHSV: 1.0, gasOil: 500, cutLo: 340, label: "VGO hydrotreater (FCC pretreat)", sSpec: 2500, washW: 5, crackFromC: 400 },
  GHDS: { WABT: 315, P: 20, LHSV: 4, gasOil: 300, cutLo: 25, label: "FCC gasoline selective HDS", sSpec: 10, washW: 0, crackFromC: 999 },
  HCU1: { WABT: 390, P: 150, LHSV: 1.0, gasOil: 1000, cutLo: 0, label: "Hydrocracker pretreat", sSpec: 6000, washW: 5, crackFromC: 400 },
};

export function hdtParams(kind: HdtKind): ParamSet {
  const d = kindDefaults[kind];
  return {
    WABT: P(d.WABT, "C", "A", "Weighted average bed temperature", 260, 430),
    Preactor: P(d.P, "bar", "A", "Reactor pressure", 15, 200),
    LHSV: P(d.LHSV, "1/h", "A", "Liquid hourly space velocity", 0.3, 10),
    gasOil: P(d.gasOil, "Nm3/m3", "A", "Treat-gas to oil ratio (normal m3 at 0 C, 1 atm per m3 oil at 15 C)", 50, 1500),
    purity: P(88, "%", "A", "Recycle gas H2 purity (mol)", 60, 99),
    activity: P(100, "%", "A", "Catalyst relative activity (falls with run length)", 20, 150),
    purge: P(4, "%", "A", "Purge as % of HP separator vapour", 0, 30),
    washWater: P(d.washW, "wt%", "A", "Wash water injected before the air cooler, % of feed", 0, 10),
    nBeds: P(2, "-", "A", "Number of catalyst beds (quench between)", 1, 4),
    Tfeed: P(240, "C", "A", "Feed-effluent exchanger outlet (charge heater inlet)", 100, 380),
    cutLo: P(d.cutLo, "C", "A", "Product stripper / splitter cut point", 0, 400),
    sSpec: P(d.sSpec, "ppm", "A", "Product sulphur specification", 0.1, 20000),
    heaterEff: P(85, "%", "A", "Charge heater efficiency", 60, 95),
  };
}

export interface HdtResult {
  unit: UnitResult;
  product: Stream; wildNaphtha: Stream; offgas: Stream; purge: Stream; sourWater: Stream;
  h2Makeup: number; h2Chem: number; wabtForSpec: number | null;
  bedProfile: { z: number[]; T: number[] };
}

interface Rates { a: number; k: number[]; E: number[]; Kh2s: number; Kn: number; dHsat: number }

/** Integrate the lumped kinetics at temperature T over tau (h). Returns new carriers (mass flows, kg/s). */
function integrate(feed: Stream, T: number, pH2: number, Pbar: number, gasKmol: number, tau: number, r: Rates, crackFromK: number) {
  const n = NCUT;
  // size/reactivity functions [A]: reactive S mildly, refractory S and N strongly slower in heavier cuts
  const f1 = CUT_TB_K.map((tb) => Math.exp(-(tb - 450) / 250));
  const f2 = CUT_TB_K.map((tb) => Math.exp(-(tb - 500) / 100));
  const f3 = CUT_TB_K.map((tb) => Math.exp(-(tb - 550) / 60));
  const f4 = CUT_TB_K.map((tb) => Math.exp(-(tb - 500) / 200));
  const kT = (j: number) => r.k[j] * Math.exp((-r.E[j] / R) * (1 / T - 1 / 613.15));
  const k1 = kT(0), k2 = kT(1), k3 = kT(2), k4 = kT(3), k5 = kT(4);
  const dH = r.dHsat;
  const lnK0 = (() => { const T0 = 643.15, x0 = 0.2, p0 = 60; return Math.log((1 - x0) / x0 / p0 ** 3) + dH / (R * T0); })();
  const Ksat = Math.exp(-dH / (R * T) + lnK0);
  const xeq = 1 / (1 + Ksat * pH2 ** 3);
  const massLiq = feed.massCuts;
  const s1 = Array.from(feed.s1), s2 = Array.from(feed.s2), nn = Array.from(feed.n), ar = Array.from(feed.ar), cr = new Array(n).fill(0);
  const pool = Array.from({ length: n }, (_, i) => feed.ar[i] + feed.na[i]);
  const sTot0 = s1.reduce((a, b) => a + b, 0) + s2.reduce((a, b) => a + b, 0);
  // exponential (operator-split) integration: exact for first-order steps, unconditionally stable
  const steps = 60, dt = tau / steps, sq = Math.sqrt(pH2);
  for (let st = 0; st < steps; st++) {
    let sNow = 0, nNow = 0;
    for (let i = 0; i < n; i++) { sNow += s1[i] + s2[i]; nNow += nn[i]; }
    const kmolH2S = (sTot0 - sNow) / 32.065;
    const pH2S = (Pbar * (kmolH2S + 0.002 * gasKmol)) / (gasKmol + kmolH2S);
    const inhS = 1 / (1 + r.Kh2s * pH2S) ** 2;
    const inhN = 1 / (1 + r.Kn * (nNow / Math.max(1e-12, massLiq)) * 1e6);
    for (let i = 0; i < n; i++) {
      s1[i] *= Math.exp(-r.a * k1 * f1[i] * sq * inhS * dt);
      s2[i] *= Math.exp(-r.a * k2 * f2[i] * sq * inhS * inhN * dt);
      nn[i] *= Math.exp(-r.a * k3 * f3[i] * pH2 * dt);
      // base-metal HDT catalysts do not dehydrogenate naphthenes appreciably: aromatics never exceed the feed value,
      // so above the equilibrium crossover saturation simply stops (the known saturation maximum vs WABT)
      const Aeq = Math.min(xeq * pool[i], feed.ar[i]);
      ar[i] = Aeq + (ar[i] - Aeq) * Math.exp(-r.a * k4 * f4[i] * dt);
      if (CUT_TB_K[i] >= crackFromK) cr[i] += (feed.m[i] - cr[i]) * (1 - Math.exp(-r.a * k5 * dt));
    }
  }
  return { s1, s2, nn, ar, cracked: cr, xeq };
}

/** Apply the integrated conversions to a copy of the feed with exact element bookkeeping. */
function applyReactions(feed: Stream, res: ReturnType<typeof integrate>, L: Ledger): Stream {
  const out = feed.clone("reactor effluent liquid");
  for (let i = 0; i < NCUT; i++) {
    hds(out, i, "s1", out.s1[i] - Math.max(0, res.s1[i]), L);
    hds(out, i, "s2", out.s2[i] - Math.max(0, res.s2[i]), L);
    hdn(out, i, out.n[i] - Math.max(0, res.nn[i]), L);
    saturate(out, i, out.ar[i] - Math.max(0, res.ar[i]), L);
  }
  // mild hydrocracking: cracked hydrocarbon -> 35 % light ends (C1-C4), 65 % naphtha (cuts 1-5, paraffinic) [A]
  for (let i = 0; i < NCUT; i++) {
    const c = Math.min(0.5, res.cracked[i] / Math.max(1e-30, feed.m[i]));
    if (c <= 1e-12) continue;
    const t = takeHydrocarbon(out, i, c);
    let hAvail = t.H;
    const Cg = 0.35 * t.C, Cn = 0.65 * t.C;
    hAvail -= putMolecule(out, "CH4", 0.1 * Cg) + putMolecule(out, "C2H6", 0.15 * Cg) + putMolecule(out, "C3H8", 0.35 * Cg) + putMolecule(out, "iC4", 0.2 * Cg) + putMolecule(out, "nC4", 0.2 * Cg);
    for (let j = 1; j <= 5; j++) hAvail -= putHydrocarbon(out, j, Cn / 5, mixH(j, 0.6, 0.3, 0.1), 0.1, 0.3);
    L.h2 -= hAvail; // negative hAvail = hydrogen that had to come from the gas
  }
  return out;
}

const NM3_PER_KMOL = 22.414; // Nm3 at 0 C, 1 atm (stated normal-cubic-metre convention)

export function runHdt(kind: HdtKind, id: string, feed: Stream, ov?: Overrides, makeupComp: Record<string, number> = { H2: 0.999, CH4: 0.001 }, kinOv?: Overrides): HdtResult {
  const d = kindDefaults[kind];
  const p = reader(hdtParams(kind), ov), kp = reader(HDT_KINETICS, kinOv);
  const warnings: SimWarning[] = [];
  if (feed.mass <= 0) throw new SimError(id, "no feed");
  const feedLiq = feed.clone(`${id} feed`);
  const Vfeed = feedLiq.liquidVolume60().V; // m3/s at 15 C
  const Pr = p.si("Preactor");
  const purity = p.si("purity");
  const pH2 = (Pr / 1e5) * purity * 0.92; // bar; 0.92 accounts for hydrocarbon vapour in the gas [A]
  const rates: Rates = {
    a: p.si("activity"),
    k: [kp.raw("k1"), kp.raw("k2"), kp.raw("k3"), kp.raw("k4"), kp.raw("k5")],
    E: [kp.si("E1"), kp.si("E2"), kp.si("E3"), kp.si("E4"), kp.si("E5")],
    Kh2s: kp.raw("KH2S"), Kn: kp.raw("KN"), dHsat: kp.si("dHsat"),
  };
  const tau = 1 / p.raw("LHSV");
  const WABT = p.si("WABT");
  const crackFromK = d.crackFromC + 273.15;
  const treatKmol = (p.raw("gasOil") * Vfeed) / NM3_PER_KMOL; // kmol/s of treat gas at the reactor inlet
  const run = (T: number) => integrate(feedLiq, T, pH2, Pr / 1e5, treatKmol, tau, rates, crackFromK);
  const res = run(WABT);
  const L = new Ledger();
  const liqOut = applyReactions(feedLiq, res, L);

  // ---- gas side. Treat gas T (recycle + makeup) at the stated ratio and assumed purity enters the reactor.
  // With makeup M and recycle R = T - M, the purge leaving the HP separator is P = V - R. Choosing the purge H2
  // as a fraction of the HP vapour H2 closes every component exactly:  M_H2 = chem + dissolved + purge_H2.
  const treat = Stream.of("treat gas", 323.15, Pr, { H2: treatKmol * purity * 2.01588, CH4: treatKmol * (1 - purity) * 16.0425 });
  const eff = liqOut.clone(`${id} reactor effluent`);
  eff.addFlows(treat);
  eff.addD("H2", -L.h2);
  if (eff.dk("H2") < 0) throw new SimError(id, "treat-gas rate is too low for the hydrogen consumed");
  // adiabatic temperature rise from formation enthalpies: reactants at T_in, products at T_out
  const nBeds = Math.round(p.raw("nBeds"));
  const reactIn = feedLiq.clone(); reactIn.addFlows(treat);
  const Tin0 = WABT - 10;
  reactIn.T = Tin0; reactIn.P = Pr; settle(reactIn);
  const Hin = streamEnthalpy(reactIn);
  const effAd = eff.clone(); flashPH(effAd, Pr, Hin, "PR", Tin0 + 20);
  const dTad = effAd.T - Tin0;
  // bed profile: equal heat release per bed, quench back to the bed inlet temperature [A]
  const dTbed = dTad / nBeds;
  const Tin = WABT - dTbed / 2;
  const z: number[] = [], Tp: number[] = [];
  for (let b = 0; b < nBeds; b++) { z.push(b / nBeds, (b + 1) / nBeds); Tp.push(Tin, Tin + dTbed); }
  // quench H2 (cold, 60 C) required between beds: m cp (T_out - T_in) = m_q cp_H2 (T_in - 333)
  const effHot = eff.clone(); effHot.T = Tin + dTbed; effHot.P = Pr; settle(effHot);
  const effCool = eff.clone(); effCool.T = Tin; effCool.P = Pr; settle(effCool);
  const qPerBed = streamEnthalpy(effHot) - streamEnthalpy(effCool);
  const quenchH2 = nBeds > 1 ? ((nBeds - 1) * qPerBed) / (14300 * (Tin - 333.15)) : 0; // kg/s, cp H2 ~ 14.3 kJ/kg/K
  if (dTbed > 45) warnings.push({ where: id, severity: "warning", message: `${id}: ${dTbed.toFixed(0)} K rise per bed: add beds or quench (runaway risk)` });

  // ---- charge heater: feed + recycle from feed/effluent exchanger outlet to bed inlet
  const Tfeed = p.si("Tfeed");
  const chargeCold = feedLiq.clone(); chargeCold.addFlows(treat); chargeCold.T = Math.min(Tfeed, Tin - 5); chargeCold.P = Pr; settle(chargeCold);
  const chargeHot = chargeCold.clone(); chargeHot.T = Tin; settle(chargeHot);
  const heaterDuty = Math.max(0, streamEnthalpy(chargeHot) - streamEnthalpy(chargeCold));

  // ---- separation: wash water, HP separator, purge, stripper/splitter
  const washW = p.si("washWater") * feedLiq.mass;
  const sepIn = eff.clone(); sepIn.addD("H2O", washW);
  // NH3 is captured by wash water as NH4HS with an equimolar share of H2S [A]
  const sour = new Stream(`${id} sour water`, 323.15, Pr);
  sour.setD("H2O", sepIn.dk("H2O"));
  sepIn.setD("H2O", 0);
  if (washW > 0) {
    const nh3 = sepIn.dk("NH3"); const kmolN = nh3 / 17.0305;
    const h2s = Math.min(sepIn.dk("H2S"), kmolN * 34.081);
    sour.setD("NH3", nh3); sour.setD("H2S", h2s); sepIn.setD("NH3", 0); sepIn.addD("H2S", -h2s);
  }
  let hp = flashDrum(`${id} HP separator`, sepIn, 323.15, Pr - 3e5);
  const purgeFrac = p.si("purge");
  let V = hp.vap;
  // steady-state CH4 balance of the loop: if production + makeup impurity cannot replace the CH4 dissolved in the
  // HP liquid, the recycle purity rises: lower the treat-gas CH4 until the purge CH4 is non-negative
  for (let it = 0; it < 12; it++) {
    const mk = (L.h2 + hp.liq.dk("H2") + purgeFrac * V.dk("H2")) / makeupComp.H2;
    const deficit = treat.dk("CH4") - mk * (makeupComp.CH4 ?? 0) - V.dk("CH4");
    if (deficit <= 1e-12 * treat.mass) break;
    const phi = Math.min(0.98, V.dk("CH4") / Math.max(1e-12, treat.dk("CH4")));
    const cut = Math.min(treat.dk("CH4"), (deficit * 1.02) / Math.max(0.02, 1 - phi));
    treat.addD("CH4", -cut); eff.addD("CH4", -cut); sepIn.addD("CH4", -cut);
    const again = flashDrum(`${id} HP separator`, sepIn, 323.15, Pr - 3e5);
    hp.vap = again.vap; hp.liq = again.liq; hp.water = again.water; V = hp.vap;
  }
  const purityCalc = treat.dk("H2") / 2.01588 / (treat.dk("H2") / 2.01588 + treat.dk("CH4") / 16.0425);
  const mkH2 = L.h2 + hp.liq.dk("H2") + purgeFrac * V.dk("H2");
  const mkTot = mkH2 / makeupComp.H2;
  const makeup = Stream.of(`${id} makeup H2`, 313.15, Pr, Object.fromEntries(Object.entries(makeupComp).map(([k, v]) => [k, mkTot * v])));
  const recycleGas = treat.clone(`${id} recycle gas`); recycleGas.addFlows(makeup, -1);
  const purge = V.clone(`${id} purge gas`); purge.addFlows(recycleGas, -1);
  for (const sp of ["H2", "CH4"]) if (purge.dk(sp) < 0) { if (purge.dk(sp) < -1e-6 * treat.mass) warnings.push({ where: id, severity: "warning", message: `${id}: recycle ${sp} balance negative (${purge.dk(sp).toExponential(2)}); purge too small` }); }
  // stripper / splitter
  const liq = hp.liq.clone(); liq.T = 473.15; liq.P = 8e5; settle(liq);
  const cut = p.raw("cutLo");
  const strip = simpleSplitter(`${id} stripper`, liq, cut, 5, 7e5, 0.5, cut < 60);
  const lightTop = strip.top; const product = strip.bot; product.name = `${id} product`;
  const stripDrum = flashDrum(`${id} stripper drum`, lightTop, 313.15, 6.5e5);
  const offgas = stripDrum.vap; offgas.name = `${id} off-gas`;
  const wild = stripDrum.liq; wild.name = `${id} wild naphtha`;
  // stabiliser [A]: dissolved H2S, NH3 and C1-C2 leave the wild naphtha with the off-gas
  for (const sp of ["H2S", "NH3", "H2", "CH4", "C2H6"]) { offgas.addD(sp, wild.dk(sp)); wild.setD(sp, 0); }
  const makeupTot = makeup.dk("H2");

  // ---- WABT needed for the sulphur specification (isothermal kinetics, Brent)
  const sSpec = p.si("sSpec") * 1e6;
  const sPpmAt = (T: number) => { const r2 = run(T); let s = 0; for (let i = 0; i < NCUT; i++) s += Math.max(0, r2.s1[i]) + Math.max(0, r2.s2[i]); return (s / feedLiq.massCuts) * 1e6; };
  let wabtForSpec: number | null = null;
  try { wabtForSpec = brent((T) => sPpmAt(T) - sSpec, 520, 720, 1e-3); } catch { wabtForSpec = null; }
  const prodS = product.sulphurPpm;
  if (prodS > sSpec * 1.0001) warnings.push({ where: id, severity: "warning", message: `${id}: product sulphur ${prodS.toFixed(1)} ppm exceeds the ${sSpec} ppm specification${wabtForSpec ? ` (needs WABT ~ ${(wabtForSpec - 273.15).toFixed(0)} C)` : ""}` });

  // ---- KPIs
  const feedArom = feedLiq.aromaticsWt, prodArom = product.aromaticsWt;
  const h2Nm3PerM3 = (makeupTot / 2.01588 * NM3_PER_KMOL) / Vfeed;
  const kpis = {
    feed: kpi("Feed rate", feedLiq.mass * 3.6, "t/h", 1),
    WABT: kpi("WABT", WABT - 273.15, "degC", 1),
    P: kpi("Reactor pressure", Pr / 1e5, "bar", 0),
    pH2: kpi("H2 partial pressure", pH2, "bar", 1),
    Sin: kpi("Feed sulphur", feedLiq.sulphurPpm, "ppm wt", 0),
    Sout: kpi("Product sulphur", prodS, "ppm wt", prodS < 10 ? 2 : 0),
    HDS: kpi("HDS conversion", 100 * (1 - (prodS * product.massHC) / Math.max(1e-12, feedLiq.sulphurPpm * feedLiq.massHC)), "%", 2),
    Nout: kpi("Product nitrogen", product.nitrogenPpm, "ppm wt", 1),
    HDN: kpi("HDN conversion", 100 * (1 - (product.nitrogenPpm * product.massHC) / Math.max(1e-12, feedLiq.nitrogenPpm * feedLiq.massHC)), "%", 1),
    aromIn: kpi("Feed aromatics", feedArom, "wt%", 1),
    aromOut: kpi("Product aromatics", prodArom, "wt%", 1),
    xeq: kpi("Equilibrium aromatic fraction of ring pool", 100 * res.xeq, "%", 1, "rises with temperature: saturation becomes equilibrium-limited"),
    h2: kpi("Makeup hydrogen", makeupTot * 3.6, "t/h", 2),
    purity: kpi("Recycle gas H2 purity (loop balance)", 100 * purityCalc, "mol%", 1),
    h2chem: kpi("Chemical H2 consumption", (L.h2 / feedLiq.mass) * 100, "wt% of feed", 3),
    h2v: kpi("H2 consumption", h2Nm3PerM3, "Nm3/m3 feed", 0),
    dT: kpi("Adiabatic temperature rise (total)", dTad, "K", 1),
    quench: kpi("Quench hydrogen", quenchH2 * 3.6, "t/h", 2),
    heater: kpi("Charge heater duty", heaterDuty / 1e6, "MW", 2),
    wabtSpec: kpi("WABT needed for S spec", wabtForSpec ? wabtForSpec - 273.15 : NaN, "degC", 1),
    yield: kpi("Liquid product yield", (100 * product.mass) / feedLiq.mass, "wt%", 2),
  };
  const unit = unitResult({
    id, name: d.label,
    inlets: { feed: feedLiq, makeup, washWater: Stream.of("wash water", 313.15, Pr, { H2O: washW }) },
    outlets: { product, wild, offgas, purge, sour, water: hp.water, stripW: stripDrum.water },
    kpis,
    utilities: { firedDuty: heaterDuty, firedEfficiency: p.si("heaterEff"), steamLP: 0.03 * feedLiq.mass, power: (treatKmol * 1000 * R * 323 * Math.log(Pr / (Pr - 8e5))) / 0.75 + ((feedLiq.mass / 800) * Pr) / 0.7, coolingDuty: strip.Qc + Math.max(0, streamEnthalpy(effAd) - streamEnthalpy(hp.vap) - streamEnthalpy(hp.liq)) * 0.4 },
    warnings,
    model: { name: "Lumped HDS/HDN/aromatic-saturation kinetics at WABT, exact element ledger", status: "illustrative", basis: "Langmuir-Hinshelwood form (R-KH-1996); all constants [A]" },
    profiles: { bed: { z, T: Tp.map((t) => t - 273.15) }, sCurve: [560, 580, 600, 620, 640, 660, 680, 700].map((T) => ({ T: T - 273.15, S: sPpmAt(T) })) },
  });
  // the wash water leaves via sour water; HP water stream holds condensed water only (none here)
  return { unit, product, wildNaphtha: wild, offgas, purge, sourWater: sour, h2Makeup: makeupTot, h2Chem: L.h2, wabtForSpec, bedProfile: { z, T: Tp } };
}

/** Hydrogen fraction a family mixture would have in cut j (exported for the hydrocracker). */
export { familyH };
