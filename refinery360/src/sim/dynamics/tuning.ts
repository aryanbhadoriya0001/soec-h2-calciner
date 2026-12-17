/**
 * Controller tuning demonstrations on a first-order-plus-dead-time (FOPDT) process
 *   G(s) = K exp(-theta s) / (tau s + 1)        or integrating   G(s) = k' exp(-theta s) / s
 *
 * Tuning rules [L]:
 *  - SIMC (Skogestad 2003, R-SKOGESTAD-2003): Kc = tau / (K (tauc + theta)), Ti = min(tau, 4 (tauc + theta)); tauc = theta default
 *    integrating: Kc = 1 / (k' (tauc + theta)), Ti = 4 (tauc + theta)
 *  - IMC-PI (Rivera, Morari & Skogestad 1986): Kc = (tau + theta/2) / (K (tauc + theta/2)), Ti = tau + theta/2
 *  - Ziegler-Nichols reaction curve (1942): Kc = 1.2 tau / (K theta), Ti = 2 theta, Td = 0.5 theta
 *  - Cohen-Coon PI (1953): Kc = (tau / (K theta)) (0.9 + theta / (12 tau)), Ti = theta (30 + 3 r) / (9 + 20 r), r = theta / tau
 * Identification from an open-loop step: Smith two-point method using t28 and t63 (R-SEBORG-2016):
 *   tau = 1.5 (t63 - t28), theta = t63 - tau
 */
import { Pid, PidTuning, responseMetrics } from "./pid";
import { Fopdt, DeadTime } from "./blocks";

export interface FopdtModel { K: number; tau: number; theta: number; integrating?: boolean }
export type Rule = "SIMC" | "IMC" | "ZN" | "CC";

/** Tuning in process units: Kc has units of (output %)/(PV unit). Convert to the dimensionless Pid gain with spans. */
export function tune(m: FopdtModel, rule: Rule, tauc = m.theta): PidTuning {
  const { K, tau, theta } = m;
  if (m.integrating) {
    const Kc = 1 / (K * (tauc + theta));
    return { Kc, Ti: 4 * (tauc + theta), Td: 0 };
  }
  switch (rule) {
    case "SIMC": return { Kc: tau / (K * (tauc + theta)), Ti: Math.min(tau, 4 * (tauc + theta)), Td: 0 };
    case "IMC": return { Kc: (tau + theta / 2) / (K * (tauc + theta / 2)), Ti: tau + theta / 2, Td: 0 };
    case "ZN": return { Kc: (1.2 * tau) / (K * theta), Ti: 2 * theta, Td: 0.5 * theta };
    case "CC": { const r = theta / tau; return { Kc: (tau / (K * theta)) * (0.9 + r / 12), Ti: (theta * (30 + 3 * r)) / (9 + 20 * r), Td: 0 }; }
  }
}

/** Smith two-point FOPDT identification from a recorded open-loop step response. */
export function identifyFopdt(t: number[], y: number[], du: number, tStep = 0): FopdtModel {
  const y0 = y[0], yf = y[y.length - 1], dy = yf - y0;
  const at = (f: number) => { for (let i = 1; i < t.length; i++) if ((y[i] - y0) / dy >= f) { const a = (y[i - 1] - y0) / dy, b = (y[i] - y0) / dy; return t[i - 1] + ((f - a) / (b - a)) * (t[i] - t[i - 1]) - tStep; } return NaN; };
  const t28 = at(0.283), t63 = at(0.632);
  const tau = 1.5 * (t63 - t28);
  return { K: dy / du, tau, theta: Math.max(0, t63 - tau) };
}

export interface LoopSimResult { t: number[]; sp: number[]; pv: number[]; op: number[]; metricsSp: ReturnType<typeof responseMetrics>; metricsDist: { iae: number; peak: number } }

/**
 * Closed-loop simulation of a PID on an FOPDT process (PV and OP in %). A setpoint step of spStep at t = 0.1 tEnd and an
 * input (load) disturbance of dStep % at t = 0.55 tEnd. Process gain K is in %PV / %OP.
 */
export function simulateLoop(m: FopdtModel, tun: PidTuning, opts: { spStep?: number; dStep?: number; tEnd?: number; h?: number; pv0?: number } = {}): LoopSimResult {
  const h = opts.h ?? Math.max(0.01, Math.min(m.tau || 1, m.theta || 1) / 20);
  const tEnd = opts.tEnd ?? 12 * (m.tau + m.theta);
  const pv0 = opts.pv0 ?? 50, spStep = opts.spStep ?? 10, dStep = opts.dStep ?? 10;
  const pid = new Pid("demo", tun, 0, 100, pv0, 50);
  pid.outLo = -1e9; pid.outHi = 1e9; // unconstrained for the tuning demo
  const proc = new Fopdt(m.K, m.tau, m.theta, h, 50, pv0);
  const integ = { y: pv0, dt: new DeadTime(m.theta, h, 50) };
  const t: number[] = [], sp: number[] = [], pv: number[] = [], op: number[] = [];
  const tSp = 0.1 * tEnd, tD = 0.55 * tEnd;
  let y = pv0, iaeD = 0, peakD = 0, ySpFinal = pv0;
  const n = Math.round(tEnd / h);
  const stride = Math.max(1, Math.round(n / 1500));
  for (let k = 0; k <= n; k++) {
    const tk = k * h;
    const r = tk >= tSp ? pv0 + spStep : pv0;
    const u = pid.step(y, h, undefined);
    pid.sp = r;
    const d = tk >= tD ? dStep : 0;
    if (m.integrating) { const ud = integ.dt.step(u + d); integ.y += h * m.K * (ud - 50); y = integ.y; }
    else y = proc.step(u + d, h);
    if (tk < tD) ySpFinal = y;
    if (tk >= tD) { iaeD += Math.abs(y - r) * h; peakD = Math.max(peakD, Math.abs(y - r)); }
    if (k % stride === 0) { t.push(tk); sp.push(r); pv.push(y); op.push(u); }
  }
  const iSp = t.findIndex((x) => x >= tSp), iD = t.findIndex((x) => x >= tD);
  const metricsSp = responseMetrics(t.slice(iSp, iD), pv.slice(iSp, iD), pv0, pv0 + spStep, tSp);
  void ySpFinal;
  return { t, sp, pv, op, metricsSp, metricsDist: { iae: iaeD, peak: peakD } };
}
