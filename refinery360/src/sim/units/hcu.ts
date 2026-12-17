/**
 * Zone E - Two-stage hydrocracker with unconverted-oil (UCO) recycle.
 *
 * Stage 1 (pretreat: HDS/HDN/saturation) reuses the generic hydrotreater model (runHdt "HCU1").
 * Stage 2 (cracking) is a continuous-lumping model after Laxminarasimhan, Verma and Ramachandran
 * (R-LVR-1996), applied on the 27 TBP cuts:
 *   theta_i = (Tb_i - Tb_light) / (Tb_heavy - Tb_light)            normalised boiling point
 *   k_i     = k_max(T) * theta_i^(1/n)                              heavier molecules crack faster
 *   dC_i/dtau = - k_i C_i + sum_{l>i} k_l C_l (1 - g) w(i, l)       carbon of cut i
 *   w(i, l) proportional to y^a (1 - y)^b,  y = TbC_i / TbC_l        daughter distribution (normalised)
 *   g = gas (C1-C4) share of cracked carbon
 * k_max(T) = k_ref exp(-E/R (1/T - 1/653 K)). The daughter exponent a falls with temperature (more
 * secondary cracking makes the product lighter). Every constant is an ASSUMPTION [A], calibrated so that
 * conversion per pass is about 60-70 % at 380 C and LHSV 1.5 1/h (typical public ranges).
 *
 * Element bookkeeping: cracked carbon is removed from each cut with its own hydrogen (takeHydrocarbon) and
 * placed in lighter cuts as saturated products with family-based hydrogen contents (putHydrocarbon). The
 * hydrogen deficit is the chemical H2 consumption, so H2 use is an OUTPUT and C/H close exactly.
 * Recycle: UCO (370 C+) is recycled to extinction except for a bleed (to the steam cracker: a hydrogen-rich,
 * paraffinic, low-BMCI feed). The recycle is converged by successive substitution.
 */
import { Stream, CUT_FIELDS } from "../stream/stream";
import { CUT_TB_K, NCUT } from "../thermo/cuts";
import { streamEnthalpy } from "../thermo/flash";
import { R } from "../core/constants";
import { SimError, SimWarning } from "../core/errors";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { Ledger, takeHydrocarbon, putHydrocarbon, putMolecule, mixH, saturate, hds, hdn } from "./chem";
import { runHdt } from "./hdt";
import { buildProducts, simpleSplitter } from "./fractionator";
import { kpi, settle, unitResult, gasPlant } from "./common";
import { wegstein } from "../core/numerics";
import type { UnitResult } from "../unitops/types";

export const HCU_PARAMS: ParamSet = {
  WABT: P(380, "C", "A", "Cracking-bed weighted average temperature", 340, 430),
  LHSV: P(1.5, "1/h", "A", "Cracking-bed LHSV on combined feed at the design recycle ratio 0.6 (fixes catalyst volume)", 0.5, 4),
  Preactor: P(160, "bar", "A", "Reactor pressure", 80, 200),
  kmax: P(2.2, "1/h", "A", "Cracking rate constant of the heaviest lump at 380 C"),
  E: P(140, "kJ/mol", "A", "Hydrocracking activation energy (lit. 120-200)"),
  nExp: P(1.5, "-", "A", "Laxminarasimhan exponent n in k = kmax theta^(1/n)"),
  aDist: P(1.8, "-", "A", "Daughter distribution exponent a (selectivity to middle distillates)"),
  bDist: P(1.2, "-", "A", "Daughter distribution exponent b"),
  gas: P(5, "%", "A", "Share of cracked carbon going to C1-C4", 1, 20),
  aroSat: P(40, "%", "A", "Saturation of residual aromatics over the cracking catalyst", 0, 95),
  bleed: P(5, "%", "A", "UCO bleed as % of UCO make (rest recycled)", 1, 100),
  ucoCut: P(370, "C", "A", "Main fractionator UCO cut point", 330, 400),
  activity: P(100, "%", "A", "Cracking catalyst relative activity", 30, 130),
};

export interface HcuResult {
  unit: UnitResult; stage1: UnitResult;
  products: { offgas: Stream; lpg: Stream; naphtha: Stream; kero: Stream; diesel: Stream; ucoBleed: Stream; sourWater: Stream; purge: Stream };
  h2Makeup: number; conversionPerPass: number; overallConversion: number; recycleRatio: number;
}

/** Stage-2 cracking: returns the effluent and the ledger. */
function crack(feed: Stream, T: number, tau: number, p: ReturnType<typeof reader>, L: Ledger) {
  const TL = 150 + 273.15, TH = 600 + 273.15;
  const kmax = p.raw("kmax") * p.si("activity") * Math.exp((-p.si("E") / R) * (1 / T - 1 / 653.15));
  const n = p.raw("nExp"), g = p.si("gas");
  const a = p.raw("aDist") * Math.exp(-(T - 653.15) / 150), b = p.raw("bDist");
  const theta = CUT_TB_K.map((tb) => Math.max(0, (tb - TL) / (TH - TL)));
  const k = theta.map((t) => (t > 0 ? kmax * Math.min(1.3, t) ** (1 / n) : 0));
  // daughter kernel w[l][i], normalised over i < l
  const w: number[][] = [];
  for (let l = 0; l < NCUT; l++) {
    const row = new Array(NCUT).fill(0);
    let s = 0;
    for (let i = 0; i < l; i++) { const y = (CUT_TB_K[i] - 273.15) / (CUT_TB_K[l] - 273.15); row[i] = y ** a * Math.max(1e-6, 1 - y) ** b; s += row[i]; }
    for (let i = 0; i < l; i++) row[i] = s > 0 ? row[i] / s : 0;
    w.push(row);
  }
  const C0 = Array.from({ length: NCUT }, (_, i) => feed.carbon(i));
  const C = [...C0];
  let Cgas = 0;
  const steps = 200, dt = tau / steps;
  for (let s = 0; s < steps; s++) {
    const dC = new Array(NCUT).fill(0);
    for (let l = 0; l < NCUT; l++) {
      if (k[l] <= 0 || C[l] <= 0) continue;
      const r = C[l] * (1 - Math.exp(-k[l] * dt));
      dC[l] -= r; Cgas += r * g;
      for (let i = 0; i < l; i++) dC[i] += r * (1 - g) * w[l][i];
    }
    for (let i = 0; i < NCUT; i++) C[i] += dC[i];
  }
  // unreacted original carbon of each cut
  const U = C0.map((c, i) => c * Math.exp(-k[i] * tau));
  const out = feed.clone("HCU reactor effluent");
  for (let i = 0; i < NCUT; i++) if (C0[i] > 0 && U[i] < C0[i]) {
    const t = takeHydrocarbon(out, i, 1 - U[i] / C0[i]);
    L.h2 -= t.H;
  }
  // new material: iso-paraffin rich, some naphthenes, few aromatics [A]
  for (let i = 0; i < NCUT; i++) {
    const add = C[i] - U[i];
    if (add > 1e-15) L.h2 += putHydrocarbon(out, i, add, mixH(i, 0.62, 0.33, 0.05), 0.05, 0.33);
  }
  // gas: hydrocracking gives mostly C3/C4 (iso-rich), little C1/C2 [A]
  L.h2 += putMolecule(out, "CH4", 0.04 * Cgas) + putMolecule(out, "C2H6", 0.08 * Cgas) + putMolecule(out, "C3H8", 0.33 * Cgas)
    + putMolecule(out, "iC4", 0.35 * Cgas) + putMolecule(out, "nC4", 0.20 * Cgas);
  // the cracking catalyst also desulphurises / denitrogenates what stage 1 left [A]
  for (let i = 0; i < NCUT; i++) { hds(out, i, "s1", out.s1[i] * 0.99, L); hds(out, i, "s2", out.s2[i] * 0.97, L); hdn(out, i, out.n[i] * 0.95, L); }
  // residual aromatic saturation
  const sat = p.si("aroSat");
  for (let i = 0; i < NCUT; i++) if (out.ar[i] > 0) saturate(out, i, out.ar[i] * sat, L);
  out.validate("HCU stage 2");
  return out;
}

function heavyMass(s: Stream, cutC: number): number {
  let m = 0;
  for (let i = 0; i < NCUT; i++) if (CUT_TB_K[i] - 273.15 > cutC) m += s.m[i];
  return m;
}

export function runHcu(feed: Stream, ov?: Overrides, stage1Ov?: Overrides, makeupComp: Record<string, number> = { H2: 0.999, CH4: 0.001 }): HcuResult {
  const p = reader(HCU_PARAMS, ov);
  const warnings: SimWarning[] = [];
  if (feed.mass <= 0) throw new SimError("U-300", "no feed");
  const s1 = runHdt("HCU1", "U-300/1", feed, { cutLo: 0, ...(stage1Ov ?? {}) }, makeupComp);
  const fresh = s1.product.clone("HCU stage-2 fresh feed");
  // stage-1 light ends join the stage-2 effluent downstream
  const T = p.si("WABT"), Pr = p.si("Preactor");
  const ucoCut = p.raw("ucoCut"), bleed = p.si("bleed");
  const Vcat = (1.6 * fresh.liquidVolume60().V) / p.raw("LHSV"); // catalyst volume: LHSV stated on combined feed at recycle ratio 0.6 [A]
  // recycle converged by Wegstein acceleration on the flattened recycle-stream vector
  const flat = (s: Stream) => [...s.d, ...CUT_FIELDS.flatMap((f) => [...s[f]])];
  const unflat = (x: number[]) => {
    const s = new Stream("UCO recycle", 573.15, Pr); let k = 0;
    for (let j = 0; j < s.d.length; j++) s.d[j] = Math.max(0, x[k++]);
    for (const f of CUT_FIELDS) for (let i = 0; i < NCUT; i++) s[f][i] = Math.max(0, x[k++]);
    return s;
  };
  let eff = fresh, L = new Ledger(), uco = new Stream("uco");
  const loop = (rIn: Stream) => {
    const comb = fresh.clone("combined feed"); comb.addFlows(rIn);
    const tau = Vcat / comb.liquidVolume60().V; // h
    L = new Ledger();
    eff = crack(comb, T, tau, p, L);
    uco = buildProducts(eff, [ucoCut], [6], ["light", "uco"])[1]; // logistic TBP split (no flash needed)
    const rOut = uco.clone("UCO recycle"); rOut.scale(1 - bleed);
    return rOut;
  };
  const x0 = flat(loop(new Stream("UCO recycle")));
  const wg = wegstein((x) => flat(loop(unflat(x))), x0, { tol: 1e-9, maxIter: 150, qmin: -10, qmax: 0 });
  const it = wg.iterations;
  const recIn = unflat(wg.x);
  const recOut = loop(recIn);
  const err = Math.abs(recOut.mass - recIn.mass) / fresh.mass;
  if (!wg.converged && err > 1e-6) warnings.push({ where: "U-300", severity: "warning", message: `UCO recycle not converged (${err.toExponential(1)})` });
  const rec = recIn;
  const comb = fresh.clone("HCU combined feed"); comb.addFlows(rec);
  const heavyIn = heavyMass(comb, ucoCut), heavyOut = heavyMass(eff, ucoCut);
  const convPass = 1 - heavyOut / Math.max(1e-12, heavyIn);

  // heat of reaction at WABT (formation basis): products - (feed + consumed H2)
  const hin = comb.clone(); hin.addD("H2", L.h2); hin.T = T; hin.P = Pr; settle(hin);
  const hout = eff.clone(); hout.T = T; hout.P = Pr; settle(hout);
  const dHr = streamEnthalpy(hout) - streamEnthalpy(hin); // W (negative = exothermic)

  // fractionation: UCO split (same allocation as the recycle loop), then debutaniser and side draws
  const [lightEff] = buildProducts(eff, [ucoCut], [6], ["light", "uco"]);
  const all = lightEff.clone("HCU fractionator feed");
  all.addFlows(s1.wildNaphtha); all.addFlows(s1.offgas);
  all.T = 573.15; all.P = 3e5; settle(all);
  const deC4 = simpleSplitter("HCU debutaniser", all, 30, 4, 10e5, 1.0, true);
  const gp = gasPlant(deC4.top);
  const offgas = gp.fuelGas; offgas.name = "HCU off-gas";
  const lpg = gp.lpg; lpg.name = "HCU LPG";
  const nIn = deC4.bot.clone(); nIn.addFlows(gp.liquid);
  const sN = simpleSplitter("HCU naphtha splitter", nIn, 155, 5, 2e5, 1.0);
  const sK = simpleSplitter("HCU kero side draw", sN.bot, 260, 6, 1.6e5, 0.6);
  const naphtha = sN.top; naphtha.name = "HCU naphtha";
  const kero = sK.top; kero.name = "HCU kerosene (jet)";
  const diesel = sK.bot; diesel.name = "HCU diesel";
  // bleed = UCO make minus the recycle actually fed (exact closure; equals bleed fraction x UCO at convergence)
  const ucoBleed = uco.clone("HCU UCO bleed"); ucoBleed.addFlows(rec, -1); ucoBleed.validate("U-300 bleed");
  const sD = { Qr: 0, Qc: 0 };
  const h2Stage2 = L.h2 * 1.04; // + 4 % dissolved/purge losses in the second-stage loop [A]
  const loss = Stream.of("HCU stage-2 H2 losses", 313.15, Pr, { H2: L.h2 * 0.04 });
  const makeup2 = Stream.of("HCU stage-2 makeup H2", 313.15, Pr, { H2: h2Stage2 });
  const h2Makeup = s1.h2Makeup + h2Stage2;
  const yields = (s: Stream) => (100 * s.mass) / feed.mass;
  const VfeedM3h = feed.liquidVolume60().V * 3600;
  const kpis = {
    feed: kpi("Fresh feed", feed.mass * 3.6, "t/h", 1),
    WABT: kpi("Cracking WABT", T - 273.15, "degC", 1),
    conv: kpi("Conversion per pass (370 C+)", 100 * convPass, "%", 1, "", 50, 80),
    overall: kpi("Overall conversion", 100 * (1 - ucoBleed.mass / feed.mass), "%", 1),
    rr: kpi("Recycle ratio (recycle / fresh)", rec.mass / fresh.mass, "-", 2),
    lpg: kpi("LPG yield", yields(lpg), "wt%", 1),
    naphtha: kpi("Naphtha yield", yields(naphtha), "wt%", 1),
    kero: kpi("Kerosene (jet) yield", yields(kero), "wt%", 1),
    diesel: kpi("Diesel yield", yields(diesel), "wt%", 1),
    middle: kpi("Middle-distillate selectivity", (100 * (kero.mass + diesel.mass)) / Math.max(1e-9, feed.mass - ucoBleed.mass), "% of converted", 1),
    h2: kpi("Makeup H2 (both stages)", h2Makeup * 3.6, "t/h", 2),
    h2v: kpi("H2 consumption", (h2Makeup / 2.01588 * 22.414 * 3600) / VfeedM3h, "Nm3/m3", 0),
    dHr: kpi("Heat of reaction (stage 2)", (-dHr / feed.mass) / 1000, "kJ/kg feed released", 0),
    dieselS: kpi("Diesel sulphur", diesel.sulphurPpm, "ppm", 1),
    iterations: kpi("Recycle iterations", it, "-", 0),
  };
  const unit = unitResult({
    id: "U-300", name: "Hydrocracker (two-stage, UCO recycle)",
    inlets: { fresh: s1.product, wild: s1.wildNaphtha, off: s1.offgas, makeup2 },
    outlets: { offgas, lpg, naphtha, kero, diesel, ucoBleed, condW: gp.water, loss },
    kpis,
    utilities: { firedDuty: Math.max(0, deC4.Qr) + Math.max(0, sN.Qr) + Math.max(0, sK.Qr) + Math.max(0, sD.Qr), firedEfficiency: 0.88, power: 30e3 * feed.mass * 3.6 /* 30 kWh/t [A] */, coolingDuty: deC4.Qc + sN.Qc + sK.Qc + sD.Qc, steamMP: 0.02 * feed.mass },
    warnings,
    model: { name: "Continuous-lumping hydrocracking with exact element ledger; UCO recycle", status: "illustrative", basis: "Laxminarasimhan et al. 1996 structure (R-LVR-1996); constants [A]" },
    profiles: { reactorDistribution: Array.from({ length: NCUT }, (_, i) => ({ TbC: CUT_TB_K[i] - 273.15, feed: comb.m[i], product: eff.m[i] })) },
  });
  // stage-2 ledger closes against the H2 consumed; the unit closure above includes makeup2 minus losses
  // (makeup2 - loss = L.h2 enters the products): checked in tests.
  return {
    unit, stage1: s1.unit,
    products: { offgas, lpg, naphtha, kero, diesel, ucoBleed, sourWater: s1.sourWater, purge: s1.purge },
    h2Makeup, conversionPerPass: convPass, overallConversion: 1 - ucoBleed.mass / feed.mass, recycleRatio: rec.mass / fresh.mass,
  };
}
