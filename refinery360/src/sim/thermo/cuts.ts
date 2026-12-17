/**
 * Petroleum pseudo-components ("cuts") on a fixed TBP grid shared by the whole complex.
 *
 * Every cut is characterised by its mid-boiling point Tb (fixed by the grid) and its hydrogen mass
 * fraction H (a STATE that reactors change). Everything else follows from (Tb, H):
 *   SG  = f(Tb, H)                     fitted in this project (pseudo_correlations.json, SG_from_Tb_H)
 *   MW, Tc, Pc = a Tb^b SG^c           Riazi-Daubert (1980) functional form, coefficients REFITTED here
 *   omega                              Lee-Kesler (1975) acentric-factor equation (R-LK-1975)
 *   cp_ig(T, H), Hf(Tb, H)             fitted per unit mass to the same hydrocarbon set
 * Fit set and statistics are in src/sim/data/pseudo_correlations.json (tools/build_component_db.py).
 * Cuts heavier than the fit set (Tb > ~641 K) are EXTRAPOLATED and are flagged by `isExtrapolated`.
 */
import corr from "../data/pseudo_correlations.json";
import { MW_ELEM } from "../core/constants";

/** Cut boundaries on the TBP scale, degC. 27 cuts from n-pentane's boiling point to 1000 degC. */
export const CUT_EDGES_C = [36, 70, 90, 110, 130, 150, 170, 190, 210, 230, 250, 270, 290, 310, 330, 350, 370, 400, 430, 460, 490, 520, 550, 600, 650, 700, 800, 1000];
export const NCUT = CUT_EDGES_C.length - 1;
export const CUT_TB_K = Array.from({ length: NCUT }, (_, i) => (CUT_EDGES_C[i] + CUT_EDGES_C[i + 1]) / 2 + 273.15);
export const CUT_LABEL = Array.from({ length: NCUT }, (_, i) => `${CUT_EDGES_C[i]}-${CUT_EDGES_C[i + 1]} C`);

type Coefs = { coef: number[]; validTb_K?: number[] };
const C = (corr as { correlations: Record<string, Coefs> }).correlations;

export const CORR_META = corr as unknown as { correlations: Record<string, { form: string; coef: number[]; fit: Record<string, number> }> };
export const TB_FIT_MAX = C.MW.validTb_K![1];

/** Index of the cut whose TBP interval contains tC (degC). Clamped. */
export function cutIndexAt(tC: number): number {
  for (let i = 0; i < NCUT; i++) if (tC < CUT_EDGES_C[i + 1]) return Math.max(0, i);
  return NCUT - 1;
}

export function sgFromTbH(Tb: number, H: number): number {
  const c = C.SG_from_Tb_H.coef;
  const l = Math.log(Tb);
  return c[0] + c[1] * H + c[2] * l + c[3] * H * l + c[4] * H * H;
}

/** Inverse: hydrogen fraction giving a target SG at this Tb (Newton on a smooth function). */
export function hFromTbSG(Tb: number, SG: number): number {
  let H = 0.13;
  for (let i = 0; i < 50; i++) {
    const f = sgFromTbH(Tb, H) - SG;
    const d = (sgFromTbH(Tb, H + 1e-6) - sgFromTbH(Tb, H - 1e-6)) / 2e-6;
    const step = f / d;
    H -= step;
    H = Math.max(0.04, Math.min(0.16, H));
    if (Math.abs(step) < 1e-12) break;
  }
  return H;
}

function rd(key: "MW" | "Tc" | "Pc", Tb: number, SG: number): number {
  const c = C[key].coef;
  return Math.exp(c[0] + c[1] * Math.log(Tb) + c[2] * Math.log(SG));
}

export function lkOmega(Tb: number, Tc: number, Pc: number): number {
  const Tbr = Tb / Tc;
  const l = Math.log(Tbr);
  const t6 = Tbr ** 6;
  return (Math.log(101325 / Pc) - 5.92714 + 6.09648 / Tbr + 1.28862 * l - 0.169347 * t6) / (15.2518 - 15.6875 / Tbr - 13.4721 * l + 0.43577 * t6);
}

/**
 * Kesler-Lee (1976) acentric factor (R-KL-1976): the vapour-pressure form (lkOmega) for Tbr <= 0.8 and the
 * Watson-K form for heavy fractions, omega = -7.904 + 0.1352 Kw - 0.007465 Kw^2 + 8.359 Tbr + (1.408 - 0.01063 Kw)/Tbr,
 * for Tbr > 0.8. The two are blended linearly over 0.78-0.82 to avoid a step.
 */
export function keslerLeeOmega(Tb: number, Tc: number, Pc: number, Kw: number): number {
  const Tbr = Tb / Tc;
  const heavy = () => -7.904 + 0.1352 * Kw - 0.007465 * Kw * Kw + 8.359 * Tbr + (1.408 - 0.01063 * Kw) / Tbr;
  if (Tbr <= 0.78) return lkOmega(Tb, Tc, Pc);
  if (Tbr >= 0.82) return heavy();
  const w = (Tbr - 0.78) / 0.04;
  return (1 - w) * lkOmega(Tb, Tc, Pc) + w * heavy();
}

export interface CutProps { Tb: number; H: number; SG: number; MW: number; Tc: number; Pc: number; omega: number; Kw: number; extrapolated: boolean }

const cache = new Map<number, CutProps>();
/** Properties of cut i at hydrogen fraction H (hydrocarbon basis). Cached on a 1e-5 H grid. */
export function cutProps(i: number, H: number): CutProps {
  const key = i * 1e6 + Math.round(H * 1e5);
  const hit = cache.get(key);
  if (hit) return hit;
  const Tb = CUT_TB_K[i];
  const Hr = Math.round(H * 1e5) / 1e5;
  const SG = Math.max(0.6, Math.min(1.25, sgFromTbH(Tb, Hr)));
  const MW = rd("MW", Tb, SG), Pc = rd("Pc", Tb, SG);
  let Tc = rd("Tc", Tb, SG);
  if (Tb > TB_FIT_MAX) {
    // Beyond the fit range the power-law Tc drifts towards Tb (Tbr -> 1), which makes heavy residue absurdly
    // volatile. Extrapolate the reduced boiling point instead, with the slope of the n-alkane series
    // C20-C40 (Tbr 0.80 -> 0.90 over 617 -> 795 K, R-CHEMICALS), capped at 0.88. [A]
    const TbrEdge = TB_FIT_MAX / rd("Tc", TB_FIT_MAX, SG);
    const Tbr = Math.min(0.88, TbrEdge + 4.5e-4 * (Tb - TB_FIT_MAX));
    Tc = Tb / Tbr;
  }
  const Kw = Math.cbrt(Tb * 1.8) / SG;
  const omega = keslerLeeOmega(Tb, Tc, Pc, Kw);
  const p: CutProps = { Tb, H: Hr, SG, MW, Tc, Pc, omega, Kw, extrapolated: Tb > TB_FIT_MAX };
  if (cache.size > 50000) cache.clear();
  cache.set(key, p);
  return p;
}

/** Ideal-gas heat capacity per unit mass of a cut, J/kg/K (fit valid 300-1000 K; clamped outside). */
export function cpMassCut(T: number, H: number): number {
  const c = C.cp_mass_ig.coef;
  const t = Math.max(250, Math.min(1100, T));
  return c[0] + c[1] * H + c[2] * t + c[3] * H * t + c[4] * t * t + c[5] * H * t * t;
}

/** Integral of cp_mass from 298.15 K to T, J/kg (analytic). */
export function dHMassCut(T: number, H: number): number {
  const c = C.cp_mass_ig.coef;
  const F = (t: number) => (c[0] + c[1] * H) * t + ((c[2] + c[3] * H) * t * t) / 2 + ((c[4] + c[5] * H) * t * t * t) / 3;
  const lo = 250, hi = 1100;
  const t = Math.max(lo, Math.min(hi, T));
  let s = F(t) - F(298.15);
  if (T > hi) s += cpMassCut(hi, H) * (T - hi);
  if (T < lo) s -= cpMassCut(lo, H) * (lo - T);
  return s;
}

export function dSMassCut(T: number, H: number): number {
  const c = C.cp_mass_ig.coef;
  const t = Math.max(250, Math.min(1100, T));
  const F = (x: number) => (c[0] + c[1] * H) * Math.log(x) + (c[2] + c[3] * H) * x + ((c[4] + c[5] * H) * x * x) / 2;
  return F(t) - F(298.15);
}

/** Ideal-gas formation enthalpy per unit mass, J/kg (fitted; RMSE in pseudo_correlations.json). */
export function hfMassCut(Tb: number, H: number): number {
  const c = C.Hf_mass_ig.coef;
  const l = Math.log(Tb);
  return c[0] + c[1] * H + c[2] * l + c[3] * H * l;
}

// ------------------------------------------------------------------------------- structural (PNA) hydrogen
const ALK = C.alkaneTb.coef;
/** Equivalent n-paraffin carbon number for a boiling point (inverse of the Kreglewski-Zwolinski-type fit). */
export function carbonNumber(Tb: number): number {
  const [a, b, c] = ALK;
  const nOf = (t: number) => Math.max(1, Math.pow((b - Math.log(a - t)) / c, 1.5));
  // the series fit has an asymptote at Tb = a; above 900 K continue linearly with the slope at 900 K [A]
  const T1 = 900;
  if (Tb <= T1) return nOf(Tb);
  const slope = (nOf(T1) - nOf(T1 - 1));
  return nOf(T1) + slope * (Tb - T1);
}

/**
 * Hydrogen deficiency z in CnH(2n+z) for the naphthene and aromatic families vs boiling point. [A]
 * Mono-rings dominate light fractions; condensed multi-ring structures (and resins/asphaltenes, lumped
 * with aromatics) dominate residues, which brings residue hydrogen to roughly 10-11 wt%.
 * Piecewise linear in Tb between anchors (degC): naphthenes 0 (<=200) -> -4 (450) -> -10 (800);
 * aromatics -6 (<=200) -> -18 (450) -> -40 (800).
 */
const pw = (t: number, pts: [number, number][]) => {
  if (t <= pts[0][0]) return pts[0][1];
  for (let k = 1; k < pts.length; k++) if (t <= pts[k][0]) return pts[k - 1][1] + ((t - pts[k - 1][0]) / (pts[k][0] - pts[k - 1][0])) * (pts[k][1] - pts[k - 1][1]);
  return pts[pts.length - 1][1];
};
export function zNaphthene(TbC: number): number { return pw(TbC, [[200, 0], [450, -4], [800, -10], [1000, -16]]); }
export function zAromatic(TbC: number): number { return pw(TbC, [[200, -6], [450, -18], [800, -40], [1000, -64]]); }

function hFracFormula(n: number, z: number): number {
  const nh = Math.max(0.5, 2 * n + z);
  return (nh * MW_ELEM.H) / (n * MW_ELEM.C + nh * MW_ELEM.H);
}
/** Hydrogen mass fraction of the paraffin / naphthene / aromatic family at cut i. */
export function familyH(i: number): { P: number; N: number; A: number } {
  const Tb = CUT_TB_K[i];
  const n = carbonNumber(Tb);
  const TbC = Tb - 273.15;
  return { P: hFracFormula(n, 2), N: hFracFormula(n, zNaphthene(TbC)), A: hFracFormula(n, zAromatic(TbC)) };
}
export function hFromPNA(i: number, wP: number, wN: number, wA: number): number {
  const f = familyH(i);
  const s = wP + wN + wA;
  return (wP * f.P + wN * f.N + wA * f.A) / s;
}
