/**
 * Zone D - Fluid catalytic cracking (flagship unit): riser kinetics + reactor/regenerator heat balance.
 *
 * Riser: six-lump kinetic scheme (VGO -> LCO, gasoline, LPG, dry gas, coke; LCO -> gasoline, LPG, dry gas, coke;
 * gasoline -> LPG, dry gas, coke), structure after Ancheyta-Juarez et al. (R-ANCHEYTA-1997).
 *   dy_VGO/dt = - k_VGO(T) phi(t) CTO y_VGO^2                    (second order in gas oil)
 *   dy_j/dt   = sum_i nu_ij k_i(T) phi(t) CTO y_i^n_i - k_j(T) phi(t) CTO y_j
 *   phi(t)    = exp(-alpha t)                                   (catalyst decay by coke, time-on-stream form)
 *   k_i(T)    = k_i,ref exp(-E_i/R (1/T - 1/803 K)) x crackability(feed aromatics, basic N) x activity (MAT)
 * All rate constants, selectivities and activation energies are ASSUMPTIONS calibrated to typical public yield
 * ranges (conversion ~ 70-78 wt% at CTO 6-7 and ROT ~ 530 C on hydrotreated VGO); not data of any unit or catalyst.
 *
 * Heat balance (the essence of an FCC):  coke burnt in the regenerator heats the catalyst, the catalyst heats and
 * vaporises the feed and supplies the endothermic heat of cracking. For a riser-outlet temperature set point the
 * unit "chooses" its catalyst circulation (CTO) and regenerator temperature:
 *   riser:       CTO m_f cp_cat (T_reg - ROT) = H_products(ROT) + H_coke(ROT) - H_feed(T_feed) - H_steam   (formation basis,
 *                so the heat of cracking is not an input: it follows from the product formation enthalpies)
 *   regenerator: H_coke(ROT) + H_air(T_air) = H_flue(T_reg) + CTO m_f cp_cat (T_reg - ROT) + Q_loss + Q_cooler
 * Both are solved simultaneously (Brent on CTO with Brent on T_reg nested). Coke = catalytic (kinetic) + additive
 * (feed Conradson carbon) + strippable coke. Element balance: C, H, S, N close exactly; the hydrogen left for the
 * liquid products after gases, coke, H2S and NH3 is distributed with fixed relative H contents and the common
 * scale factor is reported (should stay near 1).
 */
import { Stream } from "../stream/stream";
import { IDX, COMPONENTS, hIG } from "../thermo/db";
import { CUT_EDGES_C, CUT_TB_K, NCUT, familyH } from "../thermo/cuts";
import { streamEnthalpy, flashPT } from "../thermo/flash";
import { R, MW_ELEM } from "../core/constants";
import { brent, rk4Step } from "../core/numerics";
import { SimError, SimWarning } from "../core/errors";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { addByElement, putMolecule } from "./chem";
import { multiStage } from "../unitops/rotating";
import { hSteam } from "../thermo/steam";
import { kpi, settle, unitResult } from "./common";
import type { UnitResult } from "../unitops/types";

export const FCC_PARAMS: ParamSet = {
  ROT: P(530, "C", "A", "Riser outlet temperature (set point)", 490, 560),
  Tfeed: P(230, "C", "A", "Feed preheat temperature", 120, 380),
  Preactor: P(2.4, "bar", "A", "Reactor (riser top) pressure", 1.5, 4),
  Pregen: P(2.7, "bar", "A", "Regenerator pressure", 1.8, 4.5),
  tRiser: P(2.6, "s", "A", "Riser vapour residence time", 1, 6),
  steam: P(2.5, "wt%", "A", "Dispersion + stripping steam, % of feed", 0.5, 8),
  activity: P(100, "%", "A", "Equilibrium catalyst activity relative to design (MAT-based)", 40, 130),
  decay: P(0.25, "1/s", "A", "Catalyst decay constant alpha (coke deactivation)", 0.02, 1),
  cpCat: P(1.15, "kJ/kg/K", "L", "Catalyst heat capacity (silica-alumina)", 0.9, 1.3),
  coFrac: P(0, "%", "A", "CO share of carbon burnt (0 = full combustion with promoter)", 0, 60),
  excessO2: P(2.0, "mol%", "A", "Flue-gas excess O2 (wet basis)", 0.3, 5),
  Tair: P(190, "C", "A", "Air blower discharge temperature", 40, 250),
  heatLoss: P(3, "%", "A", "Regenerator heat loss, % of coke combustion heat", 0, 10),
  catCooler: P(0, "MW", "A", "Catalyst cooler duty (resid FCC)", 0, 150),
  hCoke: P(6.5, "wt%", "A", "Hydrogen in coke", 4, 10),
  ccrToCoke: P(85, "%", "A", "Share of feed Conradson carbon appearing as additive coke", 40, 100),
  kVGO: P(0.62, "1/s", "A", "Gas-oil cracking rate constant at 530 C, per unit CTO"),
  kLCO: P(0.030, "1/s", "A", "LCO cracking rate constant"),
  kG: P(0.0090, "1/s", "A", "Gasoline over-cracking rate constant"),
  E_VGO: P(60, "kJ/mol", "A", "Gas-oil cracking activation energy"),
  E_LCO: P(55, "kJ/mol", "A", "LCO cracking activation energy"),
  E_G: P(85, "kJ/mol", "A", "Gasoline over-cracking activation energy (overcracking rises steeply with ROT)"),
  Tflue: P(250, "C", "A", "Flue gas cooler outlet temperature (steam generation)", 150, 400),
  regenMaxT: P(735, "C", "A", "Regenerator temperature limit (metallurgy / catalyst)", 680, 780),
};

/** VGO cracking selectivities to (LCO, G, LPG, DG, coke), and LCO (G, LPG, DG, coke), gasoline (LPG, DG, coke). [A] */
const SEL_VGO = [0.25, 0.55, 0.14, 0.03, 0.036];
const SEL_LCO = [0.59, 0.26, 0.08, 0.07];
const SEL_G = [0.845, 0.12, 0.035];
const E_DG_EXTRA = 30e3; // dry gas (thermal) has a higher activation energy [A]

/** Product lump splits by mass [A]. */
const DG_SPLIT: Record<string, number> = { H2: 0.025, CH4: 0.36, C2H6: 0.29, C2H4: 0.325 };
const LPG_SPLIT: Record<string, number> = { C3H6: 0.30, C3H8: 0.10, iC4: 0.24, nC4: 0.06, "1C4=": 0.10, "iC4=": 0.09, "2C4=": 0.11 };
/** Sulphur distribution by sulphur type [A]: to H2S, gasoline, LCO, slurry, coke. */
const S_DIST = { s1: [0.6, 0.12, 0.18, 0.05, 0.05], s2: [0.15, 0.03, 0.37, 0.3, 0.15] };
const N_DIST = [0.15, 0.03, 0.2, 0.17, 0.45]; // NH3, gasoline, LCO, slurry, coke
/** Relative H content targets of liquid products before closure scaling [A]. */
const H_TARGET = { G: 0.128, LCO: 0.092, SL: 0.075 };
/** Aromatic / naphthenic shares of liquid products [A]. */
const ARO = { G: [0.30, 0.10], LCO: [0.70, 0.10], SL: [0.85, 0.05] };

const G_END = 221, LCO_END = 343;

export interface FccResult {
  unit: UnitResult;
  products: { dryGas: Stream; lpg: Stream; gasoline: Stream; lco: Stream; slurry: Stream; flue: Stream; sourWater: Stream };
  CTO: number; Treg: number; conversion: number; yields: Record<string, number>;
  sensitivity?: unknown;
}

interface Lumps { VGO: number; LCO: number; G: number; LPG: number; DG: number; CK: number }

/** Integrate the riser at temperature T (K) for CTO and time t (s); returns lump mass fractions. */
export function riser(y0: Lumps, T: number, CTO: number, tRes: number, k: { VGO: number; LCO: number; G: number; E: [number, number, number]; alpha: number; factor: number }): Lumps {
  const arr = (T0: number, E: number) => Math.exp((-E / R) * (1 / T - 1 / T0));
  const kV = k.VGO * k.factor * arr(803.15, k.E[0]);
  const kL = k.LCO * k.factor * arr(803.15, k.E[1]);
  const kG = k.G * k.factor * arr(803.15, k.E[2]);
  const dgBoost = arr(803.15, E_DG_EXTRA);
  // selectivity of dry gas rises with temperature (thermal cracking); renormalise the rest
  const sv = SEL_VGO.slice(); sv[3] *= dgBoost; const sVsum = sv.reduce((a, b) => a + b, 0); for (let i = 0; i < 5; i++) sv[i] /= sVsum;
  const sl = SEL_LCO.slice(); sl[2] *= dgBoost; const sLsum = sl.reduce((a, b) => a + b, 0); for (let i = 0; i < 4; i++) sl[i] /= sLsum;
  const sg = SEL_G.slice(); sg[1] *= dgBoost; const sGsum = sg.reduce((a, b) => a + b, 0); for (let i = 0; i < 3; i++) sg[i] /= sGsum;
  const f = (t: number, y: Float64Array) => {
    const phi = Math.exp(-k.alpha * t) * CTO;
    const rV = kV * phi * y[0] * y[0], rL = kL * phi * y[1], rG = kG * phi * y[2];
    return Float64Array.from([
      -rV,
      sv[0] * rV - rL,
      sv[1] * rV + sl[0] * rL - rG,
      sv[2] * rV + sl[1] * rL + sg[0] * rG,
      sv[3] * rV + sl[2] * rL + sg[1] * rG,
      sv[4] * rV + sl[3] * rL + sg[2] * rG,
    ]);
  };
  let y: Float64Array = Float64Array.from([y0.VGO, y0.LCO, y0.G, y0.LPG, y0.DG, y0.CK]);
  const n = 120, h = tRes / n;
  for (let i = 0; i < n; i++) y = rk4Step(f, i * h, y, h);
  return { VGO: y[0], LCO: y[1], G: y[2], LPG: y[3], DG: y[4], CK: y[5] };
}

const cutsBetween = (lo: number, hi: number) => { const r: number[] = []; for (let i = 0; i < NCUT; i++) { const mid = CUT_TB_K[i] - 273.15; if (mid >= lo && mid < hi) r.push(i); } return r; };

export function runFcc(feedIn: Stream, ov?: Overrides): FccResult {
  const p = reader(FCC_PARAMS, ov);
  const warnings: SimWarning[] = [];
  const W = (m: string, s: SimWarning["severity"] = "warning") => warnings.push({ where: "FCC", severity: s, message: m });
  const feed = feedIn.clone("FCC feed");
  feed.setD("H2O", 0);
  const mf = feed.mass;
  if (mf <= 0) throw new SimError("FCC", "no feed");
  if (feed.massDiscrete > 0.02 * mf) W("FCC feed contains light ends: they pass through as dry gas/LPG", "info");
  const ROT = p.si("ROT"), Tfeed = p.si("Tfeed"), Pr = p.si("Preactor");
  const el = feed.elements();
  // ---- feed characterisation: initial lumps and crackability
  let yV = 0, yL = 0, yG = 0;
  for (let i = 0; i < NCUT; i++) { const t = CUT_TB_K[i] - 273.15; const hc = feed.hc(i); if (t >= LCO_END) yV += hc; else if (t >= G_END) yL += hc; else yG += hc; }
  let discHC = 0; for (let j = 0; j < feed.d.length; j++) if (COMPONENTS[j].atoms.C && feed.d[j] > 0) discHC += feed.d[j];
  // non-hydrocarbon light species in the feed (dissolved H2, H2S, NH3) pass to the dry gas unchanged
  const passThrough: Record<string, number> = {};
  for (let j = 0; j < feed.d.length; j++) if (!COMPONENTS[j].atoms.C && feed.d[j] > 0) passThrough[COMPONENTS[j].id] = feed.d[j];
  const hcTot = yV + yL + yG + discHC;
  const aro = feed.aromaticsWt / 100;
  const basicN = feed.nitrogenPpm / 3;
  const crack = Math.max(0.2, (1 - 0.7 * aro) / (1 - 0.7 * 0.4)) / (1 + 0.0006 * basicN) * p.si("activity");
  const metalsFactor = 1 + 0.002 * Math.min(feed.metalsPpm, 50); // Ni/V dehydrogenation raises H2, dry gas and coke [A]
  const kin = { VGO: p.raw("kVGO"), LCO: p.raw("kLCO"), G: p.raw("kG"), E: [p.si("E_VGO"), p.si("E_LCO"), p.si("E_G")] as [number, number, number], alpha: p.raw("decay"), factor: crack };
  const y0: Lumps = { VGO: yV / hcTot, LCO: yL / hcTot, G: yG / hcTot, LPG: discHC / hcTot, DG: 0, CK: 0 };
  const tRes = p.raw("tRiser");
  const ccrCoke = (feed.ccr.reduce((a, b) => a + b, 0) * p.si("ccrToCoke")) / hcTot;
  const steamMass = p.si("steam") * mf;
  const cpCat = p.si("cpCat");
  const hk = p.si("hCoke");

  // ---- build product streams for a given CTO (lump yields -> element-exact streams)
  const build = (CTO: number) => {
    const Tk = ROT + 10; // kinetic temperature: riser average above ROT [A]
    const y = riser(y0, Tk, CTO, tRes, kin);
    const strippable = 0.0007 * CTO; // entrained hydrocarbon burnt as coke, fraction of feed [A]
    const cokeFrac = y.CK * metalsFactor + ccrCoke + strippable;
    const dgFrac = y.DG * metalsFactor;
    // renormalise liquid lumps so all lumps sum to 1
    const liqSum = y.VGO + y.LCO + y.G;
    const liqScale = (1 - cokeFrac - dgFrac - y.LPG) / liqSum;
    const m = { SL: y.VGO * liqScale * hcTot, LCO: y.LCO * liqScale * hcTot, G: y.G * liqScale * hcTot, LPG: y.LPG * hcTot, DG: dgFrac * hcTot, CK: cokeFrac * hcTot };
    // gases (molecules), H2S, NH3
    const gas = new Stream("FCC gases", ROT, Pr);
    let cGas = 0, hGas = 0;
    const addMol = (id: string, mass: number) => {
      if (mass <= 0) return;
      const c = COMPONENTS[IDX[id]];
      const C = (mass * (c.atoms.C ?? 0) * MW_ELEM.C) / c.MW;
      if (C > 0) { hGas += putMolecule(gas, id, C); cGas += C; } else { gas.addD(id, mass); hGas += mass; }
    };
    for (const [id, f] of Object.entries(DG_SPLIT)) addMol(id, m.DG * f * (id === "H2" ? metalsFactor : 1));
    for (const [id, f] of Object.entries(LPG_SPLIT)) addMol(id, m.LPG * f);
    for (const [id, v] of Object.entries(passThrough)) { gas.addD(id, v); hGas += (v * (COMPONENTS[IDX[id]].atoms.H ?? 0) * MW_ELEM.H) / COMPONENTS[IDX[id]].MW; }
    // sulphur and nitrogen
    const s1 = feed.s1.reduce((a, b) => a + b, 0), s2 = feed.s2.reduce((a, b) => a + b, 0), nN = feed.n.reduce((a, b) => a + b, 0);
    const sTo = [0, 1, 2, 3, 4].map((k) => s1 * S_DIST.s1[k] + s2 * S_DIST.s2[k]);
    const nTo = N_DIST.map((f) => nN * f);
    const h2s = addByElement(gas, "H2S", "S", sTo[0] + 0); // discrete S compounds in feed are none (feed is water-free liquid)
    const nh3 = addByElement(gas, "NH3", "N", nTo[0]);
    // coke composition
    const cokeC = m.CK * (1 - hk), cokeH = m.CK * hk;
    // hydrogen available for the liquids
    const Hfeed = el.H, Cfeed = el.C;
    const Hliq = Hfeed - hGas - (h2s.el.H ?? 0) - (nh3.el.H ?? 0) - cokeH;
    const Cliq = Cfeed - cGas - cokeC;
    const wl = { G: m.G, LCO: m.LCO, SL: m.SL };
    const wsum = wl.G + wl.LCO + wl.SL;
    // carbon split by lump mass share, hydrogen by relative targets scaled to close H exactly
    const cShare = { G: wl.G / wsum, LCO: wl.LCO / wsum, SL: wl.SL / wsum };
    const hRaw = { G: cShare.G * Cliq * H_TARGET.G / (1 - H_TARGET.G), LCO: cShare.LCO * Cliq * H_TARGET.LCO / (1 - H_TARGET.LCO), SL: cShare.SL * Cliq * H_TARGET.SL / (1 - H_TARGET.SL) };
    const hScale = Hliq / (hRaw.G + hRaw.LCO + hRaw.SL);
    const mk = (name: string, lo: number, hi: number, key: "G" | "LCO" | "SL", sMass: number, nMass: number, weights?: (i: number) => number) => {
      const s = new Stream(name, ROT, Pr);
      let cuts = cutsBetween(lo, hi);
      if (key === "SL") cuts = cutsBetween(LCO_END, 1000);
      // carbon distribution over the product's cuts: feed-like shape for slurry, triangular for G/LCO [A]
      const w = cuts.map((i) => (weights ? weights(i) : key === "SL" ? Math.max(1e-6, feed.hc(i)) : 1));
      const wsum2 = w.reduce((a, b) => a + b, 0);
      const C = Cliq * cShare[key], H = hRaw[key] * hScale;
      cuts.forEach((i, k) => {
        const f = w[k] / wsum2;
        const c = C * f, h = H * f;
        s.m[i] = c + h; s.h[i] = h;
        s.ar[i] = (c + h) * ARO[key][0]; s.na[i] = (c + h) * ARO[key][1];
        const rf = key === "G" ? 0.3 : key === "LCO" ? 0.8 : 0.9; // thiophenes vs benzo/dibenzothiophenes [A]
        s.s1[i] = sMass * f * (1 - rf); s.s2[i] = sMass * f * rf; s.n[i] = nMass * f; s.m[i] += sMass * f + s.n[i];
      });
      return s;
    };
    const gIdx = cutsBetween(0, G_END);
    const gasoline = mk("FCC gasoline", 0, G_END, "G", sTo[1], nTo[1], (i) => 1 + 0.6 * Math.sin((Math.PI * (gIdx.indexOf(i) + 0.5)) / gIdx.length));
    const lco = mk("LCO", G_END, LCO_END, "LCO", sTo[2], nTo[2]);
    const slurry = mk("Slurry (clarified oil)", LCO_END, 1000, "SL", sTo[3], nTo[3]);
    // metals and CCR leave on the catalyst / in coke: slurry keeps none in this model [A]
    // ---- regenerator: burn coke (C, H, S, N) with air
    const cokeS = sTo[4], cokeN = nTo[4];
    const coFrac = p.si("coFrac");
    const kmolC = cokeC / MW_ELEM.C, kmolH = cokeH / MW_ELEM.H, kmolS = cokeS / MW_ELEM.S, kmolN = cokeN / MW_ELEM.N;
    const o2Stoich = kmolC * (1 - coFrac) + kmolC * coFrac * 0.5 + kmolH / 4 + kmolS;
    const xO2 = p.si("excessO2");
    // air: O2 0.2095, N2 0.7808, Ar 0.0093 (dry, mole fractions, R-ISO-2533 composition)
    const flueNoExcess = kmolC + kmolH / 2 + kmolS + kmolN / 2 + o2Stoich * (0.7808 + 0.0093) / 0.2095;
    const exO2 = (xO2 * flueNoExcess) / (1 - xO2 / 0.2095);
    const o2 = o2Stoich + exO2;
    const airK = o2 / 0.2095;
    const air = Stream.of("FCC air", p.si("Tair"), p.si("Pregen") + 0.4e5, { O2: airK * 0.2095 * COMPONENTS[IDX.O2].MW, N2: airK * 0.7808 * COMPONENTS[IDX.N2].MW, Ar: airK * 0.0093 * COMPONENTS[IDX.Ar].MW });
    const flue = new Stream("FCC flue gas", 973, p.si("Pregen"));
    addByElement(flue, "CO2", "C", cokeC * (1 - coFrac)); addByElement(flue, "CO", "C", cokeC * coFrac);
    addByElement(flue, "H2O", "H", cokeH); addByElement(flue, "SO2", "S", cokeS);
    flue.addD("N2", air.dk("N2") + cokeN * COMPONENTS[IDX.N2].MW / (2 * MW_ELEM.N));
    flue.addD("Ar", air.dk("Ar"));
    // oxygen: O2 left = air O2 - O consumed (by element balance)
    const oUsed = flue.elements().O;
    flue.addD("O2", air.dk("O2") - oUsed);
    if (flue.dk("O2") < 0) throw new SimError("FCC", "regenerator oxygen balance negative");
    return { y, m, gas, gasoline, lco, slurry, flue, air, cokeC, cokeH, cokeS, cokeN, hScale };
  };

  const steamIn = Stream.of("FCC steam", 523.15, 10e5, { H2O: steamMass }); settle(steamIn);
  const feedHot = feed.clone(); feedHot.T = Tfeed; feedHot.P = Pr + 1.5e5; settle(feedHot);
  const Hfeed = streamEnthalpy(feedHot), Hsteam = streamEnthalpy(steamIn);
  const cokeEnth = (C: number, H: number, T: number) => (C + H) * 1400 * (T - 298.15); // elemental basis, cp ~1.4 kJ/kg/K [A]

  // ---- nested heat balance
  const solveAt = (CTO: number) => {
    const b = build(CTO);
    const prodV = new Stream("riser vapour", ROT, Pr);
    prodV.addFlows(b.gas).addFlows(b.gasoline).addFlows(b.lco).addFlows(b.slurry).addD("H2O", steamMass);
    const Hprod = flashPT(prodV, ROT, Pr).H + cokeEnth(b.cokeC, b.cokeH + b.cokeS + b.cokeN, ROT);
    const mcat = CTO * mf;
    const Treg = (() => {
      const Hair = streamEnthalpy(b.air);
      const Hcoke = cokeEnth(b.cokeC, b.cokeH + b.cokeS + b.cokeN, ROT - 5);
      const flue = b.flue;
      const g = (T: number) => {
        let Hf = 0; for (let j = 0; j < flue.d.length; j++) if (flue.d[j] > 0) Hf += (flue.d[j] / (COMPONENTS[j].MW / 1000)) * hIG(COMPONENTS[j], T);
        const comb = Hcoke + Hair; // available
        const loss = p.si("heatLoss") * Math.max(0, comb - Hf);
        return comb - Hf - mcat * cpCat * (T - (ROT - 5)) - loss - p.si("catCooler");
      };
      try { return brent(g, ROT - 4, 1400, 1e-4); } catch { return NaN; }
    })();
    // riser residual: heat supplied by catalyst minus heat required
    const resid = mcat * cpCat * (Treg - ROT) - (Hprod - Hfeed - Hsteam);
    return { b, Treg, resid, Hprod, mcat };
  };
  let CTO: number;
  try { CTO = brent((c) => solveAt(c).resid, 2.5, 16, 1e-6); }
  catch {
    W("FCC heat balance could not be closed in CTO 2.5-16: check feed temperature, ROT or catalyst cooler", "error");
    CTO = 6.5;
  }
  const sol = solveAt(CTO);
  const { b, Treg } = sol;
  if (Treg - 273.15 > p.raw("regenMaxT")) W(`Regenerator ${(Treg - 273.15).toFixed(0)} C above the ${p.raw("regenMaxT")} C limit: heavier/more aromatic feed makes more coke; consider a catalyst cooler or lower feed temperature`);
  if (Math.abs(b.hScale - 1) > 0.12) W(`Hydrogen closure scale factor ${b.hScale.toFixed(3)} far from 1: lump H targets inconsistent with this feed`, "info");

  // ---- outlet streams at rundown conditions; sour water from steam
  const dryGas = new Stream("FCC dry gas", 313.15, 14e5), lpg = new Stream("FCC LPG", 313.15, 14e5);
  for (const id of ["H2", "CH4", "C2H6", "C2H4", "H2S", "NH3"]) dryGas.setD(id, b.gas.dk(id));
  for (const id of Object.keys(LPG_SPLIT)) lpg.setD(id, b.gas.dk(id));
  const gasoline = b.gasoline; gasoline.name = "FCC gasoline"; gasoline.T = 313.15; gasoline.P = 8e5; settle(gasoline);
  const lco = b.lco; lco.T = 323.15; lco.P = 8e5; settle(lco);
  const slurry = b.slurry; slurry.T = 363.15; slurry.P = 8e5; settle(slurry);
  settle(dryGas); settle(lpg);
  const flue = b.flue; flue.T = p.si("Tflue"); flue.P = 1.05e5;
  const sour = Stream.of("FCC sour water", 313.15, 5e5, { H2O: steamMass });
  // metals carrier (deposited on equilibrium catalyst, withdrawn as spent catalyst)
  const ecat = new Stream("Metals on spent catalyst", 313.15, 1e5);
  ecat.m[NCUT - 1] = feed.met.reduce((a, b2) => a + b2, 0); ecat.met[NCUT - 1] = ecat.m[NCUT - 1];
  // the CCR carrier is consumed (became coke): nothing to carry

  // ---- utilities: air blower, wet-gas compressor, flue-gas steam generation, main column condenser
  const airMass = b.air.mass;
  const blower = multiStage(airMass, 28.96, 1.4, 1, 303, 1.01e5, p.si("Pregen") + 0.4e5, 1, 0.84, 0);
  const wg = dryGas.mass + lpg.mass;
  const wgMW = (wg / (dryGas.molarFlow + lpg.molarFlow)) * 1000;
  const wgc = multiStage(wg, wgMW, 1.15, 0.95, 313, 1.4e5, 16e5, 2, 0.78, 313);
  let Hf1 = 0, Hf2 = 0;
  for (let j = 0; j < flue.d.length; j++) if (flue.d[j] > 0) { const n = flue.d[j] / (COMPONENTS[j].MW / 1000); Hf1 += n * hIG(COMPONENTS[j], Treg); Hf2 += n * hIG(COMPONENTS[j], flue.T); }
  const flueCoolerQ = Hf1 - Hf2;
  const hpSteam = flueCoolerQ / (hSteam(673.15, 42e5) - hSteam(378.15, 45e5));
  // heat of cracking (formation basis) per kg feed at ROT
  const feedAtROT = feed.clone(); feedAtROT.T = ROT; feedAtROT.P = Pr;
  const prodAtROT = new Stream("p", ROT, Pr); prodAtROT.addFlows(b.gas).addFlows(b.gasoline).addFlows(b.lco).addFlows(b.slurry);
  const dHcrack = (flashPT(prodAtROT, ROT, Pr).H + cokeEnth(b.cokeC, b.cokeH, ROT) - flashPT(feedAtROT, ROT, Pr).H) / mf;

  const yields = {
    dryGas: (100 * dryGas.mass) / mf, lpg: (100 * lpg.mass) / mf, gasoline: (100 * gasoline.mass) / mf,
    lco: (100 * lco.mass) / mf, slurry: (100 * slurry.mass) / mf, coke: (100 * (b.cokeC + b.cokeH + b.cokeS + b.cokeN)) / mf,
  };
  const conversion = 100 - yields.lco - yields.slurry;
  const gasRON = 92 + 0.06 * (ROT - 803.15) + 10 * (gasoline.aromaticsWt / 100 - 0.3); // [A] illustrative correlation
  const deltaCoke = (100 * (b.cokeC + b.cokeH + b.cokeS + b.cokeN)) / sol.mcat;
  const kpis = {
    feed: kpi("Feed rate", mf * 3.6, "t/h", 1),
    ROT: kpi("Riser outlet temperature", ROT - 273.15, "degC", 1),
    Treg: kpi("Regenerator dense-bed temperature", Treg - 273.15, "degC", 1, undefined, undefined, p.raw("regenMaxT")),
    CTO: kpi("Catalyst-to-oil ratio", CTO, "kg/kg", 2),
    circ: kpi("Catalyst circulation", sol.mcat * 60 / 1000, "t/min", 1),
    conv: kpi("Conversion (100 - LCO - slurry)", conversion, "wt%", 1),
    yDG: kpi("Dry gas (incl. H2S)", yields.dryGas, "wt%", 2),
    yLPG: kpi("LPG", yields.lpg, "wt%", 2),
    yG: kpi("Gasoline (C5-221 C)", yields.gasoline, "wt%", 2),
    yLCO: kpi("LCO (221-343 C)", yields.lco, "wt%", 2),
    ySL: kpi("Slurry (343+ C)", yields.slurry, "wt%", 2),
    yCK: kpi("Coke", yields.coke, "wt%", 2),
    dCoke: kpi("Delta coke", deltaCoke, "wt% on catalyst", 3),
    air: kpi("Regenerator air", airMass * 3.6, "t/h", 0),
    dH: kpi("Heat of cracking (from formation enthalpies)", dHcrack / 1000, "kJ/kg feed", 0, "endothermic; typical published range ~ 250-500 kJ/kg"),
    olef: kpi("C3/C4 olefins in LPG", (100 * (lpg.dk("C3H6") + lpg.dk("1C4=") + lpg.dk("iC4=") + lpg.dk("2C4="))) / Math.max(1e-12, lpg.mass), "wt%", 1),
    ron: kpi("Gasoline RON (illustrative correlation)", gasRON, "-", 1),
    sG: kpi("Gasoline sulphur", gasoline.sulphurPpm, "ppm wt", 0),
    steam: kpi("HP steam from flue gas cooler", hpSteam * 3.6, "t/h", 1),
    hscale: kpi("H-closure scale factor (liquid products)", b.hScale, "-", 3),
  };
  const unit = unitResult({
    id: "FCC", name: "Fluid catalytic cracker",
    inlets: { feed, steam: steamIn, air: b.air },
    outlets: { dryGas, lpg, gasoline, lco, slurry, flue, sour, ecat },
    kpis,
    utilities: { power: blower.power + wgc.power, steamMP: steamMass, steamHP: -hpSteam, bfw: hpSteam, coolingDuty: Math.max(0, sol.Hprod - streamEnthalpy(gasoline) - streamEnthalpy(lco) - streamEnthalpy(slurry) - streamEnthalpy(dryGas) - streamEnthalpy(lpg)) * 0.7 + wgc.cooling },
    warnings,
    model: { name: "6-lump riser kinetics + simultaneous reactor/regenerator heat balance", status: "illustrative", basis: "Ancheyta 6-lump structure; constants [A] calibrated to typical yields" },
    profiles: { lumps: b.y, heatBalance: { Treg, CTO, coke: b.cokeC + b.cokeH, Hprod: sol.Hprod, Hfeed, Hsteam } },
  });
  return { unit, products: { dryGas, lpg, gasoline, lco, slurry, flue, sourWater: sour }, CTO, Treg, conversion, yields };
}

export const FCC_CUT_POINTS = { G_END, LCO_END, edges: CUT_EDGES_C };
export { familyH };
