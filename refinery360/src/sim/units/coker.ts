/**
 * Zone G - Delayed coker (vacuum residue upgrading) with a green-coke quality check for ANODE-grade use
 * (calcined petroleum coke is the carbon source of aluminium-smelter anodes).
 *
 * Yields: Gary-Handwerk-Kaiser correlations in the feed Conradson carbon residue CCR (wt%) (R-GHK-2007) [L, verify]:
 *   coke = 1.6 CCR ;  gas (C4-) = 7.8 + 0.144 CCR ;  naphtha (C5-204 C) = 11.29 + 0.343 CCR ;  gas oil = rest
 * corrected for drum pressure and recycle [A]: coke x (1 + 0.04 (P - 2.0 bar)) x (1 + 0.6 recycle), the gas oil
 * absorbing the difference. Gas composition, product boiling ranges, sulphur/nitrogen distribution and product
 * hydrogen targets are ASSUMPTIONS [A]. Metals and most CCR leave with the coke.
 * Element balance: carbon is placed exactly; the hydrogen left after gases, H2S, NH3 and coke is distributed over
 * the liquids with fixed relative H targets and a common scale factor (reported), so C/H/S/N/metals close exactly.
 * Furnace duty: sensible + vaporisation heat of the feed (+ recycle) from the fractionator-bottom temperature to
 * the coil outlet (PT flashes). The heat of reaction is not reported: the formation enthalpy of coke is not known
 * well enough on this basis to give even its sign reliably.
 */
import { Stream } from "../stream/stream";
import { CUT_EDGES_C, NCUT } from "../thermo/cuts";
import { streamEnthalpy } from "../thermo/flash";
import { comp, elementMassFractions } from "../thermo/db";
import { SimError, SimWarning } from "../core/errors";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { addByElement, putMolecule } from "./chem";
import { gasPlant, kpi, settle, unitResult } from "./common";
import type { UnitResult } from "../unitops/types";

export const COKER_PARAMS: ParamSet = {
  COT: P(495, "C", "A", "Furnace coil outlet temperature", 470, 515),
  Pdrum: P(2.0, "bar", "A", "Coke drum pressure (gauge ~1 barg)", 1.3, 5),
  recycle: P(0.10, "-", "A", "Natural + forced recycle ratio", 0, 0.5),
  Tin: P(320, "C", "A", "Furnace inlet temperature (fractionator bottoms)", 250, 360),
  cycle: P(18, "h", "A", "Coking cycle time per drum", 12, 24),
  rhoCoke: P(850, "kg/m3", "A", "Green coke bulk density in the drum", 700, 1000),
  drumD: P(9, "m", "A", "Coke drum diameter", 6, 10),
  hCoke: P(4.0, "wt%", "A", "Hydrogen in green coke (volatile matter)", 3, 6),
  anodeS: P(3.0, "wt%", "A", "Anode-grade green coke sulphur limit (typical public range, verify vs smelter spec)", 0.5, 5),
  anodeMet: P(500, "ppm", "A", "Anode-grade Ni+V limit (typical public range, verify vs smelter spec)", 100, 1000),
  heaterEff: P(88, "%", "A", "Furnace efficiency", 70, 95),
};

/** Gas (C4-) composition by mass [A]: coker gas is methane-rich with some olefins. */
const GAS_SPLIT: Record<string, number> = { H2: 0.012, CH4: 0.33, C2H6: 0.17, C2H4: 0.04, C3H8: 0.14, C3H6: 0.09, nC4: 0.1, iC4: 0.03, "1C4=": 0.088 };
const S_DIST = [0.32, 0.07, 0.2, 0.13, 0.28]; // H2S, naphtha, LCGO, HCGO, coke [A]
const N_DIST = [0.05, 0.03, 0.12, 0.2, 0.6];
const H_TARGET = { N: 0.145, L: 0.13, H: 0.115 };
const ARO = { N: [0.15, 0.2], L: [0.35, 0.2], H: [0.55, 0.15] };

export interface CokerResult {
  unit: UnitResult;
  products: { fuelGas: Stream; lpg: Stream; naphtha: Stream; lcgo: Stream; hcgo: Stream; coke: Stream; sourWater: Stream };
  anode: { S: number; metals: number; grade: "anode" | "fuel"; reasons: string[] };
}

export function runCoker(feed: Stream, ov?: Overrides): CokerResult {
  const p = reader(COKER_PARAMS, ov);
  const warnings: SimWarning[] = [];
  if (feed.mass <= 0) throw new SimError("U-400", "no feed");
  const ccr = feed.ccrWt;
  const Pd = p.raw("Pdrum"), rr = p.raw("recycle");
  const tempF = 1 - 0.004 * (p.raw("COT") - 495); // higher COT drives more volatiles out of the drum [A]
  let coke = 1.6 * ccr * (1 + 0.04 * (Pd - 2.0)) * (1 + 0.6 * rr) * tempF;
  const gas = (7.8 + 0.144 * ccr) * (1 + 0.02 * (Pd - 2)) * (1 + 0.3 * rr);
  const naph = (11.29 + 0.343 * ccr) * (1 + 0.15 * rr);
  coke = Math.min(coke, 60);
  const go = 100 - coke - gas - naph;
  if (go < 10) throw new SimError("U-400", `coker yield correlation outside its range (CCR ${ccr.toFixed(1)} wt%)`);
  const lcgoShare = 0.48; // of gas oil, 204-350 C [A]
  const el = feed.elements();
  const Cfeed = el.C, Hfeed = el.H, Sfeed = el.S, Nfeed = el.N, Mfeed = el.M;
  const Mhc = feed.massHC;
  const sTo = S_DIST.map((f) => f * Sfeed), nTo = N_DIST.map((f) => f * Nfeed);
  const out = { gas: new Stream("coker gas", 313.15, 3e5), coke: new Stream("Green petroleum coke", 298.15, 1e5) };
  // gas molecules (mass yields -> carbon)
  let cGas = 0, hGas = 0;
  const gasMass = (gas / 100) * Mhc;
  for (const [id, f] of Object.entries(GAS_SPLIT)) {
    if (id === "H2") { out.gas.addD("H2", f * gasMass); hGas += f * gasMass; continue; }
    const C = f * gasMass * elementMassFractions(comp(id)).C;
    hGas += putMolecule(out.gas, id, C); cGas += C;
  }
  const h2s = addByElement(out.gas, "H2S", "S", sTo[0]);
  const nh3 = addByElement(out.gas, "NH3", "N", nTo[0]);
  // coke: carbon, hydrogen, coke S/N, all metals; carried in the heaviest cut as a solid lump
  const cokeMass = (coke / 100) * Mhc;
  const hk = p.si("hCoke");
  const kC = cokeMass * (1 - hk), kH = cokeMass * hk;
  const j = NCUT - 1;
  out.coke.m[j] = kC + kH + sTo[4] + nTo[4] + Mfeed; out.coke.h[j] = kH; out.coke.s2[j] = sTo[4]; out.coke.n[j] = nTo[4]; out.coke.met[j] = Mfeed;
  out.coke.ccr[j] = 0; out.coke.salt = feed.salt; // residual salts end up as coke ash
  out.coke.ar[j] = kC + kH;
  // liquids
  const Cliq = Cfeed - cGas - kC;
  const Hliq = Hfeed - hGas - (h2s.el.H ?? 0) - (nh3.el.H ?? 0) - kH;
  if (Cliq <= 0 || Hliq <= 0) throw new SimError("U-400", "coker element balance infeasible");
  const massL = { N: (naph / 100) * Mhc, L: (go / 100) * Mhc * lcgoShare, H: (go / 100) * Mhc * (1 - lcgoShare) };
  const cRaw = { N: massL.N * (1 - H_TARGET.N), L: massL.L * (1 - H_TARGET.L), H: massL.H * (1 - H_TARGET.H) };
  const cSum = cRaw.N + cRaw.L + cRaw.H;
  const hRaw = { N: massL.N * H_TARGET.N, L: massL.L * H_TARGET.L, H: massL.H * H_TARGET.H };
  const hScale = Hliq / (hRaw.N + hRaw.L + hRaw.H);
  const range = (lo: number, hi: number) => Array.from({ length: NCUT }, (_, i) => i).filter((i) => CUT_EDGES_C[i] >= lo - 1e-9 && CUT_EDGES_C[i + 1] <= hi + 1e-9);
  const mk = (name: string, key: "N" | "L" | "H", lo: number, hi: number, sM: number, nM: number) => {
    const s = new Stream(name, 313.15, 6e5);
    const cuts = range(lo, hi);
    const C = Cliq * (cRaw[key] / cSum), H = hRaw[key] * hScale;
    cuts.forEach((i) => {
      const f = 1 / cuts.length;
      const c = C * f, h = H * f;
      const rf = key === "N" ? 0 : key === "L" ? 0.35 : 0.6; // refractory (DBT-type) share rises with boiling range [A]
      s.m[i] = c + h + sM * f + nM * f; s.h[i] = h; s.s1[i] = sM * f * (1 - rf); s.s2[i] = sM * f * rf; s.n[i] = nM * f;
      s.ar[i] = (c + h) * ARO[key][0]; s.na[i] = (c + h) * ARO[key][1];
      if (key === "H") s.ccr[i] = (c + h) * 0.003;
    });
    return settle(s);
  };
  const naphtha = mk("Coker naphtha", "N", 36, 210, sTo[1], nTo[1]);
  const lcgo = mk("Light coker gas oil", "L", 210, 350, sTo[2], nTo[2]);
  const hcgo = mk("Heavy coker gas oil", "H", 350, 550, sTo[3], nTo[3]);
  // CCR mass carried: feed CCR is consumed (coke formation); the small HCGO CCR is taken from the coke carbon budget
  // only as a property marker (ccr is a property carrier, not an element, so closure is unaffected).
  const gp = gasPlant(out.gas, { C2: 0.02, C3: 0.95, C4: 0.98 });
  const fuelGas = gp.fuelGas; fuelGas.name = "Coker fuel gas (sour)";
  const lpg = gp.lpg; lpg.name = "Coker LPG";
  naphtha.addFlows(gp.liquid);
  // steam (velocity + purge) leaves as sour water [A] 1 wt% of feed
  const steam = Stream.of("coker steam", 573.15, 10e5, { H2O: 0.01 * feed.mass });
  const sour = Stream.of("Coker sour water", 313.15, 3e5, { H2O: 0.01 * feed.mass });
  // ---- energy: furnace = feed (+ recycle) from Tin to COT
  const comb = feed.clone(); comb.addFlows(hcgo, rr * feed.mass / Math.max(1e-9, hcgo.mass));
  const cold = comb.clone(); cold.T = p.si("Tin"); cold.P = 25e5; settle(cold);
  const hot = comb.clone(); hot.T = p.si("COT"); hot.P = 4e5; settle(hot);
  const Qf = streamEnthalpy(hot) - streamEnthalpy(cold);
  // drum sizing: coke volume per cycle
  const cokeVol = (out.coke.mass * 3600 * p.raw("cycle")) / p.raw("rhoCoke");
  const D = p.raw("drumD");
  const fillMax = 24; // m usable coke height per drum [A]
  const nPairs = Math.max(1, Math.ceil(cokeVol / (Math.PI * D * D / 4) / fillMax));
  const cokeHeight = cokeVol / nPairs / (Math.PI * D * D / 4);
  // anode-grade check
  const cokeS = (100 * out.coke.elements().S) / out.coke.mass;
  const cokeMet = (1e6 * Mfeed) / out.coke.mass;
  const reasons: string[] = [];
  if (cokeS > p.raw("anodeS")) reasons.push(`sulphur ${cokeS.toFixed(2)} wt% > ${p.raw("anodeS")} wt%`);
  if (cokeMet > p.raw("anodeMet")) reasons.push(`Ni+V ${cokeMet.toFixed(0)} ppm > ${p.raw("anodeMet")} ppm`);
  const grade = reasons.length === 0 ? "anode" : "fuel";
  if (grade === "fuel") warnings.push({ where: "U-400", severity: "info", message: `Green coke is fuel grade (${reasons.join("; ")}): a sweeter, lower-metals residue is needed for anode-grade coke` });
  const y = (s: Stream) => (100 * s.mass) / feed.mass;
  const kpis = {
    feed: kpi("Feed (vacuum residue)", feed.mass * 3.6, "t/h", 1),
    ccr: kpi("Feed Conradson carbon", ccr, "wt%", 1),
    COT: kpi("Coil outlet temperature", p.raw("COT"), "degC", 0),
    coke: kpi("Coke yield", y(out.coke), "wt%", 1),
    gas: kpi("Fuel gas yield", y(fuelGas), "wt%", 1),
    lpg: kpi("LPG yield", y(lpg), "wt%", 1),
    naph: kpi("Coker naphtha yield", y(naphtha), "wt%", 1),
    lcgo: kpi("LCGO yield", y(lcgo), "wt%", 1),
    hcgo: kpi("HCGO yield", y(hcgo), "wt%", 1),
    cokeS: kpi("Green coke sulphur", cokeS, "wt%", 2, "anode-grade check"),
    cokeMet: kpi("Green coke Ni+V", cokeMet, "ppm", 0, "anode-grade check"),
    furnace: kpi("Furnace absorbed duty", Qf / 1e6, "MW", 1),
    pairs: kpi("Coke drum pairs required", nPairs, "-", 0, `${D} m drums, ${p.raw("cycle")} h cycle, max ${fillMax} m fill`),
    cokeH: kpi("Coke height per cycle", cokeHeight, "m", 1),
    hScale: kpi("Liquid H closure scale", hScale, "-", 3, "near 1 = consistent H targets"),
  };
  const unit = unitResult({
    id: "U-400", name: "Delayed coker",
    inlets: { feed, steam },
    outlets: { fuelGas, lpg, naphtha, lcgo, hcgo, coke: out.coke, sour, water: gp.water },
    kpis,
    utilities: { firedDuty: Qf, firedEfficiency: p.si("heaterEff"), steamMP: 0.01 * feed.mass, power: 12e3 * feed.mass * 3.6, coolingDuty: 0.5 * Qf },
    warnings,
    model: { name: "CCR-based yield correlations + exact element closure", status: "illustrative", basis: "Gary-Handwerk-Kaiser coking correlations (R-GHK-2007) [L, verify]; distributions [A]" },
  });
  return { unit, products: { fuelGas, lpg, naphtha, lcgo, hcgo, coke: out.coke, sourWater: sour }, anode: { S: cokeS, metals: cokeMet, grade, reasons } };
}
