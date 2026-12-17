/**
 * Rigorous equilibrium-stage distillation column: Wang-Henke bubble-point (BP) method
 * (Wang and Henke 1966; Seader, Henley and Roper, "Separation Process Principles", ch. 10).
 *
 *  Stage j (1 = condenser, N = reboiler), component i, K_ij from the cubic EOS:
 *    L_{j-1} x_{i,j-1} - (L_j + U_j + V_j K_ij) x_ij + V_{j+1} K_{i,j+1} x_{i,j+1} = -F_j z_ij   (tridiagonal, Thomas)
 *    T_j  from the bubble-point condition  sum_i K_ij(T_j) x_ij = 1
 *    V_{j+1} = [V_j H_j + S_j h_j - L_{j-1} h_{j-1} - F_j h_F,j] / (H_{j+1} - h_j),  S_j = sum_{m<=j} F_m - D   (energy balance)
 *  Specifications: distillate rate D and reflux ratio R. Total or partial condenser.
 *  Converged when sum (dT_j)^2 < 1e-4 N. Product flows are made exactly consistent with the feed.
 *
 * Supports discrete components (cold-end, LPG and aromatics columns). Petroleum fractions use the
 * fractionator model (processunits/fractionator.ts).
 *
 * Shortcut design (FUG): Fenske N_min, Underwood R_min, Gilliland (Molokanov form) N, Kirkbride feed stage.
 */
import { CubicEos, wilsonK, Species } from "../thermo/eos";
import { COMPONENTS, IDX, cpIG, hIG, kijDiscrete } from "../thermo/db";
import { Stream } from "../stream/stream";
import { streamEnthalpy } from "../thermo/flash";
import { thomas, brent } from "../core/numerics";
import { SimError, SimWarning } from "../core/errors";

export interface ColumnSpec {
  name: string;
  nStages: number; // including condenser (1) and reboiler (N)
  feeds: { stream: Stream; stage: number }[];
  Ptop: number; dPstage: number;
  D: number; // distillate molar flow, mol/s
  R: number; // reflux ratio L1/D
  condenser: "total" | "partial";
  maxIter?: number;
}

export interface ColumnResult {
  converged: boolean; iterations: number;
  T: number[]; P: number[]; L: number[]; V: number[];
  x: number[][]; y: number[][]; // [stage][comp]
  comps: string[];
  Qc: number; Qr: number; // W (Qc positive = heat removed)
  distillate: Stream; bottoms: Stream;
  warnings: SimWarning[];
  history: number[];
}

function species(ids: string[]): Species[] {
  return ids.map((id) => {
    const c = COMPONENTS[IDX[id]];
    if (c.Tc == null) throw new SimError("column", `component ${id} has no critical constants`);
    return { id, Tc: c.Tc, Pc: c.Pc!, omega: c.omega!, MW: c.MW, hig: (T: number) => hIG(c, T), cpig: (T: number) => cpIG(c, T), vShift: 0 };
  });
}

export function solveColumn(spec: ColumnSpec): ColumnResult {
  const N = spec.nStages;
  const warnings: SimWarning[] = [];
  // components present in any feed
  const ids = COMPONENTS.map((c) => c.id).filter((id) => spec.feeds.some((f) => f.stream.d[IDX[id]] > 0));
  if (spec.feeds.some((f) => f.stream.massCuts > 0)) throw new SimError(spec.name, "rigorous column supports discrete components only");
  const C = ids.length;
  const sp = species(ids);
  const kij = new Float64Array(C * C);
  for (let a = 0; a < C; a++) for (let b = 0; b < C; b++) if (a !== b) kij[a * C + b] = kijDiscrete(ids[a], ids[b]);
  const eos = new CubicEos("PR", sp, kij);
  const P = Array.from({ length: N }, (_, j) => spec.Ptop + j * spec.dPstage);
  // feeds per stage
  const Fj = new Array(N).fill(0);
  const fz: number[][] = Array.from({ length: N }, () => new Array(C).fill(0)); // mol/s per comp
  const hF = new Array(N).fill(0); // W
  for (const f of spec.feeds) {
    const j = f.stage - 1;
    if (j < 1 || j > N - 1) throw new SimError(spec.name, "feed stage must be between 2 and N");
    ids.forEach((id, i) => { const n = f.stream.d[IDX[id]] / (COMPONENTS[IDX[id]].MW / 1000); fz[j][i] += n; Fj[j] += n; });
    hF[j] += streamEnthalpy(f.stream);
  }
  const Ftot = Fj.reduce((a, b) => a + b, 0);
  const zTot = new Array(C).fill(0);
  fz.forEach((row) => row.forEach((v, i) => (zTot[i] += v)));
  const D = spec.D;
  if (!(D > 0 && D < Ftot)) throw new SimError(spec.name, `distillate rate ${D} must be between 0 and feed ${Ftot}`);
  const Bflow = Ftot - D;
  // ---- initial estimates: split by volatility (Wilson K at mid conditions)
  const Tmid = 0.5 * (sp.reduce((a, s) => a + s.Tc, 0) / C);
  const order = ids.map((_, i) => i).sort((a, b) => wilsonK(Tmid, P[0], sp[b].Tc, sp[b].Pc, sp[b].omega) - wilsonK(Tmid, P[0], sp[a].Tc, sp[a].Pc, sp[a].omega));
  const dEst = new Array(C).fill(0);
  let rem = D;
  for (const i of order) { const take = Math.min(rem, zTot[i]); dEst[i] = take; rem -= take; }
  const xD = dEst.map((v) => v / D), xB = zTot.map((v, i) => (v - dEst[i]) / Bflow);
  const bubble = (x: number[], Pj: number, T0: number) => {
    const f = (T: number) => { const K = kvals(x, null, T, Pj); let s = 0; for (let i = 0; i < C; i++) s += K[i] * x[i]; return Math.log(s); };
    let lo = T0 - 30, hi = T0 + 30;
    for (let k = 0; k < 30 && f(lo) > 0; k++) lo -= 25;
    for (let k = 0; k < 30 && f(hi) < 0; k++) hi += 25;
    return brent(f, Math.max(60, lo), hi, 1e-6);
  };
  // K values via EOS: liquid x, vapour y (if null: y from Wilson-normalised K x)
  function kvals(x: number[], y: number[] | null, T: number, Pj: number): number[] {
    let yy = y;
    if (!yy) {
      const Kw = sp.map((s) => wilsonK(T, Pj, s.Tc, s.Pc, s.omega));
      const t = x.map((xi, i) => xi * Kw[i]); const st = t.reduce((a, b) => a + b, 0);
      yy = t.map((v) => v / st);
    }
    let K = new Array(C).fill(1);
    for (let it = 0; it < 3; it++) {
      const pl = eos.props(x, T, Pj, "L").lnphi, pv = eos.props(yy, T, Pj, "V").lnphi;
      K = K.map((_, i) => Math.exp(pl[i] - pv[i]));
      const t = x.map((xi, i) => xi * K[i]); const st = t.reduce((a, b) => a + b, 0);
      yy = t.map((v) => v / st);
    }
    return K;
  }
  const T = new Array(N).fill(0);
  const T1 = bubble(xD, P[0], 300), TN = bubble(xB, P[N - 1], 350);
  for (let j = 0; j < N; j++) T[j] = T1 + ((TN - T1) * j) / (N - 1);
  const L = new Array(N).fill(0), V = new Array(N).fill(0);
  const total = spec.condenser === "total";
  const setFlowsCMO = () => {
    // constant molar overflow initial flows
    L[0] = spec.R * D;
    V[0] = total ? 0 : D;
    let cumF = 0;
    for (let j = 1; j < N; j++) {
      cumF += Fj[j];
      V[j] = L[0] + D; // initial: vapour constant below condenser
      L[j] = V[Math.min(j + 1, N - 1)] + cumF - D;
    }
    // fix V below feeds for q (assume saturated liquid feeds initially)
    for (let j = 1; j < N; j++) V[j] = L[0] + D;
    for (let j = 1; j < N - 1; j++) { let c = 0; for (let m = 0; m <= j; m++) c += Fj[m]; L[j] = V[j + 1] + c - D; }
    L[N - 1] = Bflow;
  };
  setFlowsCMO();
  let x: number[][] = Array.from({ length: N }, (_, j) => zTot.map((v) => v / Ftot));
  let y: number[][] = x.map((r) => r.slice());
  let K: number[][] = Array.from({ length: N }, (_, j) => kvals(x[j], null, T[j], P[j]));
  const history: number[] = [];
  let converged = false, iter = 0;
  const maxIter = spec.maxIter ?? 200;
  const Uj = (j: number) => (j === 0 && total ? D : 0);
  for (iter = 1; iter <= maxIter; iter++) {
    // ---- component balances (Thomas) -> liquid mole fractions
    const xs: number[][] = Array.from({ length: N }, () => new Array(C).fill(0));
    for (let i = 0; i < C; i++) {
      const a = new Array(N).fill(0), b = new Array(N).fill(0), c = new Array(N).fill(0), d = new Array(N).fill(0);
      for (let j = 0; j < N; j++) {
        a[j] = j > 0 ? L[j - 1] : 0;
        const Vout = j === 0 ? V[0] : V[j];
        b[j] = -(L[j] + Uj(j) + Vout * K[j][i]);
        c[j] = j < N - 1 ? V[j + 1] * K[j + 1][i] : 0;
        d[j] = -fz[j][i];
      }
      const sol = thomas(a, b, c, d);
      for (let j = 0; j < N; j++) xs[j][i] = Math.max(0, sol[j]);
    }
    x = xs.map((r) => { const s = r.reduce((p, q) => p + q, 0) || 1; return r.map((v) => v / s); });
    // ---- bubble-point temperatures
    let sse = 0;
    for (let j = 0; j < N; j++) {
      const Tn = bubble(x[j], P[j], T[j]);
      sse += (Tn - T[j]) ** 2;
      T[j] = Tn;
      K[j] = kvals(x[j], null, T[j], P[j]);
      const t = x[j].map((xi, i) => xi * K[j][i]); const st = t.reduce((p, q) => p + q, 0);
      y[j] = t.map((v) => v / st);
    }
    history.push(Math.sqrt(sse / N));
    // ---- energy balances -> vapour and liquid flows
    const hL = (j: number) => { let s = 0; for (let i = 0; i < C; i++) s += x[j][i] * sp[i].hig(T[j]); return s + eos.props(x[j], T[j], P[j], "L").hdep; };
    const hV = (j: number) => { let s = 0; for (let i = 0; i < C; i++) s += y[j][i] * sp[i].hig(T[j]); return s + eos.props(y[j], T[j], P[j], "V").hdep; };
    const hl = Array.from({ length: N }, (_, j) => hL(j)), hv = Array.from({ length: N }, (_, j) => hV(j));
    L[0] = spec.R * D; V[0] = total ? 0 : D;
    V[1] = L[0] + D;
    const S = (j: number) => { let c = 0; for (let m = 0; m <= j; m++) c += Fj[m]; return c - D; };
    for (let j = 1; j < N - 1; j++) {
      const num = V[j] * hv[j] + S(j) * hl[j] - L[j - 1] * hl[j - 1] - hF[j];
      const den = hv[j + 1] - hl[j];
      V[j + 1] = Math.max(1e-6 * Ftot, num / den);
      L[j] = V[j + 1] + S(j);
    }
    L[N - 1] = Bflow;
    if (sse < 1e-4 * N && iter > 2) { converged = true; break; }
  }
  if (!converged) warnings.push({ where: spec.name, severity: "warning", message: `column did not fully converge in ${maxIter} iterations (rms dT ${history[history.length - 1]?.toFixed(3)} K)` });
  // ---- products (exactly consistent with feed)
  const dist = new Stream(`${spec.name} distillate`, T[0], P[0]);
  const bot = new Stream(`${spec.name} bottoms`, T[N - 1], P[N - 1]);
  ids.forEach((id, i) => {
    const dMol = (total ? D * x[0][i] : D * y[0][i]);
    const dm = Math.min(zTot[i], dMol) * (COMPONENTS[IDX[id]].MW / 1000);
    const fm = zTot[i] * (COMPONENTS[IDX[id]].MW / 1000);
    dist.d[IDX[id]] = dm; bot.d[IDX[id]] = fm - dm;
  });
  // duties from the converged profile (W)
  const hLj = (j: number) => { let s = 0; for (let i = 0; i < C; i++) s += x[j][i] * sp[i].hig(T[j]); return s + eos.props(x[j], T[j], P[j], "L").hdep; };
  const hVj = (j: number) => { let s = 0; for (let i = 0; i < C; i++) s += y[j][i] * sp[i].hig(T[j]); return s + eos.props(y[j], T[j], P[j], "V").hdep; };
  const Qc = V[1] * hVj(1) - (L[0] + (total ? D : 0)) * hLj(0) - (total ? 0 : D * hVj(0));
  const hD = total ? D * hLj(0) : D * hVj(0);
  void hD;
  // reboiler duty from the overall balance on the product streams the flowsheet actually receives,
  // so the column energy balance closes exactly: Qr = H_D + H_B + Qc - H_F
  const Qr = streamEnthalpy(dist) + streamEnthalpy(bot) + Qc - hF.reduce((a, b) => a + b, 0);
  return { converged, iterations: iter, T, P, L, V, x, y, comps: ids, Qc, Qr, distillate: dist, bottoms: bot, warnings, history };
}

// ------------------------------------------------------------------------------------- FUG shortcut
export interface FugResult { Nmin: number; Rmin: number; R: number; N: number; feedStage: number; theta: number }

/**
 * Fenske-Underwood-Gilliland shortcut. alpha: relative volatilities (vs heavy key) for all components,
 * z: feed mole fractions, q: feed thermal condition, recLK = fraction of LK to distillate, recHK = fraction of HK to bottoms.
 */
export function fug(alpha: number[], z: number[], LK: number, HK: number, recLK: number, recHK: number, q: number, rFactor: number): FugResult {
  const aLK = alpha[LK] / alpha[HK];
  const Nmin = Math.log((recLK / (1 - recLK)) * (recHK / (1 - recHK))) / Math.log(aLK);
  // Underwood: sum alpha_i z_i / (alpha_i - theta) = 1 - q, theta between alpha_HK and alpha_LK
  const a = alpha.map((v) => v / alpha[HK]);
  const f = (th: number) => a.reduce((s, ai, i) => s + (ai * z[i]) / (ai - th), 0) - (1 - q);
  const theta = brent(f, 1 + 1e-9, a[LK] - 1e-9, 1e-12);
  // distillate composition from Fenske distribution of non-keys (recoveries by Fenske at Nmin)
  const dFrac = a.map((ai) => { const r = Math.pow(ai, Nmin) * ((1 - recHK) / recHK); return r / (1 + r); });
  const Dm = z.reduce((s, zi, i) => s + zi * dFrac[i], 0);
  const xd = z.map((zi, i) => (zi * dFrac[i]) / Dm);
  const Rmin = a.reduce((s, ai, i) => s + (ai * xd[i]) / (ai - theta), 0) - 1;
  const R = rFactor * Rmin;
  const X = (R - Rmin) / (R + 1);
  const Y = 1 - Math.exp(((1 + 54.4 * X) / (11 + 117.2 * X)) * ((X - 1) / Math.sqrt(X)));
  const N = (Y + Nmin) / (1 - Y);
  // Kirkbride
  const B = 1 - Dm;
  const xb = z.map((zi, i) => (zi * (1 - dFrac[i])) / B);
  const ratio = Math.pow((z[HK] / z[LK]) * (xb[LK] / xd[HK]) ** 2 * (B / Dm), 0.206);
  const feedStage = Math.round(N / (1 + ratio));
  return { Nmin, Rmin, R, N, feedStage, theta };
}
