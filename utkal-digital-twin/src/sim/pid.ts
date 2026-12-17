/**
 * Velocity-free PI controller with output clamping and conditional-integration anti-windup.
 *   u = bias + Kp * e + I,   dI/dt = Kp * e / Ti   (only while u is not saturated in the direction of e)
 * Time unit of Ti matches the dt passed to update (hours in this simulation).
 */
export interface PIState { I: number }

export function piUpdate(
  st: PIState, e: number, dt: number,
  o: { kp: number; ti: number; bias: number; lo: number; hi: number },
): number {
  const uUnclamped = o.bias + o.kp * e + st.I;
  const satHi = uUnclamped >= o.hi && e > 0;
  const satLo = uUnclamped <= o.lo && e < 0;
  if (!satHi && !satLo && o.ti > 0) st.I += (o.kp * e * dt) / o.ti;
  const u = o.bias + o.kp * e + st.I;
  return Math.min(o.hi, Math.max(o.lo, u));
}
