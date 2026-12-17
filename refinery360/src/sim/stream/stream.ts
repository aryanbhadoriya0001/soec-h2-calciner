/**
 * Process stream: the primary state is MASS FLOW (kg/s) per discrete component and, for each
 * petroleum cut, a set of element/property carriers:
 *   m   total cut mass (C + H + S + N + metals)          h   hydrogen mass
 *   s1  reactive organic sulphur (thiols, sulphides)     s2  refractory sulphur (alkyl-dibenzothiophenes)
 *   n   organic nitrogen                                  met Ni + V
 *   ar  aromatic hydrocarbon mass  na  naphthenic hydrocarbon mass  (paraffins = hydrocarbon - ar - na)
 *   ccr Conradson carbon residue carrier (kg/s of CCR)
 * Carbon in a cut is computed as m - h - s1 - s2 - n - met, so every reactor can be checked for
 * C, H, S, N, O (and Cl, Ar, metals) closure. Salt (desalter) is carried as a separate scalar.
 */
import { COMPONENTS, IDX, ND } from "../thermo/db";
import { CUT_TB_K, NCUT, cutProps } from "../thermo/cuts";
import { MW_ELEM, RHO_W60, T60F } from "../core/constants";
import { SimError } from "../core/errors";

export const CUT_FIELDS = ["m", "h", "s1", "s2", "n", "met", "ar", "na", "ccr"] as const;
export type CutField = (typeof CUT_FIELDS)[number];

export class Stream {
  T: number;
  P: number;
  d: Float64Array;
  m = new Float64Array(NCUT);
  h = new Float64Array(NCUT);
  s1 = new Float64Array(NCUT);
  s2 = new Float64Array(NCUT);
  n = new Float64Array(NCUT);
  met = new Float64Array(NCUT);
  ar = new Float64Array(NCUT);
  na = new Float64Array(NCUT);
  ccr = new Float64Array(NCUT);
  salt = 0;
  /** result of the last flash (vapour mole fraction, phase label) */
  vf = 0;
  phase: "V" | "L" | "VL" | "VLW" | "LW" | "W" = "L";
  name: string;

  constructor(name = "", T = 298.15, P = 101325) {
    this.name = name;
    this.T = T;
    this.P = P;
    this.d = new Float64Array(ND);
  }

  static of(name: string, T: number, P: number, discrete: Record<string, number>): Stream {
    const s = new Stream(name, T, P);
    for (const [id, v] of Object.entries(discrete)) {
      if (IDX[id] === undefined) throw new SimError("Stream.of", `unknown component ${id}`);
      s.d[IDX[id]] = v;
    }
    return s;
  }

  clone(name = this.name): Stream {
    const s = new Stream(name, this.T, this.P);
    s.d.set(this.d);
    for (const f of CUT_FIELDS) s[f].set(this[f]);
    s.salt = this.salt; s.vf = this.vf; s.phase = this.phase;
    return s;
  }

  /** Multiply every flow by factor f (>= 0). */
  scale(f: number): this {
    if (f < 0) throw new SimError("Stream.scale", "negative scale factor");
    for (let i = 0; i < ND; i++) this.d[i] *= f;
    for (const k of CUT_FIELDS) for (let i = 0; i < NCUT; i++) this[k][i] *= f;
    this.salt *= f;
    return this;
  }

  /** Add the flows of another stream (no energy balance: use units/mixer for that). */
  addFlows(o: Stream, f = 1): this {
    for (let i = 0; i < ND; i++) this.d[i] += f * o.d[i];
    for (const k of CUT_FIELDS) for (let i = 0; i < NCUT; i++) this[k][i] += f * o[k][i];
    this.salt += f * o.salt;
    return this;
  }

  /** Move cut i (all carriers, fraction frac) into another stream. */
  transferCut(i: number, frac: number, to: Stream): void {
    for (const k of CUT_FIELDS) { const v = this[k][i] * frac; this[k][i] -= v; to[k][i] += v; }
  }

  get massDiscrete(): number { let s = 0; for (let i = 0; i < ND; i++) s += this.d[i]; return s; }
  get massCuts(): number { let s = 0; for (let i = 0; i < NCUT; i++) s += this.m[i]; return s; }
  get mass(): number { return this.massDiscrete + this.massCuts + this.salt; }
  get massHC(): number { return this.mass - this.d[IDX.H2O] - this.salt; }

  dk(id: string): number { return this.d[IDX[id]]; }
  setD(id: string, v: number): void { this.d[IDX[id]] = v; }
  addD(id: string, v: number): void { this.d[IDX[id]] += v; }

  /** Hydrocarbon (C+H) mass of cut i. */
  hc(i: number): number { return this.m[i] - this.s1[i] - this.s2[i] - this.n[i] - this.met[i]; }
  /** Hydrogen mass fraction of the hydrocarbon part of cut i. */
  hFrac(i: number): number { const hc = this.hc(i); return hc > 0 ? this.h[i] / hc : 0.13; }
  carbon(i: number): number { return this.hc(i) - this.h[i]; }

  /** Moles per second of every species (discrete + cuts), for thermo. */
  moles(): { discrete: Float64Array; cuts: Float64Array } {
    const dm = new Float64Array(ND), cm = new Float64Array(NCUT);
    for (let i = 0; i < ND; i++) dm[i] = this.d[i] / (COMPONENTS[i].MW / 1000);
    for (let i = 0; i < NCUT; i++) if (this.m[i] > 0) cm[i] = this.m[i] / (cutProps(i, this.hFrac(i)).MW / 1000);
    return { discrete: dm, cuts: cm };
  }
  get molarFlow(): number { const { discrete, cuts } = this.moles(); let s = 0; discrete.forEach((v) => (s += v)); cuts.forEach((v) => (s += v)); return s; }
  get MW(): number { return (this.mass - this.salt) / this.molarFlow * 1000; }

  /** Element mass flows, kg/s. Cuts contribute C, H, S, N and metals (M). */
  elements(): Record<string, number> {
    const e: Record<string, number> = { C: 0, H: 0, O: 0, N: 0, S: 0, Cl: 0, Ar: 0, M: 0, salt: this.salt };
    for (let i = 0; i < ND; i++) {
      if (this.d[i] === 0) continue;
      const c = COMPONENTS[i];
      for (const [el, k] of Object.entries(c.atoms)) e[el] = (e[el] ?? 0) + (this.d[i] * k * MW_ELEM[el]) / c.MW;
    }
    for (let i = 0; i < NCUT; i++) {
      e.C += this.carbon(i); e.H += this.h[i]; e.S += this.s1[i] + this.s2[i]; e.N += this.n[i]; e.M += this.met[i];
    }
    return e;
  }

  /** Liquid volume at 60F of the cut and C5+ discrete liquids (ideal mixing), m3/s; and SG. */
  liquidVolume60(): { V: number; SG: number } {
    let V = 0, M = 0;
    for (let i = 0; i < ND; i++) {
      const c = COMPONENTS[i];
      if (this.d[i] > 0 && c.SG60 && c.id !== "H2O") { V += this.d[i] / (c.SG60 * RHO_W60); M += this.d[i]; }
    }
    for (let i = 0; i < NCUT; i++) if (this.m[i] > 0) { V += this.m[i] / (cutProps(i, this.hFrac(i)).SG * RHO_W60); M += this.m[i]; }
    return { V, SG: V > 0 ? M / V / RHO_W60 : 0 };
  }
  get SG(): number { return this.liquidVolume60().SG; }
  get API(): number { const sg = this.SG; return sg > 0 ? 141.5 / sg - 131.5 : NaN; }

  /** Total sulphur (organic + H2S/SO2/COS/S), wt ppm of the stream. */
  get sulphurPpm(): number { const m = this.massHC; return m > 0 ? (this.elements().S / m) * 1e6 : 0; }
  get sulphurWt(): number { return this.sulphurPpm / 1e4; }
  get nitrogenPpm(): number { const m = this.massHC; return m > 0 ? (this.elements().N / m) * 1e6 : 0; }
  get aromaticsWt(): number {
    let a = 0, hcT = 0;
    for (let i = 0; i < NCUT; i++) { a += this.ar[i]; hcT += this.hc(i); }
    for (const id of ["BZ", "TOL", "EB", "OX", "MX", "PX", "SM"]) { a += this.dk(id); hcT += this.dk(id); }
    return hcT > 0 ? (a / hcT) * 100 : 0;
  }
  get ccrWt(): number { const mc = this.massCuts; let c = 0; for (let i = 0; i < NCUT; i++) c += this.ccr[i]; return mc > 0 ? (c / mc) * 100 : 0; }
  get metalsPpm(): number { const mc = this.massCuts; let c = 0; for (let i = 0; i < NCUT; i++) c += this.met[i]; return mc > 0 ? (c / mc) * 1e6 : 0; }

  /** Mass-weighted TBP distillation curve of the liquid part: [wt% off, degC]. */
  tbpCurve(): { pct: number[]; tC: number[] } {
    const items: { tb: number; m: number }[] = [];
    for (let i = 0; i < ND; i++) {
      const c = COMPONENTS[i];
      if (this.d[i] > 0 && c.Tb && c.Tb > 200 && c.id !== "H2O") items.push({ tb: c.Tb - 273.15, m: this.d[i] });
    }
    for (let i = 0; i < NCUT; i++) if (this.m[i] > 0) items.push({ tb: CUT_TB_K[i] - 273.15, m: this.m[i] });
    items.sort((a, b) => a.tb - b.tb);
    const M = items.reduce((s, x) => s + x.m, 0);
    const pct: number[] = [], tC: number[] = [];
    let cum = 0;
    for (const it of items) { cum += it.m; pct.push((100 * (cum - it.m / 2)) / M); tC.push(it.tb); }
    return { pct, tC };
  }

  /** Mass fraction (of liquid) boiling at temperatures where the TBP crosses pctOff. */
  tbpAt(pctOff: number): number {
    const { pct, tC } = this.tbpCurve();
    if (pct.length === 0) return NaN;
    if (pctOff <= pct[0]) return tC[0];
    for (let i = 1; i < pct.length; i++) if (pct[i] >= pctOff) return tC[i - 1] + ((pctOff - pct[i - 1]) / (pct[i] - pct[i - 1])) * (tC[i] - tC[i - 1]);
    return tC[tC.length - 1];
  }

  /** Throws if any flow is negative (beyond round-off): negative flows are never physical. */
  validate(where: string): void {
    const tol = -1e-9 * Math.max(1, this.mass);
    for (let i = 0; i < ND; i++) if (this.d[i] < tol) throw new SimError(where, `negative flow of ${COMPONENTS[i].id} (${this.d[i]})`);
    for (const k of CUT_FIELDS) for (let i = 0; i < NCUT; i++) if (this[k][i] < tol) throw new SimError(where, `negative ${k} in cut ${i} (${this[k][i]})`);
    for (let i = 0; i < ND; i++) if (this.d[i] < 0) this.d[i] = 0;
    for (const k of CUT_FIELDS) for (let i = 0; i < NCUT; i++) if (this[k][i] < 0) this[k][i] = 0;
  }

  /** Compact summary for the UI and reports. */
  summary() {
    const lv = this.liquidVolume60();
    return {
      name: this.name, T: this.T, P: this.P, mass: this.mass, molarFlow: this.molarFlow, vf: this.vf, phase: this.phase,
      SG: lv.SG, API: lv.SG > 0 ? 141.5 / lv.SG - 131.5 : null, S_ppm: this.sulphurPpm, N_ppm: this.nitrogenPpm,
      arom_wt: this.aromaticsWt, ccr_wt: this.ccrWt, metals_ppm: this.metalsPpm,
      discrete: Object.fromEntries(COMPONENTS.map((c, i) => [c.id, this.d[i]]).filter(([, v]) => (v as number) > 0)),
      cutsMass: Array.from(this.m),
    };
  }
}

/** Sum of several streams' flows (no energy balance). */
export function sumFlows(name: string, streams: Stream[], T = 298.15, P = 101325): Stream {
  const s = new Stream(name, T, P);
  for (const x of streams) s.addFlows(x);
  return s;
}

/** Relative element-closure error between inlets and outlets (max over elements). */
export function elementClosure(inlets: Stream[], outlets: Stream[]): { maxRel: number; byElement: Record<string, { in: number; out: number; rel: number }> } {
  const add = (acc: Record<string, number>, e: Record<string, number>) => { for (const [k, v] of Object.entries(e)) acc[k] = (acc[k] ?? 0) + v; };
  const ein: Record<string, number> = {}, eout: Record<string, number> = {};
  inlets.forEach((s) => add(ein, s.elements()));
  outlets.forEach((s) => add(eout, s.elements()));
  const tot = Object.values(ein).reduce((a, b) => a + b, 0);
  const by: Record<string, { in: number; out: number; rel: number }> = {};
  let maxRel = 0;
  for (const k of new Set([...Object.keys(ein), ...Object.keys(eout)])) {
    const a = ein[k] ?? 0, b = eout[k] ?? 0;
    const rel = Math.abs(a - b) / Math.max(1e-12, Math.max(Math.abs(a), Math.abs(b), 1e-9 * tot));
    by[k] = { in: a, out: b, rel };
    if (Math.abs(a - b) > 1e-12 * tot) maxRel = Math.max(maxRel, Math.abs(a - b) / Math.max(1e-30, tot));
  }
  return { maxRel, byElement: by };
}

export const T60 = T60F;
