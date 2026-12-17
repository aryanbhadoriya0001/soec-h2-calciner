/**
 * Dynamic building blocks for the training simulator (fixed time step h, SI time in s).
 *
 *  Lag        y_{k+1} = a y_k + (1 - a) x_k,  a = exp(-h/tau)      (exact ZOH discretisation of tau y' = x - y)
 *  DeadTime   y(t) = x(t - theta)                                  (ring buffer, theta rounded to h)
 *  Integrator y' = k x                                              (explicit Euler; used for levels/inventories)
 *  Valve      stroke-rate limit, inherent characteristic (linear / equal-percentage), stiction (deadband S
 *             + slip J, after Choudhury et al. 2005, R-CHOUDHURY-2005), stuck / fail-open / fail-closed faults
 *  Sensor     first-order lag, Gaussian noise (seeded), faults: frozen, bias, drift, fail-high, fail-low,
 *             out-of-range "bad PV" flag
 *
 * These are generic textbook elements [L] (R-SEBORG-2016). Parameters are illustrative [A].
 */
import { rng } from "../core/numerics";

export class Lag {
  y: number;
  constructor(public tau: number, y0: number) { this.y = y0; }
  step(x: number, h: number): number {
    if (this.tau <= 0) { this.y = x; return x; }
    const a = Math.exp(-h / this.tau);
    this.y = a * this.y + (1 - a) * x;
    return this.y;
  }
}

export class DeadTime {
  private buf: number[]; private i = 0;
  constructor(public theta: number, h: number, y0: number) {
    const n = Math.max(1, Math.round(theta / h));
    this.buf = new Array(n).fill(y0);
  }
  step(x: number): number {
    const y = this.buf[this.i];
    this.buf[this.i] = x;
    this.i = (this.i + 1) % this.buf.length;
    return y;
  }
  reset(y0: number) { this.buf.fill(y0); }
}

/** First-order-plus-dead-time element in absolute units: y = y0 + K (u - u0) through lag tau and delay theta. */
export class Fopdt {
  private lag: Lag; private dt: DeadTime;
  constructor(public K: number, public tau: number, public theta: number, h: number, public u0: number, public y0: number) {
    this.lag = new Lag(tau, y0); this.dt = new DeadTime(theta, h, u0);
  }
  step(u: number, h: number): number { const ud = this.dt.step(u); return this.lag.step(this.y0 + this.K * (ud - this.u0), h); }
  get y() { return this.lag.y; }
}

export type ValveChar = "linear" | "equal%";
export type ValveFault = "none" | "stuck" | "failOpen" | "failClosed" | "stiction";

export interface ValveSpec { char: ValveChar; strokeTime: number; R?: number; failAction: "open" | "closed"; S?: number; J?: number }

/** Control valve: input = controller output (%, 0-100), output = stem position (%) and flow fraction (0-1). */
export class Valve {
  pos: number; fault: ValveFault = "none";
  private stickPos: number; private stuckAt: number;
  constructor(public spec: ValveSpec, pos0: number) { this.pos = pos0; this.stickPos = pos0; this.stuckAt = pos0; }
  setFault(f: ValveFault) { this.fault = f; this.stuckAt = this.pos; this.stickPos = this.pos; }
  step(demand: number, h: number): number {
    const d = Math.max(0, Math.min(100, demand));
    let target = d;
    switch (this.fault) {
      case "stuck": target = this.stuckAt; break;
      case "failOpen": target = 100; break;
      case "failClosed": target = 0; break;
      case "stiction": {
        // stem moves only when the demand has moved more than S (deadband + stickband) from the last stick point,
        // then jumps by the excess plus the slip J
        const S = this.spec.S ?? 4, J = this.spec.J ?? 2;
        if (Math.abs(d - this.stickPos) > S) {
          const dir = Math.sign(d - this.stickPos);
          target = Math.max(0, Math.min(100, d - dir * (S - J)));
          this.stickPos = target;
        } else target = this.pos;
        break;
      }
    }
    const maxMove = (100 * h) / Math.max(1e-6, this.spec.strokeTime);
    this.pos += Math.max(-maxMove, Math.min(maxMove, target - this.pos));
    return this.pos;
  }
  /** Inherent flow characteristic f(x), x = position / 100. Equal-percentage: f = R^(x-1). */
  flowFraction(): number {
    const x = this.pos / 100;
    if (this.spec.char === "linear") return x;
    const R = this.spec.R ?? 50;
    return x <= 0 ? 0 : Math.pow(R, x - 1);
  }
}

export type SensorFault = "none" | "frozen" | "bias" | "drift" | "failHigh" | "failLow";

export class Sensor {
  pv: number; fault: SensorFault = "none"; faultArg = 0; bad = false;
  private lag: Lag; private rand: () => number; private frozenAt = 0; private driftAcc = 0;
  constructor(public tag: string, public lrv: number, public urv: number, tau: number, public noise: number, x0: number, seed = 7) {
    this.lag = new Lag(tau, x0); this.pv = x0; this.rand = rng(seed);
  }
  setFault(f: SensorFault, arg = 0) { this.fault = f; this.faultArg = arg; this.frozenAt = this.pv; this.driftAcc = 0; }
  private gauss() { const u = Math.max(1e-12, this.rand()), v = this.rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  step(x: number, h: number): number {
    const meas = this.lag.step(x, h) + this.noise * (this.urv - this.lrv) * this.gauss();
    let pv = meas;
    switch (this.fault) {
      case "frozen": pv = this.frozenAt; break;
      case "bias": pv = meas + this.faultArg; break;
      case "drift": this.driftAcc += this.faultArg * h; pv = meas + this.driftAcc; break;
      case "failHigh": pv = this.urv + 0.06 * (this.urv - this.lrv); break;
      case "failLow": pv = this.lrv - 0.06 * (this.urv - this.lrv); break;
    }
    // transmitters saturate a little beyond range (NAMUR-style 3.8-20.5 mA); outside -> bad quality
    const span = this.urv - this.lrv;
    this.bad = pv > this.urv + 0.05 * span || pv < this.lrv - 0.05 * span;
    this.pv = Math.max(this.lrv - 0.0125 * span, Math.min(this.urv + 0.03125 * span, pv));
    return this.pv;
  }
  /** True process value before the transmitter (used for "what the plant really did" in debriefs). */
  get truth() { return this.lag.y; }
}

/** Rate limiter (e.g., furnace firing or SMR load ramp limits). */
export class RateLimit {
  constructor(public y: number, public upPerS: number, public downPerS = upPerS) {}
  step(x: number, h: number) { const d = x - this.y; this.y += Math.max(-this.downPerS * h, Math.min(this.upPerS * h, d)); return this.y; }
}
