/**
 * Numerical methods used by every engine module. All are textbook algorithms, tested in tests/numerics.test.ts.
 *  - brent: Brent (1973) bracketed root finder
 *  - cubicRoots: real roots of a monic cubic (Cardano / trigonometric form)
 *  - rk4Step, dopri5: explicit Runge-Kutta 4 and Dormand-Prince 5(4) with step control (R-DP-1980)
 *  - luSolve: dense Gaussian elimination with partial pivoting
 *  - thomas: tridiagonal solver
 *  - simplexMax: bounded LP by the two-phase simplex method (Dantzig), dense tableau
 */
import { SimError } from "./errors";

export function brent(f: (x: number) => number, a: number, b: number, tol = 1e-10, maxIter = 200): number {
  let fa = f(a);
  let fb = f(b);
  if (fa === 0) return a;
  if (fb === 0) return b;
  if (fa * fb > 0) throw new SimError("brent", `root not bracketed: f(${a})=${fa}, f(${b})=${fb}`);
  let c = a, fc = fa, d = b - a, e = d;
  for (let i = 0; i < maxIter; i++) {
    if (fb * fc > 0) { c = a; fc = fa; d = b - a; e = d; }
    if (Math.abs(fc) < Math.abs(fb)) { a = b; b = c; c = a; fa = fb; fb = fc; fc = fa; }
    const tol1 = 2 * Number.EPSILON * Math.abs(b) + 0.5 * tol;
    const xm = 0.5 * (c - b);
    if (Math.abs(xm) <= tol1 || fb === 0) return b;
    if (Math.abs(e) >= tol1 && Math.abs(fa) > Math.abs(fb)) {
      const s = fb / fa;
      let p: number, q: number;
      if (a === c) { p = 2 * xm * s; q = 1 - s; } else {
        const qq = fa / fc, r = fb / fc;
        p = s * (2 * xm * qq * (qq - r) - (b - a) * (r - 1));
        q = (qq - 1) * (r - 1) * (s - 1);
      }
      if (p > 0) q = -q;
      p = Math.abs(p);
      if (2 * p < Math.min(3 * xm * q - Math.abs(tol1 * q), Math.abs(e * q))) { e = d; d = p / q; } else { d = xm; e = d; }
    } else { d = xm; e = d; }
    a = b; fa = fb;
    b += Math.abs(d) > tol1 ? d : (xm > 0 ? tol1 : -tol1);
    fb = f(b);
  }
  return b;
}

/** Expand [a,b] outward until f changes sign (for monotone functions with unknown bracket). */
export function bracketRoot(f: (x: number) => number, a: number, b: number, grow = 1.6, maxIter = 60): [number, number] {
  let fa = f(a), fb = f(b);
  for (let i = 0; i < maxIter && fa * fb > 0; i++) {
    if (Math.abs(fa) < Math.abs(fb)) { a += grow * (a - b); fa = f(a); } else { b += grow * (b - a); fb = f(b); }
  }
  if (fa * fb > 0) throw new SimError("bracketRoot", "could not bracket root");
  return [Math.min(a, b), Math.max(a, b)];
}

/** Real roots of z^3 + a2 z^2 + a1 z + a0 = 0, sorted ascending. */
export function cubicRoots(a2: number, a1: number, a0: number): number[] {
  const q = (3 * a1 - a2 * a2) / 9;
  const r = (9 * a2 * a1 - 27 * a0 - 2 * a2 * a2 * a2) / 54;
  const disc = q * q * q + r * r;
  const shift = -a2 / 3;
  if (disc > 0) {
    const s = Math.cbrt(r + Math.sqrt(disc));
    const t = Math.cbrt(r - Math.sqrt(disc));
    return [s + t + shift];
  }
  if (q === 0) return [shift];
  const theta = Math.acos(Math.max(-1, Math.min(1, r / Math.sqrt(-q * q * q))));
  const m = 2 * Math.sqrt(-q);
  const roots = [m * Math.cos(theta / 3) + shift, m * Math.cos((theta + 2 * Math.PI) / 3) + shift, m * Math.cos((theta + 4 * Math.PI) / 3) + shift];
  return roots.sort((x, y) => x - y);
}

export type Deriv = (t: number, y: Float64Array) => Float64Array;

export function rk4Step(f: Deriv, t: number, y: Float64Array, h: number): Float64Array {
  const n = y.length;
  const k1 = f(t, y);
  const y2 = new Float64Array(n); for (let i = 0; i < n; i++) y2[i] = y[i] + 0.5 * h * k1[i];
  const k2 = f(t + 0.5 * h, y2);
  const y3 = new Float64Array(n); for (let i = 0; i < n; i++) y3[i] = y[i] + 0.5 * h * k2[i];
  const k3 = f(t + 0.5 * h, y3);
  const y4 = new Float64Array(n); for (let i = 0; i < n; i++) y4[i] = y[i] + h * k3[i];
  const k4 = f(t + h, y4);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = y[i] + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  return out;
}

export interface OdeResult { t: number[]; y: Float64Array[]; nSteps: number; nRejected: number }

/** Dormand-Prince 5(4) adaptive integrator. Returns the accepted steps (dense enough for plotting profiles). */
export function dopri5(f: Deriv, t0: number, y0: Float64Array, t1: number, opts: { rtol?: number; atol?: number; h0?: number; maxSteps?: number } = {}): OdeResult {
  const rtol = opts.rtol ?? 1e-6, atol = opts.atol ?? 1e-9, maxSteps = opts.maxSteps ?? 20000;
  const c2 = 1 / 5, c3 = 3 / 10, c4 = 4 / 5, c5 = 8 / 9;
  const a21 = 1 / 5;
  const a31 = 3 / 40, a32 = 9 / 40;
  const a41 = 44 / 45, a42 = -56 / 15, a43 = 32 / 9;
  const a51 = 19372 / 6561, a52 = -25360 / 2187, a53 = 64448 / 6561, a54 = -212 / 729;
  const a61 = 9017 / 3168, a62 = -355 / 33, a63 = 46732 / 5247, a64 = 49 / 176, a65 = -5103 / 18656;
  const b1 = 35 / 384, b3 = 500 / 1113, b4 = 125 / 192, b5 = -2187 / 6784, b6 = 11 / 84;
  const e1 = 71 / 57600, e3 = -71 / 16695, e4 = 71 / 1920, e5 = -17253 / 339200, e6 = 22 / 525, e7 = -1 / 40;
  const n = y0.length;
  let t = t0, y = Float64Array.from(y0);
  let h = opts.h0 ?? (t1 - t0) / 100;
  const ts = [t], ys = [Float64Array.from(y)];
  let k1 = f(t, y);
  let steps = 0, rejected = 0;
  const tmp = new Float64Array(n);
  const stage = (coef: number[], ks: Float64Array[]) => {
    for (let i = 0; i < n; i++) { let s = y[i]; for (let j = 0; j < coef.length; j++) s += h * coef[j] * ks[j][i]; tmp[i] = s; }
    return Float64Array.from(tmp);
  };
  while (t < t1 - 1e-15 * Math.abs(t1)) {
    if (steps++ > maxSteps) throw new SimError("dopri5", "too many steps (stiff problem or bad scaling)");
    if (t + h > t1) h = t1 - t;
    const k2 = f(t + c2 * h, stage([a21], [k1]));
    const k3 = f(t + c3 * h, stage([a31, a32], [k1, k2]));
    const k4 = f(t + c4 * h, stage([a41, a42, a43], [k1, k2, k3]));
    const k5 = f(t + c5 * h, stage([a51, a52, a53, a54], [k1, k2, k3, k4]));
    const k6 = f(t + h, stage([a61, a62, a63, a64, a65], [k1, k2, k3, k4, k5]));
    const ynew = stage([b1, 0, b3, b4, b5, b6], [k1, k2, k3, k4, k5, k6]);
    const k7 = f(t + h, ynew);
    let err = 0;
    for (let i = 0; i < n; i++) {
      const ei = h * (e1 * k1[i] + e3 * k3[i] + e4 * k4[i] + e5 * k5[i] + e6 * k6[i] + e7 * k7[i]);
      const sc = atol + rtol * Math.max(Math.abs(y[i]), Math.abs(ynew[i]));
      err += (ei / sc) ** 2;
    }
    err = Math.sqrt(err / n);
    if (err <= 1 || h < 1e-14) {
      t += h; y = ynew; k1 = k7;
      ts.push(t); ys.push(Float64Array.from(y));
    } else rejected++;
    const fac = err === 0 ? 5 : Math.min(5, Math.max(0.2, 0.9 * Math.pow(err, -0.2)));
    h *= fac;
  }
  return { t: ts, y: ys, nSteps: steps, nRejected: rejected };
}

/** Solve A x = b (A is n x n, row-major array of arrays). Partial pivoting. A and b are copied. */
export function luSolve(Ain: number[][], bin: number[]): number[] {
  const n = bin.length;
  const A = Ain.map((r) => r.slice());
  const b = bin.slice();
  for (let k = 0; k < n; k++) {
    let p = k, max = Math.abs(A[k][k]);
    for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > max) { max = Math.abs(A[i][k]); p = i; }
    if (max < 1e-300) throw new SimError("luSolve", "singular matrix");
    if (p !== k) { [A[k], A[p]] = [A[p], A[k]]; [b[k], b[p]] = [b[p], b[k]]; }
    for (let i = k + 1; i < n; i++) {
      const m = A[i][k] / A[k][k];
      if (m === 0) continue;
      for (let j = k; j < n; j++) A[i][j] -= m * A[k][j];
      b[i] -= m * b[k];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j];
    x[i] = s / A[i][i];
  }
  return x;
}

/** Tridiagonal solve: a (sub), b (diag), c (super), d (rhs). a[0] and c[n-1] unused. */
export function thomas(a: number[], b: number[], c: number[], d: number[]): number[] {
  const n = d.length;
  const cp = new Array(n), dp = new Array(n), x = new Array(n);
  cp[0] = c[0] / b[0]; dp[0] = d[0] / b[0];
  for (let i = 1; i < n; i++) {
    const m = b[i] - a[i] * cp[i - 1];
    cp[i] = i < n - 1 ? c[i] / m : 0;
    dp[i] = (d[i] - a[i] * dp[i - 1]) / m;
  }
  x[n - 1] = dp[n - 1];
  for (let i = n - 2; i >= 0; i--) x[i] = dp[i] - cp[i] * x[i + 1];
  return x;
}

export function interp1(xs: ArrayLike<number>, ys: ArrayLike<number>, x: number): number {
  const n = xs.length;
  if (x <= xs[0]) return ys[0] + ((ys[1] - ys[0]) / (xs[1] - xs[0])) * (x - xs[0]);
  if (x >= xs[n - 1]) return ys[n - 1] + ((ys[n - 1] - ys[n - 2]) / (xs[n - 1] - xs[n - 2])) * (x - xs[n - 1]);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] > x) hi = mid; else lo = mid; }
  const f = (x - xs[lo]) / (xs[hi] - xs[lo]);
  return ys[lo] + f * (ys[hi] - ys[lo]);
}

export const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
export const sum = (a: ArrayLike<number>) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };

/** Seeded PRNG (mulberry32), so every stochastic analysis is reproducible from its seed. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Latin hypercube sample of n points in [0,1]^d. */
export function latinHypercube(n: number, d: number, seed = 1): number[][] {
  const r = rng(seed);
  const pts = Array.from({ length: n }, () => new Array(d).fill(0));
  for (let j = 0; j < d; j++) {
    const perm = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) { const k = Math.floor(r() * (i + 1)); [perm[i], perm[k]] = [perm[k], perm[i]]; }
    for (let i = 0; i < n; i++) pts[i][j] = (perm[i] + r()) / n;
  }
  return pts;
}

// ------------------------------------------------------------------------------------------- LP
export interface LPProblem {
  /** maximise c.x subject to A_ub x <= b_ub, A_eq x = b_eq, lo <= x <= hi */
  c: number[];
  Aub?: number[][]; bub?: number[];
  Aeq?: number[][]; beq?: number[];
  lo?: number[]; hi?: number[];
  names?: string[];
}
export interface LPResult { status: "optimal" | "infeasible" | "unbounded"; x: number[]; objective: number; duals?: number[]; iterations: number }

/**
 * Two-phase dense simplex (Bland's rule for anti-cycling). Bounds are handled by substitution x = lo + x'
 * and upper bounds as extra <= rows. Suitable for the small planning LPs in this project (tens of variables).
 * Returns shadow prices (duals) of the <= rows when optimal.
 */
export function simplexMax(p: LPProblem): LPResult {
  const n = p.c.length;
  const lo = p.lo ?? new Array(n).fill(0);
  const hi = p.hi ?? new Array(n).fill(Infinity);
  const rows: { a: number[]; b: number; type: "le" | "eq" }[] = [];
  (p.Aub ?? []).forEach((a, i) => rows.push({ a: a.slice(), b: p.bub![i] - dot(a, lo), type: "le" }));
  const nUbUser = rows.length;
  (p.Aeq ?? []).forEach((a, i) => rows.push({ a: a.slice(), b: p.beq![i] - dot(a, lo), type: "eq" }));
  for (let j = 0; j < n; j++) if (Number.isFinite(hi[j])) { const a = new Array(n).fill(0); a[j] = 1; rows.push({ a, b: hi[j] - lo[j], type: "le" }); }
  // make rhs non-negative
  const sign = rows.map((r) => (r.b < 0 ? -1 : 1));
  const m = rows.length;
  // columns: x (n), slack/surplus for le rows (m), artificial (m)
  const nCols = n + m + m;
  const T: number[][] = [];
  const basis: number[] = [];
  for (let i = 0; i < m; i++) {
    const row = new Array(nCols + 1).fill(0);
    const s = sign[i];
    for (let j = 0; j < n; j++) row[j] = s * rows[i].a[j];
    if (rows[i].type === "le") row[n + i] = s; // slack (+1) or surplus (-1 after sign flip)
    row[n + m + i] = 1; // artificial
    row[nCols] = s * rows[i].b;
    T.push(row);
    basis.push(n + m + i);
  }
  let iterations = 0;
  const pivot = (r: number, c: number) => {
    const pv = T[r][c];
    for (let j = 0; j <= nCols; j++) T[r][j] /= pv;
    for (let i = 0; i < T.length; i++) if (i !== r && T[i][c] !== 0) {
      const f = T[i][c];
      for (let j = 0; j <= nCols; j++) T[i][j] -= f * T[r][j];
    }
    basis[r] = c;
  };
  const runPhase = (obj: number[], allowed: (j: number) => boolean): "optimal" | "unbounded" => {
    // obj: coefficients to MAXIMISE over columns
    for (let guard = 0; guard < 5000; guard++) {
      iterations++;
      // reduced costs
      let enter = -1;
      for (let j = 0; j < nCols; j++) {
        if (!allowed(j) || basis.includes(j)) continue;
        let rc = obj[j];
        for (let i = 0; i < m; i++) rc -= obj[basis[i]] * T[i][j];
        if (rc > 1e-10) { enter = j; break; } // Bland: first improving column
      }
      if (enter < 0) return "optimal";
      let leave = -1, best = Infinity;
      for (let i = 0; i < m; i++) if (T[i][enter] > 1e-12) {
        const ratio = T[i][nCols] / T[i][enter];
        if (ratio < best - 1e-12 || (Math.abs(ratio - best) <= 1e-12 && basis[i] < basis[leave])) { best = ratio; leave = i; }
      }
      if (leave < 0) return "unbounded";
      pivot(leave, enter);
    }
    throw new SimError("simplex", "iteration limit");
  };
  // phase 1: minimise sum of artificials = maximise -sum
  const obj1 = new Array(nCols).fill(0);
  for (let i = 0; i < m; i++) obj1[n + m + i] = -1;
  runPhase(obj1, () => true);
  const infeas = basis.reduce((s, bj, i) => s + (bj >= n + m ? T[i][nCols] : 0), 0);
  if (infeas > 1e-7) return { status: "infeasible", x: lo.slice(), objective: NaN, iterations };
  // drive remaining artificials out of the basis where possible
  for (let i = 0; i < m; i++) if (basis[i] >= n + m) {
    for (let j = 0; j < n + m; j++) if (Math.abs(T[i][j]) > 1e-9 && !basis.includes(j)) { pivot(i, j); break; }
  }
  const obj2 = new Array(nCols).fill(0);
  for (let j = 0; j < n; j++) obj2[j] = p.c[j];
  const st = runPhase(obj2, (j) => j < n + m);
  if (st === "unbounded") return { status: "unbounded", x: lo.slice(), objective: Infinity, iterations };
  const x = lo.slice();
  for (let i = 0; i < m; i++) if (basis[i] < n) x[basis[i]] += T[i][nCols];
  // duals of user <= rows: y_i = c_B B^-1 e_i, read from slack columns
  const duals: number[] = [];
  for (let i = 0; i < nUbUser; i++) {
    let y = 0;
    for (let k = 0; k < m; k++) y += obj2[basis[k]] * T[k][n + i];
    duals.push(sign[i] * y);
  }
  return { status: "optimal", x, objective: dot(p.c, x), duals, iterations };
}

export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

/**
 * Wegstein acceleration for x = g(x) (vector). q bounded in [qmin, qmax] (Wegstein 1958).
 * Returns the converged x and the iteration log.
 */
export function wegstein(g: (x: number[]) => number[], x0: number[], opts: { tol?: number; maxIter?: number; qmin?: number; qmax?: number } = {}): { x: number[]; iterations: number; history: number[]; converged: boolean } {
  const tol = opts.tol ?? 1e-8, maxIter = opts.maxIter ?? 100, qmin = opts.qmin ?? -5, qmax = opts.qmax ?? 0.5;
  let x = x0.slice();
  let gx = g(x);
  const history: number[] = [];
  let xPrev = x, gPrev = gx;
  x = gx.slice();
  for (let it = 1; it <= maxIter; it++) {
    gx = g(x);
    const err = Math.max(...x.map((xi, i) => Math.abs(gx[i] - xi) / Math.max(1e-6, Math.abs(xi))));
    history.push(err);
    if (err < tol) return { x: gx, iterations: it, history, converged: true };
    const xNew = x.map((xi, i) => {
      const dx = xi - xPrev[i];
      if (Math.abs(dx) < 1e-14) return gx[i];
      const s = (gx[i] - gPrev[i]) / dx;
      let q = s / (s - 1);
      if (!Number.isFinite(q)) q = 0;
      q = clamp(q, qmin, qmax);
      return q * xi + (1 - q) * gx[i];
    });
    xPrev = x; gPrev = gx; x = xNew;
  }
  return { x, iterations: maxIter, history, converged: false };
}
