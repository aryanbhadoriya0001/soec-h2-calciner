/**
 * Illustrative crude assays. THESE ARE SYNTHETIC: they are shaped like public assay summaries of
 * light-sweet, medium-sour and heavy-sour crudes, but they are NOT the assay of any named crude. [A]
 *
 * An assay is given as: TBP cumulative wt% curve, light ends, whole-crude S, N, CCR of vacuum residue,
 * Ni+V, salt and BS&W, plus PNA shape at the light and heavy end. The crude builder:
 *   1. slices the TBP curve onto the complex-wide cut grid (monotone piecewise-cubic interpolation);
 *   2. distributes S, N, CCR and metals over cuts with documented shape functions [A];
 *   3. back-calculates an aromatic shift so the computed whole-crude API equals the stated API
 *      (the engine COMPUTES API from the cut densities; it is not typed in).
 */
import { Stream } from "../stream/stream";
import { CUT_EDGES_C, CUT_TB_K, NCUT, familyH } from "../thermo/cuts";
import { IDX } from "../thermo/db";
import { brent } from "../core/numerics";
import { SimError } from "../core/errors";
import { RHO_W60 } from "../core/constants";

export interface CrudeAssay {
  id: string;
  name: string;
  description: string;
  apiTarget: number;
  sulphurWt: number; // whole crude wt%
  nitrogenPpm: number; // whole crude wt ppm
  vrCcrWt: number; // CCR of 550+ C residue, wt%
  metalsPpm: number; // Ni + V whole crude, wt ppm
  saltPTB: number; // lb salt per 1000 bbl
  bswVol: number; // vol% water
  tanMgKOH: number; // informational
  lightEnds: Record<string, number>; // wt% of crude, C1-C5
  tbp: [number, number][]; // [degC, cumulative wt% incl. light ends]
  pnaLight: [number, number, number]; // P, N, A (mass fraction) at 100 C
  pnaHeavy: [number, number, number]; // P, N, A at 600 C
  refractorySHeavy: number; // refractory share of organic S at >= 450 C
}

export const CRUDES: CrudeAssay[] = [
  {
    id: "LSW", name: "Illustrative Light Sweet", description: "Synthetic paraffinic light sweet crude (API about 38, 0.4 wt% S).",
    apiTarget: 38, sulphurWt: 0.4, nitrogenPpm: 900, vrCcrWt: 12, metalsPpm: 8, saltPTB: 8, bswVol: 0.2, tanMgKOH: 0.1,
    lightEnds: { CH4: 0.02, C2H6: 0.15, C3H8: 0.55, iC4: 0.35, nC4: 0.9, iC5: 0.8, nC5: 1.1 },
    tbp: [[36, 3.87], [70, 8.5], [100, 13.5], [150, 22], [200, 30], [250, 38], [300, 46], [370, 57], [450, 69], [550, 81], [650, 89], [800, 96], [1000, 100]],
    pnaLight: [0.62, 0.28, 0.1], pnaHeavy: [0.36, 0.3, 0.34], refractorySHeavy: 0.55,
  },
  {
    id: "MSO", name: "Illustrative Medium Sour", description: "Synthetic Middle-East-type medium sour crude (API about 31, 2.0 wt% S).",
    apiTarget: 31, sulphurWt: 2.0, nitrogenPpm: 1600, vrCcrWt: 20, metalsPpm: 45, saltPTB: 15, bswVol: 0.3, tanMgKOH: 0.15,
    lightEnds: { CH4: 0.01, C2H6: 0.1, C3H8: 0.45, iC4: 0.25, nC4: 0.7, iC5: 0.65, nC5: 0.9 },
    tbp: [[36, 3.06], [70, 6.5], [100, 10.5], [150, 17.5], [200, 24.5], [250, 31.5], [300, 38.5], [370, 49], [450, 60.5], [550, 73], [650, 82], [800, 92], [1000, 100]],
    pnaLight: [0.55, 0.3, 0.15], pnaHeavy: [0.24, 0.26, 0.5], refractorySHeavy: 0.65,
  },
  {
    id: "HSO", name: "Illustrative Heavy Sour", description: "Synthetic heavy sour crude (API about 22, 3.0 wt% S, high residue).",
    apiTarget: 22, sulphurWt: 3.0, nitrogenPpm: 3000, vrCcrWt: 24, metalsPpm: 180, saltPTB: 25, bswVol: 0.5, tanMgKOH: 0.6,
    lightEnds: { CH4: 0.005, C2H6: 0.05, C3H8: 0.25, iC4: 0.15, nC4: 0.4, iC5: 0.35, nC5: 0.5 },
    tbp: [[36, 1.705], [70, 3.8], [100, 6.2], [150, 10.5], [200, 15], [250, 20], [300, 25.5], [370, 35], [450, 46.5], [550, 60], [650, 71], [800, 85], [1000, 100]],
    pnaLight: [0.45, 0.35, 0.2], pnaHeavy: [0.15, 0.23, 0.62], refractorySHeavy: 0.75,
  },
];

/** Fritsch-Carlson monotone cubic (PCHIP) interpolation of the cumulative TBP curve. */
function pchip(xs: number[], ys: number[], x: number): number {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  const h = xs.slice(1).map((v, i) => v - xs[i]);
  const dlt = ys.slice(1).map((v, i) => (v - ys[i]) / h[i]);
  const m = new Array(n).fill(0);
  m[0] = dlt[0]; m[n - 1] = dlt[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (dlt[i - 1] * dlt[i] <= 0) m[i] = 0;
    else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / dlt[i - 1] + w2 / dlt[i]); }
  }
  let k = 0;
  while (x > xs[k + 1]) k++;
  const t = (x - xs[k]) / h[k];
  const h00 = (1 + 2 * t) * (1 - t) ** 2, h10 = t * (1 - t) ** 2, h01 = t * t * (3 - 2 * t), h11 = t * t * (t - 1);
  return h00 * ys[k] + h10 * h[k] * m[k] + h01 * ys[k + 1] + h11 * h[k] * m[k + 1];
}

/** Cut-level breakdown of an assay before calibration. */
function sliceAssay(a: CrudeAssay) {
  const xs = a.tbp.map((p) => p[0]), ys = a.tbp.map((p) => p[1]);
  const lightTot = Object.values(a.lightEnds).reduce((s, v) => s + v, 0);
  if (Math.abs(ys[0] - lightTot) > 0.05) throw new SimError("crude", `${a.id}: TBP at 36 C (${ys[0]}) must equal light ends total (${lightTot.toFixed(3)})`);
  const wt = Array.from({ length: NCUT }, (_, i) => pchip(xs, ys, CUT_EDGES_C[i + 1]) - pchip(xs, ys, CUT_EDGES_C[i]));
  return { wt, lightTot };
}

/** Shape functions [A]: relative concentration of an attribute in cut i (normalised later). */
const sShape = (TbC: number) => Math.pow(Math.max(0.05, (TbC + 50) / 400), 2.2); // sulphur rises with boiling point
const nShape = (TbC: number) => (TbC < 250 ? 0.02 : Math.exp((TbC - 250) / 150)); // nitrogen concentrates in heavy ends
const ccrShape = (TbC: number) => (TbC < 450 ? 0 : Math.pow((TbC - 450) / 400, 1.5)); // CCR appears above ~450 C
const metShape = (TbC: number) => (TbC < 500 ? 0 : Math.pow((TbC - 500) / 300, 2)); // Ni+V in residue
const refrShare = (TbC: number, heavy: number) => (TbC < 150 ? 0.005 : TbC > 450 ? heavy : 0.005 + ((heavy - 0.005) * (TbC - 150)) / 300);

function pnaAt(a: CrudeAssay, i: number, shift: number): [number, number, number] {
  const TbC = CUT_TB_K[i] - 273.15;
  // linear trend from 100 C to 600 C, continued (at the same slope) into the residue up to 900 C [A]
  const f = Math.min(1.6, Math.max(0, (TbC - 100) / 500));
  let P = a.pnaLight[0] + f * (a.pnaHeavy[0] - a.pnaLight[0]);
  let Nn = a.pnaLight[1] + f * (a.pnaHeavy[1] - a.pnaLight[1]);
  let A = a.pnaLight[2] + f * (a.pnaHeavy[2] - a.pnaLight[2]);
  // calibration shift moves mass between paraffins and aromatics
  A += shift; P -= shift;
  if (P < 0.05) { Nn += P - 0.05; P = 0.05; }
  if (Nn < 0.05) { A += Nn - 0.05; Nn = 0.05; }
  A = Math.min(0.9, Math.max(0.01, A));
  if (TbC < 75) { P += A - 0.01; A = 0.01; } // no aromatics boil below benzene (80 C)
  Nn = Math.max(0.02, Nn);
  const s = P + Nn + A;
  return [P / s, Nn / s, A / s];
}

/** Build the crude stream (kg/s total, liquid at storage conditions). Returns the stream and calibration info. */
export function buildCrude(a: CrudeAssay, massFlow: number, T = 308.15, P = 4e5): { stream: Stream; aromaticShift: number; apiComputed: number } {
  const { wt } = sliceAssay(a);
  const build = (shift: number) => {
    const s = new Stream(a.name, T, P);
    for (const [id, w] of Object.entries(a.lightEnds)) s.d[IDX[id]] = (massFlow * w) / 100;
    for (let i = 0; i < NCUT; i++) {
      const m = (massFlow * wt[i]) / 100;
      const [p, n, ar] = pnaAt(a, i, shift);
      const fh = familyH(i);
      const Hf = p * fh.P + n * fh.N + ar * fh.A;
      s.m[i] = m; s.h[i] = m * Hf; s.ar[i] = m * ar; s.na[i] = m * n;
    }
    return s;
  };
  const apiOf = (s: Stream) => { const sg = s.liquidVolume60().SG; return 141.5 / sg - 131.5; };
  const f = (shift: number) => apiOf(build(shift)) - a.apiTarget;
  let shift = 0;
  try { shift = brent(f, -0.4, 0.5, 1e-7); } catch { shift = f(-0.4) > 0 ? 0.5 : -0.4; }
  const s = build(shift);
  // ---- heteroatoms and residue carriers (they replace hydrocarbon mass so the cut total stays the same)
  const TbC = CUT_TB_K.map((t) => t - 273.15);
  const totalS = (massFlow * a.sulphurWt) / 100, totalN = (massFlow * a.nitrogenPpm) / 1e6, totalMet = (massFlow * a.metalsPpm) / 1e6;
  const norm = (shape: (t: number) => number) => { let z = 0; for (let i = 0; i < NCUT; i++) z += s.m[i] * shape(TbC[i]); return z; };
  const zS = norm(sShape), zN = norm(nShape), zM = norm(metShape);
  // VR (>=550 C) CCR target
  const vrMass = s.m.reduce((acc, m, i) => acc + (TbC[i] >= 550 ? m : 0), 0);
  const zC = s.m.reduce((acc, m, i) => acc + (TbC[i] >= 550 ? m * ccrShape(TbC[i]) : 0), 0);
  const ccrVR = (vrMass * a.vrCcrWt) / 100;
  for (let i = 0; i < NCUT; i++) {
    const hcBefore = s.m[i];
    const sMass = (totalS * s.m[i] * sShape(TbC[i])) / zS;
    const nMass = (totalN * s.m[i] * nShape(TbC[i])) / zN;
    const met = zM > 0 ? (totalMet * s.m[i] * metShape(TbC[i])) / zM : 0;
    const rf = refrShare(TbC[i], a.refractorySHeavy);
    s.s1[i] = sMass * (1 - rf); s.s2[i] = sMass * rf; s.n[i] = nMass; s.met[i] = met;
    // keep hydrocarbon H fraction: scale H and family carriers to the reduced hydrocarbon mass
    const hcAfter = hcBefore - sMass - nMass - met;
    const k = hcAfter / hcBefore;
    s.h[i] *= k; s.ar[i] *= k; s.na[i] *= k;
    s.ccr[i] = zC > 0 && TbC[i] >= 450 ? (ccrVR * s.m[i] * ccrShape(TbC[i])) / Math.max(1e-30, zC) : 0;
  }
  // salt and water (BS&W)
  const lv = s.liquidVolume60();
  s.salt = lv.V * a.saltPTB * 2.853e-3; // 1 PTB = 1 lb / 1000 bbl = 2.853e-3 kg/m3
  s.d[IDX.H2O] = (lv.V * a.bswVol) / 100 * RHO_W60;
  return { stream: s, aromaticShift: shift, apiComputed: apiOf(s) };
}

/** Blend several crudes by mass fraction into one feed. */
export function blendCrudes(fractions: Record<string, number>, massFlow: number, T = 308.15, P = 4e5): Stream {
  const out = new Stream("Crude blend", T, P);
  const tot = Object.values(fractions).reduce((a, b) => a + b, 0);
  for (const [id, f] of Object.entries(fractions)) {
    if (f <= 0) continue;
    const a = CRUDES.find((c) => c.id === id);
    if (!a) throw new SimError("crude", `unknown crude ${id}`);
    out.addFlows(buildCrude(a, (massFlow * f) / tot, T, P).stream);
  }
  return out;
}
