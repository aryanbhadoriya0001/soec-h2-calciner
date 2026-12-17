/**
 * Zone G - Continuous catalytic reformer (CCR): four adiabatic radial-flow reactors with inter-heaters.
 *
 * Reaction scheme after Smith (R-SMITH-1959), applied per TBP cut on the carbon of each family (P, N, A):
 *   (1) N  <=> A + 3 H2        dehydrogenation        fast, strongly endothermic, equilibrium K1(T)
 *   (2) P  <=> N + H2          dehydrocyclisation     slow, endothermic, equilibrium K2(T)
 *   (3) P + H2 -> C1-C4        paraffin hydrocracking exothermic, rises with pressure
 *   (4) N + H2 -> C1-C4        naphthene hydrocracking
 * Rates (per hour of space time tau = V_cat / V_feed):
 *   r1 = k1 cN (1 - Q1/K1),   Q1 = yA (P yH2)^3 / yN   [bar^3]
 *   r2 = a_n k2 cP (1 - Q2/K2), Q2 = yN (P yH2) / yP   [bar]   a_n: carbon-number factor (C6 cyclises slowly)
 *   r3 = k3 (P/3.5 bar)^0.5 cP,   r4 = k4 cN
 * Equilibrium constants are NOT fitted: K = exp(-dG/RT) from the component database (ideal gas, 1 bar):
 *   C6: CH <=> BZ + 3 H2, nC6 <=> MCP + H2;  C7+: MCH <=> TOL + 3 H2, nC7 <=> MCH + H2 (lump representatives)
 * Reaction enthalpies come from the same database (formation basis at the local T), so the temperature drop in
 * each reactor and the inter-heater duties are outputs. Rate constants are ASSUMPTIONS [A] calibrated to public
 * ranges (C5+ reformate ~ 85-90 wt%, RON ~ 98-104, H2 ~ 2.5-3.5 wt% of feed).
 *
 * Element bookkeeping: the integration is done in CARBON units (reactions (1) and (2) conserve carbon); the
 * product cut masses and hydrogen follow from the family hydrogen contents, and the hydrogen released is the
 * exact H2 make. Aromatic carbon of the C6, C7 and C8 cuts is converted into discrete benzene, toluene and
 * C8 aromatics (fixed C8 isomer split [A]) so that the aromatics complex can work on molecules.
 */
import { Stream } from "../stream/stream";
import { CUT_TB_K, NCUT, familyH, carbonNumber } from "../thermo/cuts";
import { comp, gApparent, hIG, cpIG, COMPONENTS } from "../thermo/db";
import { R, MW_ELEM } from "../core/constants";
import { SimError, SimWarning } from "../core/errors";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { putMolecule } from "./chem";
import { gasPlant, kpi, unitResult } from "./common";
import type { UnitResult } from "../unitops/types";

export const CCR_PARAMS: ParamSet = {
  WAIT: P(515, "C", "A", "Reactor inlet temperature (all four reactors)", 470, 545),
  Preactor: P(3.5, "bar", "A", "Average reactor pressure (CCR: low pressure)", 2.5, 25),
  H2HC: P(2.5, "mol/mol", "A", "Recycle H2 to hydrocarbon molar ratio", 1, 8),
  LHSV: P(1.8, "1/h", "A", "Liquid hourly space velocity (total catalyst)", 0.8, 4),
  k1: P(40, "1/h", "A", "Naphthene dehydrogenation rate constant at 500 C"),
  E1: P(80, "kJ/mol", "A", "Dehydrogenation activation energy"),
  k2: P(2.2, "1/h", "A", "Paraffin dehydrocyclisation rate constant at 500 C (C8 reference)"),
  E2: P(140, "kJ/mol", "A", "Dehydrocyclisation activation energy"),
  k3: P(0.6, "1/h", "A", "Paraffin hydrocracking rate constant at 500 C"),
  E3: P(170, "kJ/mol", "A", "Hydrocracking activation energy"),
  k4: P(0.06, "1/h", "A", "Naphthene hydrocracking rate constant at 500 C"),
  activity: P(100, "%", "A", "Catalyst relative activity (chloride / coke state)", 40, 130),
  Tfeh: P(470, "C", "A", "Combined feed exchanger hot-side outlet (charge heater inlet)", 380, 500),
  heaterEff: P(90, "%", "A", "Fired heater efficiency (LHV)", 70, 95),
};

const CAT_SPLIT = [0.10, 0.15, 0.25, 0.50]; // catalyst distribution between the reactors [A] (typical public)
const MC = MW_ELEM.C;
/** Blending RON by family and carbon number (linear by volume) [A]; aromatics by molecule. */
const RON_P = (n: number) => Math.max(20, 100 - 13 * (n - 4)); // reformate iso/normal paraffin mix: C5 87, C6 74, C7 61 ...
const RON_N = (n: number) => Math.max(40, 90 - 7 * (n - 6));
const RON_A: Record<string, number> = { BZ: 99, TOL: 120, EB: 115, PX: 120, MX: 120, OX: 115 }; // blending-type values [A]
const RON_A_CUT = 115;
const RON_D: Record<string, number> = { iC4: 101, nC4: 94, iC5: 92, nC5: 62, nC6: 25, MCP: 91, CH: 83, nC7: 0, MCH: 75 };
const C8_SPLIT: Record<string, number> = { EB: 0.18, PX: 0.22, MX: 0.42, OX: 0.18 }; // reformate C8A [A], near equilibrium


function lnK(ids: Record<string, number>, T: number): number {
  let g = 0;
  for (const [id, nu] of Object.entries(ids)) g += nu * gApparent(comp(id), T);
  return -g / (R * T);
}
function dHr(ids: Record<string, number>, T: number): number {
  let h = 0;
  for (const [id, nu] of Object.entries(ids)) h += nu * hIG(comp(id), T);
  return h; // J/mol
}

export interface CcrResult {
  unit: UnitResult;
  products: { reformate: Stream; netGas: Stream; lpg: Stream; fuelGas: Stream };
  h2Make: number; h2Purity: number; RON: number;
  profile: { x: number[]; T: number[] };
}

/** Research octane number of a gasoline-range stream by linear volumetric blending [A]. */
export function blendRON(s: Stream): number {
  let V = 0, VR = 0;
  for (let j = 0; j < COMPONENTS.length; j++) {
    const c = COMPONENTS[j], m = s.d[j];
    if (m <= 0 || !c.SG60 || c.id === "H2O") continue;
    const ron = RON_A[c.id] ?? RON_D[c.id];
    if (ron === undefined) continue;
    const v = m / c.SG60; V += v; VR += v * ron;
  }
  for (let i = 0; i < NCUT; i++) {
    if (s.m[i] <= 0) continue;
    const n = carbonNumber(CUT_TB_K[i]);
    const hc = s.hc(i), a = s.ar[i], nn = s.na[i], pp = Math.max(0, hc - a - nn);
    const sgA = 0.87 + 0.005 * (n - 7), sgN = 0.77 + 0.006 * (n - 7), sgP = 0.69 + 0.012 * (n - 7);
    for (const [m, sg, ron] of [[a, sgA, RON_A_CUT], [nn, sgN, RON_N(n)], [pp, sgP, RON_P(n)]] as const) { const v = m / sg; V += v; VR += v * ron; }
  }
  return V > 0 ? VR / V : NaN;
}

export function runCcr(feed: Stream, ov?: Overrides): CcrResult {
  const p = reader(CCR_PARAMS, ov);
  const warnings: SimWarning[] = [];
  if (feed.mass <= 0) throw new SimError("U-350", "no feed");
  if (feed.sulphurPpm > 1) warnings.push({ where: "U-350", severity: "warning", message: `Reformer feed sulphur ${feed.sulphurPpm.toFixed(2)} ppm > 0.5 ppm: platinum catalyst poisoning` });
  const Pbar = p.raw("Preactor"), WAIT = p.si("WAIT"), act = p.si("activity");
  const nc = NCUT;
  const nCarb = CUT_TB_K.map((tb) => carbonNumber(tb));
  const hP = CUT_TB_K.map((_, i) => familyH(i).P), hN = CUT_TB_K.map((_, i) => familyH(i).N), hA = CUT_TB_K.map((_, i) => familyH(i).A);
  // carbon of each family per cut, kg/s
  const cP = new Float64Array(nc), cN = new Float64Array(nc), cA = new Float64Array(nc);
  for (let i = 0; i < nc; i++) {
    const hc = feed.hc(i);
    if (hc <= 0) continue;
    const a = feed.ar[i], n = feed.na[i], pp = Math.max(0, hc - a - n);
    cA[i] = a * (1 - hA[i]); cN[i] = n * (1 - hN[i]); cP[i] = pp * (1 - hP[i]);
  }
  const cA0 = Float64Array.from(cA), cN0 = Float64Array.from(cN), cP0 = Float64Array.from(cP);
  // moles per kg carbon of each family member (CnH...) : 1 / (n * MC) kmol per kg C
  const molPerC = (i: number) => 1 / (nCarb[i] * MC); // kmol/kg C
  // discrete feed hydrocarbons (C5 etc.) as inert diluent
  let nInert = 0;
  for (let j = 0; j < COMPONENTS.length; j++) if (feed.d[j] > 0 && COMPONENTS[j].id !== "H2O") nInert += feed.d[j] / COMPONENTS[j].MW;
  let nHC = nInert;
  for (let i = 0; i < nc; i++) nHC += (cP[i] + cN[i] + cA[i]) * molPerC(i);
  const nH2rec = p.raw("H2HC") * nHC; // kmol/s recycle H2 (pure H2 assumed for the kinetics) [A]
  let nH2 = nH2rec, nGas = 0, cGas = 0; // produced light gas kmol and carbon
  // equilibrium and enthalpy representatives
  const rx = {
    dh6: { BZ: 1, H2: 3, CH: -1 }, dh7: { TOL: 1, H2: 3, MCH: -1 },
    dc6: { MCP: 1, H2: 1, nC6: -1 }, dc7: { MCH: 1, H2: 1, nC7: -1 },
    hc: { C3H8: 1, nC4: 1, nC7: -1, H2: -1 },
  };
  const kArr = (k: number, E: number, T: number) => k * act * Math.exp((-E / R) * (1 / T - 1 / 773.15));
  const k1 = p.raw("k1"), E1 = p.si("E1"), k2 = p.raw("k2"), E2 = p.si("E2"), k3 = p.raw("k3"), E3 = p.si("E3"), k4 = p.raw("k4");
  const tauTot = 1 / p.raw("LHSV");
  const cpHC = (i: number, T: number) => cpIG(comp("nC7"), T) * (nCarb[i] / 7); // J/mol/K lumped [A]
  const cpH2 = (T: number) => cpIG(comp("H2"), T);
  const profX: number[] = [], profT: number[] = [];
  const heaterQ: number[] = [];
  const Toutlets: number[] = [];
  let x = 0, T = WAIT;
  const heatCap = (Tk: number) => {
    let c = nH2 * cpH2(Tk) * 1000 + nInert * 1000 * cpIG(comp("nC6"), Tk) + nGas * 1000 * cpIG(comp("C3H8"), Tk);
    for (let i = 0; i < nc; i++) c += (cP[i] + cN[i] + cA[i]) * molPerC(i) * 1000 * cpHC(i, Tk);
    return c; // W/K
  };
  // charge heater: from the feed/effluent exchanger outlet to WAIT
  const Tfeh = p.si("Tfeh");
  heaterQ.push(0.5 * (heatCap(Tfeh) + heatCap(WAIT)) * (WAIT - Tfeh));
  for (let r = 0; r < 4; r++) {
    if (r > 0) heaterQ.push(0.5 * (heatCap(T) + heatCap(WAIT)) * (WAIT - T));
    T = WAIT;
    const tauR = tauTot * CAT_SPLIT[r];
    const steps = 300, dt = tauR / steps;
    profX.push(x); profT.push(T - 273.15);
    for (let s = 0; s < steps; s++) {
      const K16 = Math.exp(lnK(rx.dh6, T)), K17 = Math.exp(lnK(rx.dh7, T));
      const K26 = Math.exp(lnK(rx.dc6, T)), K27 = Math.exp(lnK(rx.dc7, T));
      const H1 = dHr(rx.dh7, T), H2 = dHr(rx.dc7, T), H3 = dHr(rx.hc, T);
      const kk1 = kArr(k1, E1, T), kk2 = kArr(k2, E2, T), kk3 = kArr(k3, E3, T) * Math.sqrt(Pbar / 3.5), kk4 = kArr(k4, E3, T) * Math.sqrt(Pbar / 3.5);
      let nTot = nH2 + nInert + nGas;
      for (let i = 0; i < nc; i++) nTot += (cP[i] + cN[i] + cA[i]) * molPerC(i);
      const pH2 = (Pbar * nH2) / nTot;
      let Qrx = 0, dH2 = 0;
      for (let i = 0; i < nc; i++) {
        if (cP[i] + cN[i] + cA[i] <= 0 || nCarb[i] < 5.5) continue;
        const c6 = nCarb[i] < 6.6;
        const yN = (cN[i] * molPerC(i)) / nTot, yA = (cA[i] * molPerC(i)) / nTot, yP = (cP[i] * molPerC(i)) / nTot;
        const K1 = c6 ? K16 : K17, K2 = c6 ? K26 : K27;
        const Q1 = yN > 1e-15 ? (yA * pH2 ** 3) / yN : 1e30;
        const Q2 = yP > 1e-15 ? (yN * pH2) / yP : 1e30;
        const an = Math.min(1.6, Math.max(0.08, ((nCarb[i] - 5.5) / 2.5) ** 2)); // C6 0.16, C7 0.6, C8 1
        let r1 = kk1 * cN[i] * (1 - Q1 / K1) * dt; // kg C moved N -> A
        let r2 = an * kk2 * cP[i] * (1 - Q2 / K2) * dt; // kg C moved P -> N
        const r3 = kk3 * cP[i] * dt * Math.min(1.5, nCarb[i] / 8), r4 = kk4 * cN[i] * dt;
        r1 = Math.max(-cA[i], Math.min(cN[i], r1));
        r2 = Math.max(-cN[i], Math.min(cP[i] - r3, r2));
        cN[i] += -r1 + r2 - r4; cA[i] += r1; cP[i] += -r2 - r3;
        cGas += r3 + r4;
        const mol1 = r1 * molPerC(i), mol2 = r2 * molPerC(i), mol3 = (r3 + r4) * molPerC(i);
        dH2 += 3 * mol1 + mol2 - mol3; // rough H2 accounting for the kinetics (exact ledger below)
        nGas += mol3 * 2 * (nCarb[i] / 7); // cracking of CnH... gives ~2n/7 light molecules [A]
        Qrx += (mol1 * H1 + mol2 * H2 + mol3 * H3) * 1000; // W (kmol/s x J/mol x 1000)
      }
      nH2 += dH2;
      T -= Qrx / heatCap(T);
      x += CAT_SPLIT[r] / steps;
      if (s % 30 === 29) { profX.push(x); profT.push(T - 273.15); }
    }
    Toutlets.push(T);
  }

  // ---- exact element construction of the reactor effluent (without recycle gas)
  const eff = feed.clone("CCR reactor effluent");
  let hRel = 0; // hydrogen released by the hydrocarbons (kg/s); H2 make = hRel - H in light gases
  for (let i = 0; i < nc; i++) {
    const dm = (c: number, h: number) => c / (1 - h);
    const mA0 = dm(cA0[i], hA[i]), mN0 = dm(cN0[i], hN[i]), mP0 = dm(cP0[i], hP[i]);
    const mA1 = dm(cA[i], hA[i]), mN1 = dm(cN[i], hN[i]), mP1 = dm(cP[i], hP[i]);
    const dMass = mA1 + mN1 + mP1 - (mA0 + mN0 + mP0); // includes carbon lost to gas
    const dC = cA[i] + cN[i] + cP[i] - (cA0[i] + cN0[i] + cP0[i]);
    const dH = dMass - dC;
    eff.m[i] += dMass; eff.h[i] += dH; eff.ar[i] += mA1 - mA0; eff.na[i] += mN1 - mN0;
    hRel -= dH;
  }
  // light gases from cracked carbon [A] carbon split
  const g = { CH4: 0.10, C2H6: 0.20, C3H8: 0.34, iC4: 0.20, nC4: 0.16 };
  for (const [id, f] of Object.entries(g)) hRel -= putMolecule(eff, id, f * cGas);
  // aromatic carbon of C6/C7/C8 cuts to discrete BTX
  const cutOf = (tC: number) => CUT_TB_K.findIndex((tb, i) => tC + 273.15 < tb + 10 && i >= 0);
  const mapA: [number, Record<string, number>][] = [[cutOf(80), { BZ: 1 }], [cutOf(100), { TOL: 1 }], [cutOf(120), { TOL: 1 }], [cutOf(140), C8_SPLIT]];
  const usedCuts = new Set<number>();
  for (const [i, split] of mapA) {
    if (i < 0 || usedCuts.has(i) || eff.ar[i] <= 0) continue;
    usedCuts.add(i);
    const mA = eff.ar[i], C = mA * (1 - hA[i]), H = mA - C;
    eff.m[i] -= mA; eff.h[i] -= H; eff.ar[i] = 0;
    hRel += H;
    for (const [id, f] of Object.entries(split)) hRel -= putMolecule(eff, id, f * C);
  }
  if (hRel <= 0) throw new SimError("U-350", "reformer consumed hydrogen: check feed / conditions");
  const h2Made = (hRel / (2 * MW_ELEM.H)) * comp("H2").MW; // kg/s H2, same element mass as hRel
  eff.addD("H2", h2Made);
  eff.validate("U-350");

  // ---- separation: H2-rich net gas, LPG, stabilised reformate (lumped recontacting + stabiliser) [A]
  const gp = gasPlant(eff, { C2: 0.05, C3: 0.75, C4: 0.97 });
  const netGas = gp.fuelGas; netGas.name = "CCR net gas (H2-rich)";
  const lpg = gp.lpg; lpg.name = "CCR LPG";
  const reformate = gp.liquid; reformate.name = "Reformate (C5+)";
  reformate.T = 313.15; reformate.P = 10e5;
  const fuelGas = new Stream("CCR fuel gas (none: net gas to H2 network)");
  const molH2 = netGas.dk("H2") / 2.01588;
  let molNet = 0;
  for (let j = 0; j < COMPONENTS.length; j++) molNet += netGas.d[j] / COMPONENTS[j].MW;
  const h2Purity = molNet > 0 ? molH2 / molNet : 0;
  const RON = blendRON(reformate);
  const aro = reformate.aromaticsWt;
  const Qtot = heaterQ.reduce((a, b) => a + b, 0);
  const yields = (s: Stream) => (100 * s.mass) / feed.mass;
  const kpis = {
    feed: kpi("Feed (hydrotreated heavy naphtha)", feed.mass * 3.6, "t/h", 1),
    WAIT: kpi("Reactor inlet temperature", WAIT - 273.15, "degC", 0),
    dT1: kpi("Reactor 1 temperature drop", WAIT - Toutlets[0], "K", 0, "largest: fast endothermic naphthene dehydrogenation"),
    dT2: kpi("Reactor 2 temperature drop", WAIT - Toutlets[1], "K", 0),
    dT3: kpi("Reactor 3 temperature drop", WAIT - Toutlets[2], "K", 0),
    dT4: kpi("Reactor 4 temperature drop", WAIT - Toutlets[3], "K", 0, "smallest: slow dehydrocyclisation + exothermic hydrocracking"),
    yield: kpi("C5+ reformate yield", yields(reformate), "wt%", 1),
    RON: kpi("Reformate RON (linear volumetric blending)", RON, "-", 1),
    aro: kpi("Reformate aromatics", aro, "wt%", 1),
    bz: kpi("Benzene in reformate", (100 * reformate.dk("BZ")) / Math.max(1e-12, reformate.mass), "wt%", 2),
    h2: kpi("Net hydrogen make", h2Made * 3.6, "t/h", 2),
    h2wt: kpi("Hydrogen yield", (100 * h2Made) / feed.mass, "wt% of feed", 2),
    purity: kpi("Net gas H2 purity", 100 * h2Purity, "mol%", 1),
    lpg: kpi("LPG yield", yields(lpg), "wt%", 1),
    heaters: kpi("Charge + inter-heater duty", Qtot / 1e6, "MW", 1),
  };
  const unit = unitResult({
    id: "U-350", name: "CCR reformer",
    inlets: { feed },
    outlets: { reformate, netGas, lpg, water: gp.water },
    kpis,
    utilities: { firedDuty: Qtot, firedEfficiency: p.si("heaterEff"), power: 25e3 * feed.mass * 3.6 /* 25 kWh/t, recycle compressor [A] */, steamHP: -0.12 * feed.mass, coolingDuty: 0.6 * Qtot },
    warnings,
    model: { name: "Smith-type lumped kinetics per cut, DB equilibrium, 4 adiabatic reactors", status: "illustrative", basis: "Smith 1959 structure (R-SMITH-1959); K and dH from component DB; rate constants [A]" },
    profiles: { temperature: { x: profX, T: profT }, heaters: heaterQ.map((q, i) => ({ heater: i === 0 ? "charge" : `inter-heater ${i}`, MW: q / 1e6 })) },
  });
  return { unit, products: { reformate, netGas, lpg, fuelGas }, h2Make: h2Made, h2Purity, RON, profile: { x: profX, T: profT } };
}
