/**
 * Element-conserving reaction operations on a Stream. Every operation moves element mass between cut
 * carriers and discrete molecules and reports the hydrogen it consumed (negative = produced), so that
 * every reactor closes C, H, S, N and metals exactly by construction and H2 consumption is an OUTPUT.
 *
 * Atomic masses from core/constants MW_ELEM; discrete molecules use their own molar mass so closure is exact.
 */
import { Stream } from "../stream/stream";
import { familyH, NCUT, CUT_TB_K } from "../thermo/cuts";
import { COMPONENTS, IDX } from "../thermo/db";
import { MW_ELEM } from "../core/constants";
import { SimError } from "../core/errors";

const MH = MW_ELEM.H, MS = MW_ELEM.S, MN = MW_ELEM.N;

/** Ledger of hydrogen consumption (kg/s of H2 taken from the gas phase) and reaction bookkeeping. */
export class Ledger { h2 = 0; notes: string[] = []; }

/**
 * Hydrodesulphurisation of `sKg` sulphur from cut i (field s1 or s2):
 *   R-S-R' + 2 H2 -> R-H + R'-H + H2S
 * Per S atom: 2 H go to H2S and 2 H cap the hydrocarbon fragments (4 H = 2 H2 consumed).
 */
export function hds(s: Stream, i: number, field: "s1" | "s2", sKg: number, L: Ledger): void {
  sKg = Math.min(sKg, s[field][i]);
  if (sKg <= 0) return;
  const mol = sKg / MS;
  s[field][i] -= sKg; s.m[i] -= sKg;
  const hToHc = 2 * mol * MH;
  s.h[i] += hToHc; s.m[i] += hToHc;
  const h2s = addByElement(s, "H2S", "S", sKg);
  L.h2 += 2 * mol * MH + h2s.el.H;
}

/**
 * Hydrodenitrogenation of `nKg` organic nitrogen from cut i:
 *   C5H5N + 5 H2 -> C5H12 + NH3 (pyridine-type); per N atom 3 H to NH3 and [A] 2 H to the hydrocarbon
 *   (ring saturation that accompanies HDN is counted separately by aromatic saturation).
 */
export function hdn(s: Stream, i: number, nKg: number, L: Ledger): void {
  nKg = Math.min(nKg, s.n[i]);
  if (nKg <= 0) return;
  const mol = nKg / MN;
  s.n[i] -= nKg; s.m[i] -= nKg;
  const hToHc = 2 * mol * MH;
  s.h[i] += hToHc; s.m[i] += hToHc;
  const nh3 = addByElement(s, "NH3", "N", nKg);
  L.h2 += 2 * mol * MH + nh3.el.H;
}

/**
 * Aromatic saturation of `aKg` of aromatic hydrocarbon in cut i to naphthenes (carbon conserved):
 *   C = aKg (1 - H_A) ;  naphthene mass = C / (1 - H_N) ;  H added = naphthene mass - aKg
 * Negative aKg = dehydrogenation (naphthenes to aromatics, releases H2).
 */
export function saturate(s: Stream, i: number, aKg: number, L: Ledger): void {
  const fh = familyH(i);
  if (aKg >= 0) {
    aKg = Math.min(aKg, s.ar[i]);
    const C = aKg * (1 - fh.A);
    const nMass = C / (1 - fh.N);
    const dH = nMass - aKg;
    s.ar[i] -= aKg; s.na[i] += nMass; s.h[i] += dH; s.m[i] += dH;
    L.h2 += dH;
  } else {
    let nKg = Math.min(-aKg, s.na[i]);
    if (nKg <= 0) return;
    const C = nKg * (1 - fh.N);
    const aMass = C / (1 - fh.A);
    const dH = nKg - aMass;
    if (dH > s.h[i]) { nKg = 0; return; }
    s.na[i] -= nKg; s.ar[i] += aMass; s.h[i] -= dH; s.m[i] -= dH;
    L.h2 -= dH;
  }
}

/**
 * Remove a fraction of cut i's hydrocarbon (C + H, keeping its H fraction and family split) and return
 * the carbon and hydrogen masses removed. Heteroatoms stay in the cut (they are removed by hds/hdn).
 */
export function takeHydrocarbon(s: Stream, i: number, frac: number): { C: number; H: number; ar: number; na: number; ccr: number } {
  if (frac <= 0) return { C: 0, H: 0, ar: 0, na: 0, ccr: 0 };
  frac = Math.min(1, frac);
  const hc = s.hc(i), H = s.h[i] * frac, C = (hc - s.h[i]) * frac;
  const ar = s.ar[i] * frac, na = s.na[i] * frac, ccr = s.ccr[i] * frac;
  s.h[i] -= H; s.m[i] -= H + C; s.ar[i] -= ar; s.na[i] -= na; s.ccr[i] -= ccr;
  return { C, H, ar, na, ccr };
}

/**
 * Put carbon C (kg/s) into cut j as hydrocarbon with hydrogen mass fraction hTarget and family split (fa, fn).
 * Returns the hydrogen mass placed (the caller balances it against the hydrogen it has available).
 */
export function putHydrocarbon(s: Stream, j: number, C: number, hTarget: number, fa: number, fn: number): number {
  if (C <= 0) return 0;
  if (hTarget <= 0 || hTarget >= 0.26) throw new SimError("chem", `implausible H fraction ${hTarget} for cut ${j}`);
  const mass = C / (1 - hTarget), H = mass - C;
  s.m[j] += mass; s.h[j] += H; s.ar[j] += mass * fa; s.na[j] += mass * fn;
  return H;
}

/**
 * Add discrete molecule `id` so that it contains `elMass` kg/s of element `el`. The flow uses the
 * component's own molar mass, so Stream.elements() returns exactly the element mass added.
 * Returns the flow (kg/s) and the mass of every element in it.
 */
export function addByElement(s: Stream, id: string, el: string, elMass: number): { flow: number; el: Record<string, number> } {
  const c = COMPONENTS[IDX[id]];
  const n = c.atoms[el];
  if (!n) throw new SimError("chem", `${id} contains no ${el}`);
  if (elMass <= 0) return { flow: 0, el: {} };
  const kmol = elMass / (n * MW_ELEM[el]);
  const flow = kmol * c.MW;
  s.d[IDX[id]] += flow;
  const out: Record<string, number> = {};
  for (const [e, k] of Object.entries(c.atoms)) out[e] = (flow * k * MW_ELEM[e]) / c.MW;
  return { flow, el: out };
}

/** Add a discrete hydrocarbon containing carbon C (kg/s); returns the hydrogen mass it contains. */
export function putMolecule(s: Stream, id: string, C: number): number {
  if (C <= 0) return 0;
  return addByElement(s, id, "C", C).el.H ?? 0;
}

/** Hydrogen mass fraction of a hydrocarbon family mixture in cut j. */
export function mixH(j: number, fp: number, fn: number, fa: number): number {
  const f = familyH(j);
  const s = fp + fn + fa;
  return (fp * f.P + fn * f.N + fa * f.A) / s;
}

/** Cut index whose TBP range contains T (K); used to place reaction products. */
export function cutAtTbK(TbK: number): number {
  for (let i = 0; i < NCUT; i++) if (TbK < CUT_TB_K[i] + 10) return i;
  return NCUT - 1;
}

/** Mass of element el (kg/s) in discrete component id at flow kg/s. */
export function elemMass(id: string, flow: number, el: string): number {
  const c = COMPONENTS[IDX[id]];
  return (flow * (c.atoms[el] ?? 0) * MW_ELEM[el]) / c.MW;
}
