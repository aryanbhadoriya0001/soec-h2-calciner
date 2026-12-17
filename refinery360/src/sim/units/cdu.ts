/**
 * Zone B/C - Crude distillation (CDU) and vacuum distillation (VDU) with desalter, preheat train and furnaces.
 *
 * Calculation order (no recycle needed because the column does not depend on the furnace inlet):
 *   1. CDU furnace outlet state (COT, coil outlet P) -> atmospheric fractionator -> products, pumparounds
 *   2. Stabiliser (LPG / naphtha) and naphtha splitter (light / heavy naphtha)
 *   3. VDU furnace (AR -> vacuum COT) -> vacuum fractionator -> LVGO, HVGO, slop wax, VR; "why vacuum" check
 *   4. Preheat train: crude through the cold train, desalter, hot train, using CDU/VDU rundowns and pumparounds
 *      (the VR passes two exchangers counter-currently: a heat-integration recycle solved by substitution)
 *   5. CDU furnace duty = H(COT) - H(CIT); fuel, efficiency, trim coolers, pumps.
 * All parameters below are [A] typical-design assumptions unless tagged otherwise; they are not data of any plant.
 */
import { Stream } from "../stream/stream";
import { IDX } from "../thermo/db";
import { flashPT, flashPH, streamEnthalpy, splitByFlash } from "../thermo/flash";
import { tsatWater, hSteam } from "../thermo/steam";
import { brent } from "../core/numerics";
import { RHO_W60 } from "../core/constants";
import { SimWarning } from "../core/errors";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { runFractionator, simpleSplitter, FracResult } from "./fractionator";
import { HTable, NetHx, rateTable, HxDuty } from "./hxnet";
import { kpi, settle, at, unitResult, yieldWt } from "./common";
import { flashDrum } from "../unitops/basic";
import type { UnitResult } from "../unitops/types";

export const CDU_PARAMS: ParamSet = {
  COT: P(370, "C", "A", "CDU furnace coil outlet temperature", 330, 390),
  Pcoil: P(3.2, "bar", "A", "CDU coil outlet pressure", 2.5, 5),
  Pflash: P(2.4, "bar", "A", "CDU flash-zone pressure", 1.6, 4),
  Ptop: P(1.9, "bar", "A", "CDU top pressure", 1.3, 3.5),
  Pdrum: P(1.5, "bar", "A", "CDU reflux drum pressure", 1.1, 3),
  Tdrum: P(45, "C", "A", "CDU reflux drum temperature", 25, 70),
  bottomSteam: P(1.1, "wt%", "A", "CDU bottom stripping steam, % of crude", 0, 3),
  sideSteam: P(0.25, "wt%", "A", "Side-stripper steam per stripper, % of crude", 0, 1),
  steamContact: P(50, "%", "A", "Share of bottom steam in equilibrium with flash-zone liquid", 10, 100),
  stripDT: P(15, "K", "A", "Bottoms cool-down by steam stripping", 0, 40),
  minOverflash: P(2, "wt%", "A", "Minimum overflash (wash-zone liquid), % of crude", 0.5, 6),
  epNaphtha: P(160, "C", "A", "Naphtha / kerosene TBP cut point", 120, 200),
  epKero: P(240, "C", "A", "Kerosene / diesel TBP cut point", 200, 290),
  epDiesel: P(350, "C", "A", "Diesel / AGO TBP cut point", 300, 380),
  epAGO: P(375, "C", "A", "AGO / atmospheric residue TBP cut point", 350, 420),
  sigNK: P(6, "K", "A", "Naphtha/kero boundary spread (gap-overlap)", 1, 30),
  sigKD: P(8, "K", "A", "Kero/diesel boundary spread", 1, 30),
  sigDA: P(10, "K", "A", "Diesel/AGO boundary spread", 1, 40),
  sigAR: P(14, "K", "A", "AGO/residue boundary spread", 1, 40),
  paTop: P(20, "%", "A", "Top pumparound share of column heat removal", 0, 45),
  paMid: P(25, "%", "A", "Diesel pumparound share", 0, 45),
  paBot: P(20, "%", "A", "Bottom (AGO) pumparound share", 0, 45),
  topShareRef: P(35, "%", "A", "Reference top-reflux share for the stated boundary spreads", 10, 80),
  splitLN: P(90, "C", "A", "Naphtha splitter cut point (light / heavy naphtha)", 70, 110),
  washWater: P(5, "vol%", "A", "Desalter wash water, % of crude volume", 2, 10),
  desaltEffMax: P(95, "%", "A", "Single-stage desalter salt removal at optimum temperature", 70, 99.5),
  desaltTopt: P(135, "C", "A", "Desalter optimum temperature", 100, 160),
  carryover: P(0.2, "vol%", "A", "Water carry-over in desalted crude", 0.05, 1),
  hydrolysable: P(15, "%", "A", "Share of residual chloride hydrolysed to HCl at furnace temperatures", 0, 40),
  heaterEff: P(88, "%", "A", "CDU furnace efficiency (LHV)", 70, 95),
  Ppreheat: P(18, "bar", "A", "Crude pressure in the preheat train", 8, 30),
  Tstorage: P(55, "C", "A", "Product rundown temperature to storage", 30, 90),
  Tcrude: P(35, "C", "A", "Crude temperature from tankage", 10, 60),
  pumpEff: P(72, "%", "A", "Crude charge pump efficiency", 40, 85),
};

export const VDU_PARAMS: ParamSet = {
  COT: P(410, "C", "A", "Vacuum furnace coil outlet temperature", 370, 430),
  Pflash: P(35, "mmHg", "A", "Vacuum flash-zone pressure (damp tower)", 15, 200),
  Ptop: P(15, "mmHg", "A", "Vacuum tower top pressure", 5, 150),
  Pdrum: P(1.05, "bar", "A", "Hotwell pressure after the ejector condensers", 0.9, 1.5),
  Tdrum: P(40, "C", "A", "Vacuum condenser outlet temperature", 25, 60),
  bottomSteam: P(0.6, "wt%", "A", "Vacuum bottom stripping steam, % of AR", 0, 3),
  coilSteam: P(0.3, "wt%", "A", "Coil (velocity) steam, % of AR", 0, 1.5),
  steamContact: P(60, "%", "A", "Share of steam in equilibrium with flash-zone liquid", 10, 100),
  stripDT: P(12, "K", "A", "Bottoms cool-down by stripping and quench", 0, 40),
  minOverflash: P(1.5, "wt%", "A", "Minimum overflash, % of AR", 0.3, 5),
  epOvhd: P(345, "C", "A", "Vacuum overhead / LVGO cut point", 300, 380),
  epLVGO: P(440, "C", "A", "LVGO / HVGO cut point", 400, 480),
  epHVGO: P(555, "C", "A", "HVGO / slop-wax cut point (VGO end point)", 500, 600),
  epSlop: P(575, "C", "A", "Slop wax / vacuum residue cut point", 520, 620),
  sigOL: P(12, "K", "A", "Overhead/LVGO spread", 1, 40),
  sigLH: P(15, "K", "A", "LVGO/HVGO spread", 1, 40),
  sigHS: P(14, "K", "A", "HVGO/slop wax spread", 1, 40),
  sigSV: P(18, "K", "A", "Slop wax/residue spread", 1, 50),
  paLVGO: P(35, "%", "A", "LVGO pumparound share", 0, 60),
  paHVGO: P(45, "%", "A", "HVGO pumparound share", 0, 70),
  ejectorSteamRatio: P(1.2, "-", "A", "Ejector motive steam per kg of steam + gas load", 0.3, 3),
  heaterEff: P(88, "%", "A", "Vacuum furnace efficiency (LHV)", 70, 95),
  crackOnset: P(370, "C", "L", "Approximate onset of significant thermal cracking of residue (general refining texts)", 340, 420, "R-GH-2007"),
};

/** Preheat exchangers [A]: hot-side source, area and clean U (illustrative design, not any plant). */
export const PREHEAT: NetHx[] = [
  { id: "E-101", name: "Crude / kerosene rundown", hot: "kero", area: 1400, Uclean: 330, Rf: 0 },
  { id: "E-102", name: "Crude / top pumparound", hot: "tpa", area: 2600, Uclean: 360, Rf: 0 },
  { id: "E-103", name: "Crude / diesel rundown", hot: "diesel", area: 1800, Uclean: 330, Rf: 0 },
  { id: "E-104", name: "Crude / vacuum residue (cold)", hot: "vr2", area: 2200, Uclean: 230, Rf: 0 },
  { id: "E-105", name: "Crude / diesel pumparound", hot: "dpa", area: 2400, Uclean: 340, Rf: 0 },
  { id: "E-106", name: "Crude / HVGO pumparound", hot: "hvgopa", area: 2600, Uclean: 330, Rf: 0 },
  { id: "E-107", name: "Crude / bottom pumparound", hot: "bpa", area: 1900, Uclean: 320, Rf: 0 },
  { id: "E-108", name: "Crude / vacuum residue (hot)", hot: "vr1", area: 2300, Uclean: 250, Rf: 0 },
];
export const DESALTER_AFTER = "E-104";
/** Design (clean + allowance) fouling resistance of each exchanger, m2K/W [A]. */
export const RF_DESIGN: Record<string, number> = { "E-101": 2e-4, "E-102": 2e-4, "E-103": 3e-4, "E-104": 5e-4, "E-105": 3e-4, "E-106": 4e-4, "E-107": 5e-4, "E-108": 7e-4 };

export interface CduState { Rf: Record<string, number> }
export const cleanCduState = (): CduState => ({ Rf: Object.fromEntries(PREHEAT.map((h) => [h.id, 0])) });
export const designCduState = (): CduState => ({ Rf: { ...RF_DESIGN } });

export interface CduVduResult {
  cdu: UnitResult; vdu: UnitResult; preheat: UnitResult;
  products: {
    offgas: Stream; lpg: Stream; ln: Stream; hn: Stream; kero: Stream; diesel: Stream; ago: Stream;
    lvgo: Stream; hvgo: Stream; slop: Stream; vr: Stream; sourWater: Stream; brine: Stream; vacGas: Stream;
  };
  frac: { cdu: FracResult; vdu: FracResult };
  hx: HxDuty[];
  CIT: number; desalterT: number;
  /** Stream data for pinch analysis: enthalpy tables h(T) (J/kg) sampled from the rigorous tables used above. */
  pinch: PinchStreamData[];
  whyVacuum: { liftVac: number; Tvac: number; Tatm: number; Patm: number; crackOnset: number };
}

export interface PinchStreamData { name: string; kind: "hot" | "cold"; m: number; Ts: number; Tt: number; T: number[]; h: number[] }

/** Desalter salt removal efficiency vs temperature [A]: parabolic around the optimum, floor at 55 %. */
export function desalterEfficiency(T: number, effMax: number, Topt: number): number {
  const x = (T - Topt) / 60;
  return effMax * Math.max(0.55, 1 - x * x);
}

export function runCduVdu(crude: Stream, ovC?: Overrides, ovV?: Overrides, state: CduState = designCduState()): CduVduResult {
  const c = reader(CDU_PARAMS, ovC), v = reader(VDU_PARAMS, ovV);
  const warnings: SimWarning[] = [];
  const mCrude = crude.mass;
  const crudeHC = crude.massHC;
  const steamMP = { T: 250 + 273.15, P: 10e5 };

  // ---------------------------------------------------------------- desalted crude composition (for the column)
  const lvCrude = crude.liquidVolume60().V;
  const washW = c.si("washWater") * lvCrude * RHO_W60;
  const carry = c.si("carryover") * lvCrude * RHO_W60;
  // desalter temperature is known only after the cold train: iterate the train once with a provisional value
  const desalted = (effSalt: number) => {
    const d = crude.clone("Desalted crude");
    d.salt = crude.salt * (1 - effSalt);
    d.setD("H2O", carry);
    return d;
  };
  let effSalt = desalterEfficiency(c.si("desaltTopt"), c.si("desaltEffMax"), c.si("desaltTopt"));

  // ---------------------------------------------------------------- CDU column
  const feedCol = desalted(effSalt);
  const COT = c.si("COT");
  feedCol.T = COT; feedCol.P = c.si("Pcoil"); settle(feedCol);
  const cduSpec = {
    id: "CDU", name: "CDU", Pflash: c.si("Pflash"), Ptop: c.si("Ptop"), Pdrum: c.si("Pdrum"), Tdrum: c.si("Tdrum"),
    bottomSteam: c.si("bottomSteam") * mCrude, steamT: steamMP.T, steamP: steamMP.P, steamContact: c.si("steamContact"),
    stripDT: c.si("stripDT"), minOverflash: c.si("minOverflash"), topShareRef: c.si("topShareRef"),
    products: [
      { id: "ovhd", name: "overhead naphtha", epC: c.raw("epNaphtha"), sigma: c.raw("sigNK") },
      { id: "kero", name: "kerosene", epC: c.raw("epKero"), sigma: c.raw("sigKD"), paShare: c.si("paTop"), paDT: 70, stripSteam: c.si("sideSteam") * mCrude },
      { id: "diesel", name: "diesel", epC: c.raw("epDiesel"), sigma: c.raw("sigDA"), paShare: c.si("paMid"), paDT: 80, stripSteam: c.si("sideSteam") * mCrude },
      { id: "ago", name: "AGO", epC: c.raw("epAGO"), sigma: c.raw("sigAR"), paShare: c.si("paBot"), paDT: 90, stripSteam: 0.5 * c.si("sideSteam") * mCrude },
      { id: "ar", name: "atmospheric residue" },
    ],
  };
  const fc = runFractionator(cduSpec, feedCol);
  warnings.push(...fc.warnings);
  const [ovhdNaph, kero, diesel, ago, ar] = fc.products;

  // ---------------------------------------------------------------- stabiliser + naphtha splitter
  const stab = simpleSplitter("Stabiliser", ovhdNaph.clone(), 12, 3, 11e5, 0.8);
  const stabTop = flashDrum("Stabiliser drum", stab.top, 313.15, 10.5e5);
  const lpg = stabTop.liq; lpg.name = "CDU LPG";
  const stabGas = stabTop.vap;
  const split = simpleSplitter("Naphtha splitter", stab.bot, c.raw("splitLN"), 4, 2.5e5, 1.5);
  const ln = split.top; ln.name = "Light naphtha"; const hn = split.bot; hn.name = "Heavy naphtha";
  const offgas = new Stream("CDU off-gas", 313.15, 1.5e5); offgas.addFlows(fc.offgas).addFlows(stabGas).addFlows(stabTop.water);
  offgas.setD("H2O", 0);
  const sourW = fc.sourWater.clone("CDU sour water"); sourW.addD("H2O", fc.offgas.dk("H2O") + stabGas.dk("H2O") + stabTop.water.dk("H2O"));
  const cduSour = sourW.clone("CDU sour water");

  // ---------------------------------------------------------------- VDU
  const ARhot = ar.clone("AR to vacuum heater");
  const coilSteam = v.si("coilSteam") * ar.mass;
  ARhot.addD("H2O", coilSteam);
  const vCOT = v.si("COT");
  ARhot.T = vCOT; ARhot.P = v.si("Pflash") + 2e4; settle(ARhot);
  const vduSpec = {
    id: "VDU", name: "VDU", Pflash: v.si("Pflash"), Ptop: v.si("Ptop"), Pdrum: v.si("Pdrum"), Tdrum: v.si("Tdrum"),
    bottomSteam: v.si("bottomSteam") * ar.mass, steamT: steamMP.T, steamP: 4.5e5, steamContact: v.si("steamContact"),
    stripDT: v.si("stripDT"), minOverflash: v.si("minOverflash"), topShareRef: 0.2, vacuum: true,
    products: [
      { id: "ovhd", name: "vacuum overhead oil", epC: v.raw("epOvhd"), sigma: v.raw("sigOL") },
      { id: "lvgo", name: "LVGO", epC: v.raw("epLVGO"), sigma: v.raw("sigLH"), paShare: v.si("paLVGO"), paDT: 70 },
      { id: "hvgo", name: "HVGO", epC: v.raw("epHVGO"), sigma: v.raw("sigHS"), paShare: v.si("paHVGO"), paDT: 90 },
      { id: "slop", name: "slop wax", epC: v.raw("epSlop"), sigma: v.raw("sigSV") },
      { id: "vr", name: "vacuum residue" },
    ],
  };
  const fv = runFractionator(vduSpec, ARhot);
  warnings.push(...fv.warnings);
  const [vOvhd, lvgo0, hvgo, slop, vr] = fv.products;
  const lvgo = new Stream("LVGO", lvgo0.T, lvgo0.P); lvgo.addFlows(lvgo0).addFlows(vOvhd); settle(lvgo); // overhead oil joins LVGO
  const vacGas = fv.offgas.clone("Vacuum off-gas");
  // ---- "why vacuum": temperature needed at atmospheric flash-zone pressure for the same lift
  const liftVac = fv.lift;
  const atmT = (() => {
    const g = (T: number) => {
      const s = ar.clone(); s.addD("H2O", coilSteam + vduSpec.bottomSteam * vduSpec.steamContact);
      const r = flashPT(s, T, c.si("Pflash"));
      return splitByFlash(s, r).vap.massHC / ar.massHC - liftVac;
    };
    try { return brent(g, 500, 1100, 1e-3); } catch { return NaN; }
  })();

  // ---------------------------------------------------------------- preheat train
  const Ppre = c.si("Ppreheat");
  const Tcrude = c.si("Tcrude");
  const hotP = 12e5;
  const mk = (s: Stream, id: string) => { const x = s.clone(id); x.P = hotP; return x; };
  const hotStreams: Record<string, { s: Stream; Tmin?: number }> = {
    kero: { s: mk(kero, "kero rundown") },
    diesel: { s: mk(diesel, "diesel rundown") },
    tpa: fc.paStreams[1] ? { s: mk(fc.paStreams[1]!, "TPA"), Tmin: fc.Tdraw[1] - 70 } : { s: new Stream("TPA") },
    dpa: fc.paStreams[2] ? { s: mk(fc.paStreams[2]!, "DPA"), Tmin: fc.Tdraw[2] - 80 } : { s: new Stream("DPA") },
    bpa: fc.paStreams[3] ? { s: mk(fc.paStreams[3]!, "BPA"), Tmin: fc.Tdraw[3] - 90 } : { s: new Stream("BPA") },
    hvgopa: fv.paStreams[2] ? { s: mk(fv.paStreams[2]!, "HVGO PA"), Tmin: fv.Tdraw[2] - 90 } : { s: new Stream("HVGO PA") },
    vr1: { s: mk(vr, "VR") },
  };
  const tables: Record<string, HTable> = {};
  for (const [k, h] of Object.entries(hotStreams)) if (h.s.mass > 0) tables[k] = new HTable(h.s, hotP, 300, Math.max(h.s.T + 20, 400), 10);
  tables.vr2 = tables.vr1;
  const crudeWet = crude; // wash water is injected just upstream of the desalter
  const tabCold = new HTable(crudeWet, Ppre, 280, 470, 10);
  const tabHotCrude = new HTable(desalted(effSalt), Ppre, 360, 600, 10);
  let TvrMid = vr.T - 60; // tear: VR temperature between E-108 and E-104
  let duties: HxDuty[] = [];
  let desalterT = Tcrude;
  for (let pass = 0; pass < 8; pass++) {
    duties = [];
    let Tc = Tcrude, cold = { m: crudeWet.mass, tab: tabCold };
    let afterDesalter = false;
    const hotT: Record<string, number> = Object.fromEntries(Object.entries(hotStreams).map(([k, h]) => [k, h.s.T]));
    hotT.vr2 = TvrMid;
    for (const hx of PREHEAT) {
      const key = hx.hot;
      const hs = hotStreams[key === "vr2" ? "vr1" : key];
      if (!hs || hs.s.mass <= 0 || !tables[key]) continue;
      const r = rateTable({ ...hx, Rf: state.Rf[hx.id] ?? 0 }, { m: hs.s.mass, T: hotT[key], tab: tables[key], Tmin: hs.Tmin }, { m: cold.m, T: Tc, tab: cold.tab });
      duties.push(r);
      Tc = r.TcOut; hotT[key] = r.ThOut;
      if (key === "vr1") hotT.vr2 = r.ThOut;
      if (hx.id === DESALTER_AFTER && !afterDesalter) {
        desalterT = Tc; afterDesalter = true;
        effSalt = desalterEfficiency(desalterT, c.si("desaltEffMax"), c.si("desaltTopt"));
        cold = { m: desalted(effSalt).mass, tab: tabHotCrude };
        // same enthalpy per kg basis is not shared between tables: restart cold side from its temperature
      }
    }
    const newMid = duties.find((d) => d.hot === "vr1")?.ThOut ?? TvrMid;
    if (Math.abs(newMid - TvrMid) < 0.05) { TvrMid = newMid; break; }
    TvrMid = newMid;
  }
  // the desalter efficiency is only known after the cold train: put the final residual salt on AR and VR
  // (salt has no effect on the column thermodynamics, so the column result itself is unchanged)
  ar.salt = crude.salt * (1 - effSalt); vr.salt = ar.salt;
  const CITtab = duties.length ? duties[duties.length - 1].TcOut : Tcrude;
  // rigorous CIT by PH flash of the desalted crude at the table enthalpy
  const desaltedCrude = desalted(effSalt);
  const crudeCIT = desaltedCrude.clone("Crude at furnace inlet");
  flashPH(crudeCIT, Ppre * 0.75, tabHotCrude.hAt(CITtab) * desaltedCrude.mass, "PR", CITtab);
  const CIT = crudeCIT.T;
  const cduFurnace = streamEnthalpy(feedCol) - streamEnthalpy(crudeCIT);
  const vduFurnaceIn = ar.clone(); vduFurnaceIn.addD("H2O", coilSteam);
  // coil steam enters as MP steam: furnace duty = H(out) - H(AR in) - H(steam in)
  const coilSteamIn = Stream.of("coil steam", steamMP.T, steamMP.P, { H2O: coilSteam }); settle(coilSteamIn);
  const vduFurnace = streamEnthalpy(ARhot) - streamEnthalpy(ar) - streamEnthalpy(coilSteamIn);

  // ---------------------------------------------------------------- trim coolers and final rundowns
  const Tsto = c.si("Tstorage");
  const hxOut = (key: string) => duties.filter((d) => d.hot === key).map((d) => d.ThOut).reduce((a, b) => Math.min(a, b), hotStreams[key]?.s.T ?? 0);
  let coolDuty = 0;
  const rundown = (s: Stream, key: string | null, name: string, Tend = Tsto) => {
    const Tafter = key ? hxOut(key) : s.T;
    const out = at(s, Tend, Math.max(3e5, s.P), name);
    const hFrom = at(s, Tafter, Math.max(3e5, s.P));
    coolDuty += Math.max(0, streamEnthalpy(hFrom) - streamEnthalpy(out));
    return out;
  };
  // pumparound trim coolers: PA duty not recovered by crude
  let paTrim = 0;
  for (const k of ["tpa", "dpa", "bpa", "hvgopa"]) {
    const hs = hotStreams[k];
    if (!hs || hs.s.mass <= 0) continue;
    const rec = duties.filter((d) => d.hot === k).reduce((a, d) => a + d.Q, 0);
    const paTot = hs.s.mass * (tables[k].hAt(hs.s.T) - tables[k].hAt(hs.Tmin ?? hs.s.T));
    paTrim += Math.max(0, paTot - rec);
  }
  const prod = {
    offgas, lpg: at(lpg, 313.15, 12e5, "CDU LPG"), ln: at(ln, Tsto, 4e5, "Light naphtha"), hn: at(hn, Tsto, 4e5, "Heavy naphtha"),
    kero: rundown(kero, "kero", "Kerosene"), diesel: rundown(diesel, "diesel", "SR diesel"),
    ago: at(ago, ago.T, 8e5, "AGO"), lvgo: at(lvgo, Math.min(lvgo.T, 453), 8e5, "LVGO"), hvgo: at(hvgo, hvgo.T, 8e5, "HVGO"),
    slop: at(slop, slop.T, 8e5, "Slop wax"), vr: at(vr, hxOut("vr1"), 8e5, "Vacuum residue (to coker)"),
    sourWater: sourW.clone("Sour water (CDU + VDU)"), brine: new Stream("Desalter brine", desalterT, 5e5), vacGas,
  };
  prod.brine.setD("H2O", washW + crude.dk("H2O") - carry);
  prod.brine.salt = crude.salt * effSalt;
  // vacuum sour water joins the CDU sour water stream
  prod.sourWater.addFlows(fv.sourWater);
  // stabiliser and splitter condensers + LVGO cooling
  coolDuty += stab.Qc + split.Qc + fc.Qcond + fv.Qcond + paTrim;

  // ---------------------------------------------------------------- utilities, KPIs
  const effC = c.si("heaterEff"), effV = v.si("heaterEff");
  const pumpPowerW = (mCrude / 850) * (Ppre - crude.P) / c.si("pumpEff");
  const ejectorSteam = v.raw("ejectorSteamRatio") * (fv.steamTotal + coilSteam + vacGas.mass);
  const steamCdu = fc.steamTotal, steamVdu = fv.steamTotal + coilSteam;
  const residualSaltPTB = (desaltedCrude.salt / desaltedCrude.liquidVolume60().V) / 2.853e-3;
  const hclKg = desaltedCrude.salt * 0.6066 * c.si("hydrolysable") * (36.46 / 35.45); // Cl mass share of NaCl-equivalent salt
  const hclPpmWater = (hclKg / Math.max(1e-9, fc.sourWater.mass)) * 1e6;
  const recovered = duties.reduce((a, d) => a + d.Q, 0);
  const yieldsBasis = mCrude - crude.dk("H2O") - crude.salt;
  const cduKpis = {
    crude: kpi("Crude charge", mCrude * 3.6, "t/h", 0),
    COT: kpi("Coil outlet temperature", COT - 273.15, "degC", 1),
    CIT: kpi("Furnace inlet temperature (CIT)", CIT - 273.15, "degC", 1),
    furnace: kpi("CDU furnace absorbed duty", cduFurnace / 1e6, "MW", 1),
    fuel: kpi("CDU furnace fired duty (LHV)", cduFurnace / effC / 1e6, "MW", 1),
    Tfz: kpi("Flash-zone temperature", fc.Tfz - 273.15, "degC", 1),
    Ttop: kpi("Top temperature", fc.Ttop - 273.15, "degC", 1),
    dew: kpi("Margin above water dew point", fc.waterDewMargin, "K", 1, "keep above ~15 K to limit HCl dew-point corrosion"),
    lift: kpi("Flash-zone vaporisation", 100 * fc.lift, "wt% of crude", 1),
    overflash: kpi("Overflash", 100 * fc.overflash, "wt% of crude", 2),
    qcond: kpi("Overhead condenser duty", fc.Qcond / 1e6, "MW", 1),
    qpa: kpi("Pumparound duty (total)", fc.paDuty.reduce((a, b) => a + b, 0) / 1e6, "MW", 1),
    salt: kpi("Desalted crude salt", residualSaltPTB, "PTB", 2),
    desT: kpi("Desalter temperature", desalterT - 273.15, "degC", 1),
    desEff: kpi("Desalter salt removal", 100 * effSalt, "%", 1),
    hcl: kpi("HCl in overhead water (indicator)", hclPpmWater, "ppm wt", 0, "illustrative: hydrolysis share is an assumption"),
    yLPG: kpi("LPG yield", yieldWt(prod.lpg, yieldsBasis), "wt%", 2),
    yLN: kpi("Light naphtha yield", yieldWt(prod.ln, yieldsBasis), "wt%", 2),
    yHN: kpi("Heavy naphtha yield", yieldWt(prod.hn, yieldsBasis), "wt%", 2),
    yKero: kpi("Kerosene yield", yieldWt(prod.kero, yieldsBasis), "wt%", 2),
    yDiesel: kpi("Diesel yield", yieldWt(prod.diesel, yieldsBasis), "wt%", 2),
    yAGO: kpi("AGO yield", yieldWt(prod.ago, yieldsBasis), "wt%", 2),
    yAR: kpi("Atmospheric residue yield", yieldWt(ar, yieldsBasis), "wt%", 2),
    sec: kpi("CDU+VDU fired energy per tonne crude", ((cduFurnace / effC + vduFurnace / effV) / mCrude) / 1e3, "MJ/t", 0),
  };
  const cdu = unitResult({
    id: "CDU", name: "Crude distillation unit",
    inlets: { crude, washWater: Stream.of("wash water", 300, 6e5, { H2O: washW }), steam: Stream.of("CDU steam", steamMP.T, steamMP.P, { H2O: steamCdu }) },
    outlets: { offgas: prod.offgas, lpg: prod.lpg, ln: prod.ln, hn: prod.hn, kero: prod.kero, diesel: prod.diesel, ago: prod.ago, ar, brine: prod.brine, sourWater: cduSour },
    kpis: cduKpis,
    utilities: { firedDuty: cduFurnace, firedEfficiency: effC, steamMP: steamCdu, power: pumpPowerW, coolingDuty: stab.Qc + split.Qc + fc.Qcond },
    warnings,
    model: { name: "Flash-zone lift + TBP allocation fractionator, rigorous PR flashes", status: "trend-validated", basis: "Packie/Watkins crude tower method; cut sharpness [A]" },
    profiles: { column: fc.profile, cutPoints: fc.epUsed, sigma: fc.sigmaUsed, stabiliser: { Qc: stab.Qc, Qr: stab.Qr }, splitter: { Qc: split.Qc, Qr: split.Qr } },
  });
  // fix the CDU balance bookkeeping: sour water returned includes stabiliser drum water only once
  const vduKpis = {
    COT: kpi("Vacuum coil outlet temperature", vCOT - 273.15, "degC", 1),
    Pfz: kpi("Flash-zone pressure", v.raw("Pflash"), "mmHg", 0),
    Tfz: kpi("Flash-zone temperature", fv.Tfz - 273.15, "degC", 1),
    lift: kpi("Flash-zone vaporisation", 100 * fv.lift, "wt% of AR", 1),
    furnace: kpi("Vacuum furnace absorbed duty", vduFurnace / 1e6, "MW", 1),
    yLVGO: kpi("LVGO yield", yieldWt(prod.lvgo, ar.mass), "wt% of AR", 1),
    yHVGO: kpi("HVGO yield", yieldWt(prod.hvgo, ar.mass), "wt% of AR", 1),
    ySlop: kpi("Slop wax yield", yieldWt(prod.slop, ar.mass), "wt% of AR", 1),
    yVR: kpi("Vacuum residue yield", yieldWt(prod.vr, ar.mass), "wt% of AR", 1),
    vgoEP: kpi("Achieved VGO end point", fv.epUsed[2], "degC TBP", 0),
    atmT: kpi("Temperature needed at atmospheric flash-zone pressure for the same lift", atmT - 273.15, "degC", 0, "far above the cracking onset: this is why the residue is distilled under vacuum"),
    ejector: kpi("Ejector motive steam", ejectorSteam * 3.6, "t/h", 1),
    ccrVR: kpi("VR Conradson carbon", prod.vr.ccrWt, "wt%", 1),
    metVR: kpi("VR Ni + V", prod.vr.metalsPpm, "ppm wt", 0),
  };
  const vdu = unitResult({
    id: "VDU", name: "Vacuum distillation unit",
    inlets: { ar, coilSteam: coilSteamIn, steam: Stream.of("VDU steam", steamMP.T, 4.5e5, { H2O: fv.steamTotal }) },
    outlets: { vacGas: fv.offgas, lvgo: prod.lvgo, hvgo: prod.hvgo, slop: prod.slop, vr: prod.vr, sourWater: fv.sourWater },
    kpis: vduKpis,
    utilities: { firedDuty: vduFurnace, firedEfficiency: effV, steamMP: steamVdu + ejectorSteam, coolingDuty: fv.Qcond + ejectorSteam * 2.2e6 },
    warnings: fv.warnings,
    model: { name: "Vacuum fractionator (same method) with ejector load estimate", status: "trend-validated", basis: "Packie/Watkins; ejector steam ratio [A]" },
    profiles: { column: fv.profile, cutPoints: fv.epUsed },
  });
  const preheat = unitResult({
    id: "PREHEAT", name: "Crude preheat train", inlets: {}, outlets: {},
    kpis: {
      recovered: kpi("Heat recovered by crude", recovered / 1e6, "MW", 1),
      CIT: kpi("Furnace inlet temperature (CIT)", CIT - 273.15, "degC", 1),
      trim: kpi("Pumparound heat rejected in trim coolers", paTrim / 1e6, "MW", 1),
      desT: kpi("Desalter temperature", desalterT - 273.15, "degC", 1),
    },
    model: { name: "epsilon-NTU network on rigorous enthalpy tables", status: "code-verified", basis: "Kays-London 1-2 shell; areas and U [A]" },
    profiles: { exchangers: duties },
  });
  // ---------------------------------------------------------------- pinch stream data (hot: rundowns, pumparounds, VR; cold: crude to COT)
  const sample = (f: (T: number) => number, Ta: number, Tb: number) => { const lo = Math.min(Ta, Tb), hi = Math.max(Ta, Tb); const T: number[] = []; for (let x = lo; x < hi; x += 5) T.push(x); T.push(hi); return { T, h: T.map(f) }; };
  const pinch: PinchStreamData[] = [];
  const vrOut = Math.min(...duties.filter((d) => d.hot === "vr1" || d.hot === "vr2").map((d) => d.ThOut), vr.T);
  const tgt: Record<string, number> = { kero: Tsto, diesel: Tsto, vr1: Math.min(473.15, vrOut) };
  for (const [k, hs] of Object.entries(hotStreams)) {
    if (hs.s.mass <= 0 || !tables[k]) continue;
    const Tt = hs.Tmin ?? tgt[k] ?? Tsto;
    if (hs.s.T - Tt < 5) continue;
    pinch.push({ name: hs.s.name, kind: "hot", m: hs.s.mass, Ts: hs.s.T, Tt, ...sample((T) => tables[k].hAt(T), Tt, hs.s.T) });
  }
  {
    const COTk = c.si("COT"), T1 = 470, off = tabCold.hAt(T1) - tabHotCrude.hAt(T1);
    const hCold = (T: number) => (T <= T1 ? tabCold.hAt(T) : T <= CIT ? tabHotCrude.hAt(T) + off : tabHotCrude.hAt(CIT) + off + (cduFurnace / crudeWet.mass) * (T - CIT) / (COTk - CIT));
    pinch.push({ name: "Crude (tank to COT)", kind: "cold", m: crudeWet.mass, Ts: Tcrude, Tt: COTk, ...sample(hCold, Tcrude, COTk) });
  }
  return { cdu, vdu, preheat, products: prod, frac: { cdu: fc, vdu: fv }, hx: duties, CIT, desalterT, pinch, whyVacuum: { liftVac, Tvac: fv.Tfz, Tatm: atmT, Patm: c.si("Pflash"), crackOnset: v.si("crackOnset") } };
}
