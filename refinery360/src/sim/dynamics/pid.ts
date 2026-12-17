/**
 * PID controller, ISA "standard" (ideal) form with practical features [L] (R-ASTROM-2006):
 *
 *   u = Kc [ (b r - y) + (1/Ti) \int e dt - Td dy_f/dt ] ,   e = r - y  (reverse acting)
 *
 * - derivative on the measurement (no derivative kick), first-order filter Td/N
 * - setpoint weighting b on the proportional term
 * - anti-windup by back-calculation with tracking time Tt (default sqrt(Ti Td), or Ti for PI)
 * - modes MAN / AUTO / CAS (remote setpoint from a master loop), bumpless transfer
 *   (the integrator is back-calculated so the output does not jump), optional PV tracking in MAN
 * - output limits and rate limit in %/s
 * - direct action flips the sign of the error (e.g., a level controller on an outlet valve)
 *
 * Controller gain Kc is dimensionless (% output per % of PV span).
 */
export type PidMode = "MAN" | "AUTO" | "CAS";

export interface PidTuning { Kc: number; Ti: number; Td: number; b?: number; N?: number }

export class Pid {
  mode: PidMode = "AUTO";
  sp: number; op: number; pvTrack = true;
  I = 0; private D = 0; private yPrev: number; private first = true;
  outLo = 0; outHi = 100; opRate = Infinity;
  /** last computed error, % of span */
  err = 0;
  constructor(public tag: string, public tuning: PidTuning, public pvLo: number, public pvHi: number, sp: number, op: number, public direct = false) {
    this.sp = sp; this.op = op; this.yPrev = sp; this.I = op; // bumpless start: integrator holds the initial output
  }
  private pct(x: number) { return (100 * (x - this.pvLo)) / (this.pvHi - this.pvLo); }

  /** Advance one step with measurement pv; rsp is the remote setpoint used in CAS mode. */
  step(pv: number, h: number, rsp?: number): number {
    const { Kc, Ti, Td } = this.tuning;
    const b = this.tuning.b ?? 1, N = this.tuning.N ?? 10;
    if (this.mode === "CAS" && rsp !== undefined) this.sp = rsp;
    const y = this.pct(pv), r = this.pct(this.sp);
    const sgn = this.direct ? -1 : 1;
    if (this.first) { this.yPrev = y; this.first = false; }
    // filtered derivative of the measurement
    const ad = Td > 0 ? Td / (Td + N * h) : 0;
    this.D = ad * this.D - (Td > 0 ? (sgn * Kc * Td * N) / (Td + N * h) : 0) * (y - this.yPrev);
    this.yPrev = y;
    const P = sgn * Kc * (b * r - y);
    this.err = sgn * (r - y);
    if (this.mode === "MAN") {
      if (this.pvTrack) this.sp = pv;
      this.I = this.op - P - this.D; // bumpless: integrator tracks the manual output
      return this.op;
    }
    const v = P + this.I + this.D;
    let u = Math.max(this.outLo, Math.min(this.outHi, v));
    if (Number.isFinite(this.opRate)) u = Math.max(this.op - this.opRate * h, Math.min(this.op + this.opRate * h, u));
    const Tt = Ti > 0 ? (Td > 0 ? Math.sqrt(Ti * Td) : Ti) : 1;
    if (Ti > 0) this.I += (Kc * h * this.err) / Ti + (h / Tt) * (u - v);
    else this.I += (h / Tt) * (u - v);
    this.op = u;
    return u;
  }
  setMode(m: PidMode) { this.mode = m; }
}

/** Step-response performance indices of a recorded closed-loop response. */
export function responseMetrics(t: number[], y: number[], y0: number, yFinal: number, tStep = 0) {
  const span = yFinal - y0;
  let overshoot = 0, tr10 = NaN, tr90 = NaN, tSettle = NaN, iae = 0, ise = 0;
  const peaks: number[] = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] < tStep) continue;
    const f = span !== 0 ? (y[i] - y0) / span : 0;
    if (Number.isNaN(tr10) && f >= 0.1) tr10 = t[i];
    if (Number.isNaN(tr90) && f >= 0.9) tr90 = t[i];
    overshoot = Math.max(overshoot, 100 * (f - 1));
    if (i > 0) { const dt = t[i] - t[i - 1]; iae += Math.abs(yFinal - y[i]) * dt; ise += (yFinal - y[i]) ** 2 * dt; }
    if (i > 0 && i < t.length - 1 && (y[i] - y[i - 1]) * (y[i + 1] - y[i]) < 0) peaks.push(Math.abs(y[i] - yFinal));
  }
  for (let i = t.length - 1; i >= 0; i--) {
    if (span !== 0 && Math.abs(y[i] - yFinal) > 0.02 * Math.abs(span)) { tSettle = (i < t.length - 1 ? t[i + 1] : t[i]) - tStep; break; }
  }
  if (Number.isNaN(tSettle)) tSettle = 0;
  const decay = peaks.length >= 3 && peaks[0] > 0 ? peaks[2] / peaks[0] : 0; // same-direction peaks
  return { overshoot: Math.max(0, overshoot), riseTime: tr90 - tr10, settlingTime: tSettle, iae, ise, decayRatio: decay };
}
