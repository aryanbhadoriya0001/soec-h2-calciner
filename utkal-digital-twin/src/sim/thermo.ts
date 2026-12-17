/**
 * Water saturation properties from the Antoine equation (water, 99-374 degC range):
 *   log10(P / mmHg) = A - B / (C + T),  A = 8.14019, B = 1810.94, C = 244.485   [L, standard tables]
 * Check: T = 145 degC -> 4.13 bar abs (steam tables 4.154 bar abs, error < 1 %).
 */
const A = 8.14019;
const B = 1810.94;
const C = 244.485;
const MMHG_PER_BAR = 750.062;

/** Saturation pressure, bar abs, for T in degC. */
export function psat(tC: number): number {
  return 10 ** (A - B / (C + tC)) / MMHG_PER_BAR;
}

/** Saturation temperature, degC, for P in bar abs (> 0). */
export function tsat(pBarAbs: number): number {
  if (!(pBarAbs > 0)) throw new RangeError(`tsat: pressure must be > 0 bar abs, got ${pBarAbs}`);
  return B / (A - Math.log10(pBarAbs * MMHG_PER_BAR)) - C;
}

export const ATM = 1.013;

/** First-order lag toward a target: x + (target - x) * (1 - exp(-dt/tau)). dt and tau in the same unit. */
export function lag(x: number, target: number, dt: number, tau: number): number {
  if (tau <= 0) return target;
  return x + (target - x) * (1 - Math.exp(-dt / tau));
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
