/**
 * Cubic equations of state for mixtures: Peng-Robinson (R-PR-1976, kappa for omega > 0.49 from the
 * 1978 revision) and Soave-Redlich-Kwong (R-SRK-1972). van der Waals one-fluid mixing with k_ij.
 *
 *   P = RT/(v - b) - a(T)/((v + d1 b)(v + d2 b))      PR: d1 = 1+sqrt2, d2 = 1-sqrt2 ;  SRK: d1 = 1, d2 = 0
 *   a_i = OmegaA R^2 Tc^2/Pc * alpha_i(T),  b_i = OmegaB R Tc/Pc
 *   ln phi_i = b_i/b (Z-1) - ln(Z-B) - A/(B (d1-d2)) (2 sum_j x_j a_ij / a - b_i/b) ln((Z + d1 B)/(Z + d2 B))
 *   H - H_ig = RT(Z-1) + (T da/dT - a)/(b (d1-d2)) ln((Z + d1 B)/(Z + d2 B))
 *
 * The "IDEAL" package (ideal gas + Raoult with Lee-Kesler vapour pressure) is the teaching baseline.
 */
import { R } from "../core/constants";
import { cubicRoots } from "../core/numerics";

export type EosKind = "PR" | "SRK" | "IDEAL";

export interface Species {
  id: string;
  Tc: number; Pc: number; omega: number; MW: number;
  /** ideal-gas enthalpy (formation basis), J/mol */
  hig: (T: number) => number;
  /** ideal-gas heat capacity, J/mol/K */
  cpig: (T: number) => number;
  /** Peneloux volume shift, m3/mol (liquid density correction; does not affect equilibrium) */
  vShift: number;
}

const SQ2 = Math.SQRT2;
// Exact algebraic values of the EOS constants (the papers print them rounded: PR 0.45724/0.07780,
// SRK 0.42748/0.08664). Exact values are used so results agree with other exact implementations.
const CBRT2 = Math.cbrt(2);
const PARAMS = {
  PR: { OA: 0.457235528921382, OB: 0.0777960739038885, d1: 1 + SQ2, d2: 1 - SQ2 },
  SRK: { OA: 1 / (9 * (CBRT2 - 1)), OB: (CBRT2 - 1) / 3, d1: 1, d2: 0 },
};

export function kappa(kind: EosKind, w: number): number {
  if (kind === "SRK") return 0.48 + 1.574 * w - 0.176 * w * w;
  return w <= 0.49 ? 0.37464 + 1.54226 * w - 0.26992 * w * w : 0.379642 + 1.48503 * w - 0.164423 * w * w + 0.016666 * w * w * w;
}

export class CubicEos {
  readonly n: number;
  readonly ai0: Float64Array; // OmegaA R^2 Tc^2 / Pc
  readonly bi: Float64Array;
  readonly kap: Float64Array;
  constructor(readonly kind: EosKind, readonly sp: Species[], readonly kij: Float64Array /* n*n */) {
    this.n = sp.length;
    const p = PARAMS[kind === "SRK" ? "SRK" : "PR"];
    this.ai0 = new Float64Array(this.n); this.bi = new Float64Array(this.n); this.kap = new Float64Array(this.n);
    sp.forEach((s, i) => {
      this.ai0[i] = (p.OA * R * R * s.Tc * s.Tc) / s.Pc;
      this.bi[i] = (p.OB * R * s.Tc) / s.Pc;
      this.kap[i] = kappa(kind, s.omega);
    });
  }

  /** a_i(T) and d a_i/dT */
  aT(T: number): { a: Float64Array; da: Float64Array } {
    const a = new Float64Array(this.n), da = new Float64Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const sTr = Math.sqrt(T / this.sp[i].Tc);
      const al = 1 + this.kap[i] * (1 - sTr);
      a[i] = this.ai0[i] * al * al;
      da[i] = -this.ai0[i] * al * this.kap[i] / Math.sqrt(T * this.sp[i].Tc);
    }
    return { a, da };
  }

  /** Mixture parameters for composition x (mole fractions). */
  mix(x: ArrayLike<number>, T: number) {
    const { a, da } = this.aT(T);
    const n = this.n;
    const sumA = new Float64Array(n); // sum_j x_j a_ij
    let am = 0, dam = 0, bm = 0;
    const sa = new Float64Array(n);
    for (let i = 0; i < n; i++) sa[i] = Math.sqrt(a[i]);
    for (let i = 0; i < n; i++) {
      bm += x[i] * this.bi[i];
      let s = 0;
      for (let j = 0; j < n; j++) {
        if (x[j] === 0) continue;
        const k = 1 - this.kij[i * n + j];
        const aij = sa[i] * sa[j] * k;
        s += x[j] * aij;
        if (x[i] !== 0) {
          // d(aij)/dT = (1-k)/2 * (sqrt(aj/ai) dai + sqrt(ai/aj) daj)
          const daij = 0.5 * k * ((sa[j] / sa[i]) * da[i] + (sa[i] / sa[j]) * da[j]);
          dam += x[i] * x[j] * daij;
        }
      }
      sumA[i] = s;
      am += x[i] * s;
    }
    return { am, bm, dam, sumA };
  }

  /** Compressibility factor for the requested phase ("V" largest root, "L" smallest root). */
  Z(A: number, B: number, phase: "V" | "L"): number {
    const p = PARAMS[this.kind === "SRK" ? "SRK" : "PR"];
    const u = p.d1 + p.d2, w = p.d1 * p.d2;
    // Z^3 + c2 Z^2 + c1 Z + c0 = 0  (general two-parameter cubic)
    const c2 = (u - 1) * B - 1;
    const c1 = A + w * B * B - u * B - u * B * B;
    const c0 = -(A * B + w * B * B + w * B * B * B);
    const roots = cubicRoots(c2, c1, c0).filter((z) => z > B);
    if (roots.length === 0) return phase === "V" ? Math.max(1, B * 1.01) : B * 1.01;
    return phase === "V" ? roots[roots.length - 1] : roots[0];
  }

  /** ln(phi_i), Z and enthalpy departure (J/mol) for composition x at (T, P). */
  props(x: ArrayLike<number>, T: number, P: number, phase: "V" | "L") {
    const n = this.n;
    const lnphi = new Float64Array(n);
    if (this.kind === "IDEAL") return { lnphi, Z: 1, hdep: 0 };
    const p = PARAMS[this.kind];
    const { am, bm, dam, sumA } = this.mix(x, T);
    const RT = R * T;
    const A = (am * P) / (RT * RT), B = (bm * P) / RT;
    const Z = this.Z(A, B, phase);
    const dd = p.d1 - p.d2;
    const L = Math.log((Z + p.d1 * B) / (Z + p.d2 * B));
    const lnZB = Math.log(Z - B);
    for (let i = 0; i < n; i++) {
      const bb = this.bi[i] / bm;
      lnphi[i] = bb * (Z - 1) - lnZB - (A / (B * dd)) * ((2 * sumA[i]) / am - bb) * L;
    }
    const hdep = RT * (Z - 1) + ((T * dam - am) / (bm * dd)) * L;
    return { lnphi, Z, hdep };
  }

  /** Molar volume with Peneloux shift, m3/mol. */
  molarVolume(x: ArrayLike<number>, T: number, P: number, phase: "V" | "L"): number {
    const { Z } = this.props(x, T, P, phase);
    let c = 0;
    for (let i = 0; i < this.n; i++) c += x[i] * this.sp[i].vShift;
    return (Z * R * T) / P - (phase === "L" ? c : 0);
  }
}

/** Lee-Kesler (1975) reduced vapour pressure (R-LK-1975). Used by the IDEAL package and for initial K-values. */
export function psatLK(T: number, Tc: number, Pc: number, w: number): number {
  const Tr = T / Tc;
  const l = Math.log(Tr), t6 = Tr ** 6;
  const f0 = 5.92714 - 6.09648 / Tr - 1.28862 * l + 0.169347 * t6;
  const f1 = 15.2518 - 15.6875 / Tr - 13.4721 * l + 0.43577 * t6;
  return Pc * Math.exp(f0 + w * f1);
}

/** Wilson (1968) K-value correlation. */
export function wilsonK(T: number, P: number, Tc: number, Pc: number, w: number): number {
  return (Pc / P) * Math.exp(5.373 * (1 + w) * (1 - Tc / T));
}
