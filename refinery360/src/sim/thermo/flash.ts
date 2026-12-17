/**
 * Flash calculations on a Stream.
 *  - PT flash: successive substitution on ln K = ln phi_L - ln phi_V with Rachford-Rice (R-RR-1952) solved by
 *    Brent on the physical bracket, Wilson initial K, and FREE-WATER treatment: water is insoluble in the
 *    hydrocarbon liquid; it is either all vapour or, when y_w P would exceed Psat(T), forms a pure liquid phase
 *    with y_w = Psat(T)/P (IAPWS). This is the standard refinery simplification (documented limitation: no VLLE).
 *  - PH flash: Brent on T with PT flashes (adiabatic valves, mixers, flash zones).
 *  - Vaporised-fraction and bubble/dew searches built on the PT flash.
 * Enthalpy is on the formation basis (elements at 298.15 K), so reaction heats come out of the same function.
 */
import { COMPONENTS, IDX, ND, KIJ_PSEUDO, kijDiscrete, cpIG, hIG } from "./db";
import { NCUT, cutProps, cpMassCut, dHMassCut, hfMassCut, CUT_TB_K } from "./cuts";
import { CubicEos, EosKind, Species, psatLK, wilsonK } from "./eos";
import { psatWater, latentWater, hfWater } from "./steam";
import { brent } from "../core/numerics";
import { R, T60F, RHO_W60, P_ATM } from "../core/constants";
import { Stream, CUT_FIELDS } from "../stream/stream";
import { SimError } from "../core/errors";

export interface Mixture {
  sp: Species[];
  /** where each species comes from */
  src: { kind: "d" | "c"; idx: number }[];
  z: Float64Array; // mol fractions over species (water included)
  F: number; // total mol/s
  iw: number; // index of water in sp, -1 if none
  eos: CubicEos;
  noTc: { idx: number; mol: number }[]; // discrete species without critical constants (S2): ideal gas only
}

const W_ID = IDX.H2O;
const shiftCache = new Map<string, number>();

function peneloux(eos: CubicEos, key: string, s: Species, SG: number | null): number {
  if (!SG || s.Tc < T60F * 1.02) return 0;
  const hit = shiftCache.get(key);
  if (hit !== undefined) return hit;
  const single = new CubicEos(eos.kind === "IDEAL" ? "PR" : eos.kind, [s], new Float64Array(1));
  const { Z } = single.props([1], T60F, P_ATM, "L");
  const vEos = (Z * R * T60F) / P_ATM;
  const vTrue = s.MW / 1000 / (SG * RHO_W60);
  const c = vEos - vTrue;
  shiftCache.set(key, c);
  return c;
}

export function buildMixture(s: Stream, kind: EosKind = "PR"): Mixture {
  const sp: Species[] = [];
  const src: Mixture["src"] = [];
  const mol: number[] = [];
  const noTc: Mixture["noTc"] = [];
  const sgs: (number | null)[] = [];
  const keys: string[] = [];
  for (let i = 0; i < ND; i++) {
    if (s.d[i] <= 0) continue;
    const c = COMPONENTS[i];
    const n = s.d[i] / (c.MW / 1000);
    if (c.Tc == null || c.Pc == null || c.omega == null) { noTc.push({ idx: i, mol: n }); continue; }
    sp.push({ id: c.id, Tc: c.Tc, Pc: c.Pc, omega: c.omega, MW: c.MW, hig: (T) => hIG(c, T), cpig: (T) => cpIG(c, T), vShift: 0 });
    src.push({ kind: "d", idx: i }); mol.push(n); sgs.push(c.SG60); keys.push(c.id);
  }
  for (let i = 0; i < NCUT; i++) {
    if (s.m[i] <= 0) continue;
    const H = s.hFrac(i);
    const p = cutProps(i, H);
    const n = s.m[i] / (p.MW / 1000);
    const mwk = p.MW / 1000;
    sp.push({ id: `cut${i}`, Tc: p.Tc, Pc: p.Pc, omega: p.omega, MW: p.MW,
      hig: (T) => (hfMassCut(CUT_TB_K[i], p.H) + dHMassCut(T, p.H)) * mwk, cpig: (T) => cpMassCut(T, p.H) * mwk, vShift: 0 });
    src.push({ kind: "c", idx: i }); mol.push(n); sgs.push(p.SG); keys.push(`cut${i}:${p.H}`);
  }
  const nsp = sp.length;
  const kij = new Float64Array(nsp * nsp);
  for (let a = 0; a < nsp; a++) for (let b = a + 1; b < nsp; b++) {
    let k = 0;
    const A = src[a], B = src[b];
    if (A.kind === "d" && B.kind === "d") k = kijDiscrete(sp[a].id, sp[b].id);
    else if (A.kind === "d" && B.kind === "c") k = KIJ_PSEUDO[sp[a].id]?.value ?? 0;
    else if (A.kind === "c" && B.kind === "d") k = KIJ_PSEUDO[sp[b].id]?.value ?? 0;
    kij[a * nsp + b] = k; kij[b * nsp + a] = k;
  }
  const eos = new CubicEos(kind, sp, kij);
  sp.forEach((x, i) => (x.vShift = peneloux(eos, keys[i], x, sgs[i])));
  const F = mol.reduce((a, b) => a + b, 0);
  const z = Float64Array.from(mol.map((v) => v / Math.max(F, 1e-300)));
  const iw = src.findIndex((x) => x.kind === "d" && x.idx === W_ID);
  return { sp, src, z, F, iw, eos, noTc };
}

export interface FlashResult {
  T: number; P: number;
  /** vapour mole fraction of the whole stream (water vapour included) */
  beta: number;
  V: number; L: number; Wfree: number; // mol/s
  x: Float64Array; y: Float64Array; // over species
  K: Float64Array;
  phase: Stream["phase"];
  H: number; // W, formation basis
  iterations: number;
  mix: Mixture;
}

function rr(z: ArrayLike<number>, K: ArrayLike<number>, idx: number[]): number {
  const g = (b: number) => { let s = 0; for (const i of idx) s += (z[i] * (K[i] - 1)) / (1 + b * (K[i] - 1)); return s; };
  if (g(0) <= 0) return 0;
  if (g(1) >= 0) return 1;
  return brent(g, 0, 1, 1e-14);
}

function idealK(m: Mixture, T: number, P: number): Float64Array {
  return Float64Array.from(m.sp.map((s) => psatLK(T, s.Tc, s.Pc, s.omega) / P));
}

/** PT flash with free water. kInit (optional) warm-starts the K-values. */
export function flashPT(s: Stream | Mixture, T: number, P: number, kind: EosKind = "PR", kInit?: Float64Array): FlashResult {
  const m = s instanceof Stream ? buildMixture(s, kind) : s;
  const n = m.sp.length;
  const z = m.z;
  const ow: number[] = [];
  for (let i = 0; i < n; i++) if (i !== m.iw) ow.push(i);
  const Wz = m.iw >= 0 ? z[m.iw] : 0;
  let K: Float64Array = kInit && kInit.length === n ? Float64Array.from(kInit) : Float64Array.from(m.sp.map((sp) => wilsonK(T, P, sp.Tc, sp.Pc, sp.omega)));
  const x = new Float64Array(n), y = new Float64Array(n);
  let beta = 0, Wfree = 0, it = 0;
  const psw = m.iw >= 0 ? psatWater(T) : 0;

  // pure water (or water + nothing condensable in the flash list)
  if (ow.length === 0 && m.iw >= 0) {
    const vap = T >= 647.096 || psw > P;
    x.fill(0); y.fill(0); y[m.iw] = 1;
    const res: FlashResult = { T, P, beta: vap ? 1 : 0, V: vap ? m.F : 0, L: 0, Wfree: vap ? 0 : m.F, x, y, K, phase: vap ? "V" : "W", H: 0, iterations: 0, mix: m };
    res.H = enthalpyOf(res);
    return res;
  }

  const Fo = 1 - Wz; // non-water mole fraction of feed
  const zo = new Float64Array(n);
  for (const i of ow) zo[i] = z[i] / Fo;

  for (it = 1; it <= 300; it++) {
    if (m.eos.kind === "IDEAL") K = idealK(m, T, P);
    // ---- try "no free water": water entirely in vapour (K_w -> infinity)
    let ok = false;
    if (m.iw >= 0) {
      // solve for beta (overall) with K_w huge
      const Kw = K.slice(); Kw[m.iw] = 1e12;
      beta = rr(z, Kw, Array.from({ length: n }, (_, i) => i));
      if (beta > 0) {
        const yw = Wz / beta;
        if (yw * P <= psw * 1.000001 || T >= 647) {
          ok = true; Wfree = 0;
          for (const i of ow) { x[i] = z[i] / (1 - beta + beta * K[i]); y[i] = K[i] * x[i]; }
          x[m.iw] = 0; y[m.iw] = yw;
        }
      }
      if (!ok) {
        // free water: y_w = Psat/P ; hydrocarbon RR with K' = K/(1 - y_w) on water-free basis
        const yw = Math.min(0.999999, psw / P);
        const Kp = new Float64Array(n);
        for (const i of ow) Kp[i] = K[i] / (1 - yw);
        const bp = rr(zo, Kp, ow); // water-free vapour fraction of non-water feed
        const Vp = bp * Fo; // water-free vapour moles (per mole feed)
        const V = Vp / (1 - yw);
        const wv = V * yw;
        Wfree = Math.max(0, Wz - wv);
        beta = V;
        for (const i of ow) { x[i] = zo[i] / (1 - bp + bp * Kp[i]); y[i] = bp > 0 ? Kp[i] * x[i] * (1 - yw) : 0; }
        x[m.iw] = 0; y[m.iw] = V > 0 ? yw : 0;
      }
    } else {
      beta = rr(z, K, ow);
      for (const i of ow) { x[i] = z[i] / (1 - beta + beta * K[i]); y[i] = K[i] * x[i]; }
    }
    normalize(x); normalize(y);
    if (m.eos.kind === "IDEAL") break;
    // ---- update K from fugacities. When Rachford-Rice says single phase, the other phase is represented by
    // its INCIPIENT composition (y = K z or x = z / K, normalised), never by the feed itself: using the feed for
    // both phases collapses K to 1 (trivial-solution trap).
    const xl = new Float64Array(n), yv = new Float64Array(n);
    if (beta >= 1 - 1e-12) { for (const i of ow) { xl[i] = zo[i] / K[i]; yv[i] = z[i]; } if (m.iw >= 0) yv[m.iw] = z[m.iw]; }
    else if (beta <= 1e-12) { for (const i of ow) { xl[i] = zo[i]; yv[i] = zo[i] * K[i]; } }
    else { xl.set(x); yv.set(y); }
    normalize(xl); normalize(yv);
    const pl = m.eos.props(xl, T, P, "L").lnphi;
    const pv = m.eos.props(yv, T, P, "V").lnphi;
    let maxd = 0;
    for (const i of ow) {
      const kn = Math.exp(pl[i] - pv[i]);
      maxd = Math.max(maxd, Math.abs(Math.log(kn / K[i])));
      K[i] = kn;
    }
    if (maxd < 1e-9) break;
  }
  // single phase with converged K: put the whole feed in that phase. If K collapsed to ~1 (trivial, e.g.
  // supercritical), label by the Pedersen volume criterion: liquid-like when v/b < 1.75.
  let trivial = true;
  for (const i of ow) if (Math.abs(Math.log(K[i])) > 1e-4) { trivial = false; break; }
  if (m.iw < 0 && (beta <= 1e-12 || beta >= 1 - 1e-12 || trivial)) {
    let vapourLike = beta >= 1 - 1e-12;
    if (trivial && m.eos.kind !== "IDEAL") {
      const { bm } = m.eos.mix(z, T);
      const Zv = m.eos.props(z, T, P, "V").Z, Zl = m.eos.props(z, T, P, "L").Z;
      const Zs = Math.abs(Zv - Zl) < 1e-9 ? Zv : (Zv + Zl) / 2;
      vapourLike = (Zs * R * T) / P / bm > 1.75;
    }
    beta = vapourLike ? 1 : 0;
    x.fill(0); y.fill(0);
    if (vapourLike) y.set(z); else x.set(z);
  }
  const hcLiquid = Math.max(0, 1 - beta - Wfree);
  let phase: Stream["phase"];
  const hasL = hcLiquid > 1e-10, hasV = beta > 1e-10, hasW = Wfree > 1e-10;
  phase = hasV && hasL ? (hasW ? "VLW" : "VL") : hasV ? (hasW ? "VL" : "V") : hasW ? (hasL ? "LW" : "W") : "L";
  if (!hasL) x.fill(0);
  const res: FlashResult = { T, P, beta: Math.min(1, Math.max(0, beta)), V: beta * m.F, L: hcLiquid * m.F, Wfree: Wfree * m.F, x, y, K, phase, H: 0, iterations: it, mix: m };
  res.H = enthalpyOf(res);
  return res;
}

function normalize(a: Float64Array): void { let s = 0; for (const v of a) s += v; if (s > 0) for (let i = 0; i < a.length; i++) a[i] /= s; }

function latentIdeal(sp: Species, T: number): number {
  // Clausius-Clapeyron on the Lee-Kesler vapour pressure: dHvap = R T^2 dlnPsat/dT (J/mol)
  const d = 0.01;
  const l1 = Math.log(psatLK(T - d, sp.Tc, sp.Pc, sp.omega)), l2 = Math.log(psatLK(T + d, sp.Tc, sp.Pc, sp.omega));
  return T >= sp.Tc ? 0 : Math.max(0, (R * T * T * (l2 - l1)) / (2 * d));
}

/** Total enthalpy flow (W) of a flash result, formation basis. */
export function enthalpyOf(r: FlashResult): number {
  const m = r.mix, T = r.T, P = r.P;
  let H = 0;
  const n = m.sp.length;
  const hig = m.sp.map((s) => s.hig(T));
  const tiny = 1e-10 * Math.max(1e-300, r.V + r.L + r.Wfree);
  if (r.V > tiny) {
    let s = 0; for (let i = 0; i < n; i++) s += r.y[i] * hig[i];
    const dep = m.eos.kind === "IDEAL" ? 0 : m.eos.props(r.y, T, P, "V").hdep;
    H += r.V * (s + dep);
  }
  if (r.L > tiny) {
    let s = 0; for (let i = 0; i < n; i++) s += r.x[i] * hig[i];
    let dep: number;
    if (m.eos.kind === "IDEAL") { dep = 0; for (let i = 0; i < n; i++) if (r.x[i] > 0) dep -= r.x[i] * latentIdeal(m.sp[i], T); }
    else dep = m.eos.props(r.x, T, P, "L").hdep;
    H += r.L * (s + dep);
  }
  if (r.Wfree > 0) H += r.Wfree * hLiqWater(T);
  for (const q of m.noTc) H += q.mol * hIG(COMPONENTS[q.idx], T);
  return H;
}

/**
 * Molar enthalpy of liquid water (formation basis), J/mol: ideal gas at 298.15 K minus the IAPWS latent heat
 * at 298.15 K, plus the IAPWS saturated-liquid enthalpy rise hf(T) - hf(298.15). This gives liquid water the
 * correct heat capacity (4.18 kJ/kg/K at 25 C) instead of cp_ig - dL/dT. [R-IAPWS97]
 */
const MW_W = () => COMPONENTS[W_ID].MW / 1000;
let hLiqW0: number | null = null;
export function hLiqWater(T: number): number {
  if (hLiqW0 === null) hLiqW0 = hIG(COMPONENTS[W_ID], 298.15) - latentWater(298.15) * MW_W();
  const Tc = Math.min(T, 640);
  return hLiqW0 + (hfWater(Tc) - hfWater(298.15)) * MW_W();
}

/**
 * Lever-rule combination of two flash results either side of a phase-change discontinuity (pure or
 * narrow-boiling fluids: at the saturation temperature H is not a function of T alone).
 * w = 0 gives a, w = 1 gives b; phase amounts, compositions and H combine linearly, so balances stay exact.
 */
function blendFlash(a: FlashResult, b: FlashResult, w: number): FlashResult {
  const n = a.x.length;
  const V = (1 - w) * a.V + w * b.V, L = (1 - w) * a.L + w * b.L, Wf = (1 - w) * a.Wfree + w * b.Wfree;
  const x = new Float64Array(n), y = new Float64Array(n), K = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = L > 0 ? ((1 - w) * a.L * a.x[i] + w * b.L * b.x[i]) / L : a.x[i];
    y[i] = V > 0 ? ((1 - w) * a.V * a.y[i] + w * b.V * b.y[i]) / V : b.y[i];
    K[i] = x[i] > 0 ? y[i] / x[i] : a.K[i];
  }
  const F = a.mix.F;
  const beta = F > 0 ? V / F : 0;
  const phase: Stream["phase"] = V > 0 && L > 0 ? (Wf > 0 ? "VLW" : "VL") : V > 0 ? "V" : Wf > 0 ? "LW" : "L";
  return { ...a, T: (a.T + b.T) / 2, V, L, Wfree: Wf, x, y, K, beta, phase, H: (1 - w) * a.H + w * b.H };
}

/** Flash a stream in place at (T, P): sets T, P, vf and phase; returns the result. */
export function flashStream(s: Stream, T: number, P: number, kind: EosKind = "PR"): FlashResult {
  const r = flashPT(s, T, P, kind);
  s.T = T; s.P = P; s.vf = r.beta; s.phase = r.phase;
  return r;
}

/** Enthalpy flow of a stream at its own (T, P), W. */
export function streamEnthalpy(s: Stream, kind: EosKind = "PR"): number {
  if (s.mass <= 0) return 0;
  const mix = buildMixture(s, kind);
  const r = flashPT(mix, s.T, s.P, kind);
  // a two-phase pure/narrow-boiling stream sits on an H(T) discontinuity: its stored vapour fraction
  // (set by the PH flash that produced it) selects the point on the lever rule
  if ((s.phase === "VL" || s.phase === "VLW") && Math.abs(r.beta - s.vf) > 1e-4) {
    const ra = flashPT(mix, s.T - 2e-4, s.P, kind), rb = flashPT(mix, s.T + 2e-4, s.P, kind);
    if (Math.abs(rb.beta - ra.beta) > 1e-6) {
      const w = Math.min(1, Math.max(0, (s.vf - ra.beta) / (rb.beta - ra.beta)));
      return (1 - w) * ra.H + w * rb.H;
    }
  }
  return r.H;
}

/** PH flash: find T such that H(T, P) = Htarget (W). Brent with an expanding bracket. */
export function flashPH(s: Stream, P: number, Htarget: number, kind: EosKind = "PR", Tguess = s.T): FlashResult {
  const mix = buildMixture(s, kind);
  let kWarm: Float64Array | undefined;
  const f = (T: number) => flashPT(mix, T, P, kind).H - Htarget;
  let lo = Math.max(150, Tguess - 37), hi = Tguess + 43;
  let flo = f(lo), fhi = f(hi);
  const tolH = 1e-10 * Math.max(1, Math.abs(Htarget));
  if (Math.abs(flo) <= tolH) { const r0 = flashPT(mix, lo, P, kind, kWarm); s.T = lo; s.P = P; s.vf = r0.beta; s.phase = r0.phase; return r0; }
  for (let i = 0; i < 40 && flo * fhi > 0; i++) {
    if (flo > 0) { hi = lo; fhi = flo; lo = Math.max(60, lo - 30 * (i + 1)); flo = f(lo); if (lo <= 60) break; }
    else { lo = hi; flo = fhi; hi = hi + 30 * (i + 1); fhi = f(hi); }
  }
  if (flo * fhi > 0) throw new SimError("flashPH", `cannot bracket temperature for H=${Htarget.toExponential(3)} W`);
  const T = brent(f, lo, hi, 1e-6);
  let r = flashPT(mix, T, P, kind, kWarm);
  const tolBlend = 1e-7 * Math.max(1, Math.abs(Htarget)) + 1e-3 * mix.F;
  if (Math.abs(r.H - Htarget) > tolBlend) {
    // discontinuity in H(T): pure/narrow-boiling fluid inside the two-phase region -> lever rule
    const ra = flashPT(mix, T - 2e-4, P, kind), rb = flashPT(mix, T + 2e-4, P, kind);
    const w = Math.min(1, Math.max(0, (Htarget - ra.H) / Math.max(1e-12, rb.H - ra.H)));
    r = blendFlash(ra, rb, w);
  }
  s.T = T; s.P = P; s.vf = r.beta; s.phase = r.phase;
  return r;
}

/** Temperature at which a stream is `frac` vaporised (molar, hydrocarbon + water) at pressure P. */
export function tAtVapourFraction(s: Stream, P: number, frac: number, kind: EosKind = "PR", lo = 150, hi = 1100): number {
  const mix = buildMixture(s, kind);
  let kWarm: Float64Array | undefined;
  const g = (T: number) => flashPT(mix, T, P, kind).beta - frac;
  let a = lo, b = hi;
  // coarse scan to bracket (beta is monotone in T for these mixtures)
  const steps = 24;
  let prevT = a, prevG = g(a);
  if (prevG > 0) return a;
  for (let i = 1; i <= steps; i++) {
    const t = a + ((b - a) * i) / steps;
    const gv = g(t);
    if (gv >= 0) return brent(g, prevT, t, 1e-5);
    prevT = t; prevG = gv;
  }
  return b;
}
export const bubbleT = (s: Stream, P: number, kind: EosKind = "PR") => tAtVapourFraction(s, P, 0.001, kind);
export const dewT = (s: Stream, P: number, kind: EosKind = "PR") => tAtVapourFraction(s, P, 0.999, kind);

/**
 * Split a stream according to a flash result into vapour, hydrocarbon liquid and free-water streams.
 * Cut carriers (S, N, H, ...) follow their cut's molar split, so element balances are exact.
 */
export function splitByFlash(s: Stream, r: FlashResult): { vap: Stream; liq: Stream; water: Stream } {
  const vap = new Stream(`${s.name}-V`, r.T, r.P), liq = new Stream(`${s.name}-L`, r.T, r.P), water = new Stream(`${s.name}-W`, r.T, r.P);
  const m = r.mix;
  const fracV = new Float64Array(m.sp.length);
  for (let i = 0; i < m.sp.length; i++) {
    const tot = m.z[i] * m.F;
    fracV[i] = tot > 0 ? Math.min(1, Math.max(0, (r.y[i] * r.V) / tot)) : 0;
  }
  m.src.forEach((src, i) => {
    if (src.kind === "d") {
      const md = s.d[src.idx];
      if (i === m.iw) {
        const wv = md * fracV[i];
        vap.d[src.idx] += wv; water.d[src.idx] += md - wv;
      } else { vap.d[src.idx] += md * fracV[i]; liq.d[src.idx] += md * (1 - fracV[i]); }
    } else {
      for (const k of CUT_FIELDS) { const v = s[k][src.idx]; vap[k][src.idx] += v * fracV[i]; liq[k][src.idx] += v * (1 - fracV[i]); }
    }
  });
  for (const q of m.noTc) vap.d[q.idx] += s.d[q.idx];
  liq.salt = s.salt; // salt stays with the liquid
  vap.vf = 1; vap.phase = "V"; liq.vf = 0; liq.phase = "L"; water.phase = "W";
  return { vap, liq, water };
}
