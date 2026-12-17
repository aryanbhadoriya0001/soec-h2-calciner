/**
 * Shell-and-tube heat exchanger rating (TEMA E shell, 1 shell pass, 2+ tube passes).
 *
 *  1/U = 1/U_clean + Rf_hot + Rf_cold                         (fouling resistances in series)
 *  C   = dH/dT of each stream over its expected range          (enthalpy-based effective heat capacity)
 *  NTU = U A / C_min ;  Cr = C_min / C_max
 *  eps (1-2 shell) = 2 / { 1 + Cr + sqrt(1+Cr^2) (1 + e^(-NTU sqrt(1+Cr^2))) / (1 - e^(-NTU sqrt(1+Cr^2))) }   (Kays & London)
 *  Q   = eps C_min (Th,in - Tc,in) ;  outlet T from PH flashes (phase change honoured)
 *  LMTD (counter-current) and the Bowman-Mueller-Nagle F factor are reported for teaching/checking: Q = U A F LMTD.
 *  Tube-side dP ~ dP_design (m/m_design)^1.8 (turbulent), increased by fouling layer thickness [A].
 *
 * Fouling growth (dynamic): threshold model in the form of Ebert and Panchal (R-EP-1997):
 *  dRf/dt = alpha Re^-0.66 Pr^-0.33 exp(-E/(R T_film)) - gamma tau_w
 * Constants are [A] (illustrative, chosen so fouling develops over months); see config/parameters.
 */
import { Stream } from "../stream/stream";
import { streamEnthalpy, flashPH, flashPT } from "../thermo/flash";
import { R } from "../core/constants";

export interface HxSpec {
  id: string;
  name: string;
  area: number; // m2
  Uclean: number; // W/m2/K
  RfHot: number; // m2K/W
  RfCold: number; // m2K/W
  dPdesignTube: number; // Pa at design flow
  mDesignTube: number; // kg/s
}

export function lmtdCounter(thIn: number, thOut: number, tcIn: number, tcOut: number): number {
  const d1 = thIn - tcOut, d2 = thOut - tcIn;
  if (d1 <= 0 || d2 <= 0) return NaN;
  return Math.abs(d1 - d2) < 1e-9 ? d1 : (d1 - d2) / Math.log(d1 / d2);
}

/** Bowman-Mueller-Nagle F correction for one shell pass, even tube passes. */
export function fFactor12(thIn: number, thOut: number, tcIn: number, tcOut: number): number {
  const Rr = (thIn - thOut) / Math.max(1e-9, tcOut - tcIn);
  const P = (tcOut - tcIn) / Math.max(1e-9, thIn - tcIn);
  const s = Math.sqrt(Rr * Rr + 1);
  if (Math.abs(Rr - 1) < 1e-6) {
    const num = (P * Math.SQRT2) / (1 - P);
    const den = Math.log((2 - P * (2 - Math.SQRT2)) / (2 - P * (2 + Math.SQRT2)));
    return num / den;
  }
  const num = s * Math.log((1 - P) / (1 - Rr * P));
  const den = (Rr - 1) * Math.log((2 - P * (Rr + 1 - s)) / (2 - P * (Rr + 1 + s)));
  const F = num / den;
  return Number.isFinite(F) ? Math.min(1, F) : NaN;
}

export function eps12(NTU: number, Cr: number): number {
  const s = Math.sqrt(1 + Cr * Cr);
  const e = Math.exp(-NTU * s);
  return 2 / (1 + Cr + (s * (1 + e)) / (1 - e));
}

export interface HxResult {
  hotOut: Stream; coldOut: Stream; Q: number; U: number; UA: number; NTU: number; eps: number; Cr: number;
  lmtd: number; F: number; dPtube: number;
  profile: { frac: number[]; Th: number[]; Tc: number[] };
}

/** Effective heat capacity flow dH/dT (W/K) between T1 and T2. */
function effC(s: Stream, T1: number, T2: number): number {
  const a = flashPT(s, T1, s.P).H, b = flashPT(s, T2, s.P).H;
  return Math.max(1e-6, (b - a) / (T2 - T1));
}

export function rateHx(spec: HxSpec, hot: Stream, cold: Stream): HxResult {
  const U = 1 / (1 / spec.Uclean + spec.RfHot + spec.RfCold);
  const UA = U * spec.area;
  const dT = hot.T - cold.T;
  if (dT <= 0.01 || hot.mass <= 0 || cold.mass <= 0) {
    return { hotOut: hot.clone(), coldOut: cold.clone(), Q: 0, U, UA, NTU: 0, eps: 0, Cr: 0, lmtd: NaN, F: NaN, dPtube: 0, profile: { frac: [0, 1], Th: [hot.T, hot.T], Tc: [cold.T, cold.T] } };
  }
  // first guess with C over the full range, then one refinement over the predicted range
  let Ch = effC(hot, cold.T + 0.3 * dT, hot.T), Cc = effC(cold, cold.T, cold.T + 0.7 * dT);
  let Q = 0, NTU = 0, eps = 0, Cr = 0;
  for (let k = 0; k < 2; k++) {
    const Cmin = Math.min(Ch, Cc), Cmax = Math.max(Ch, Cc);
    Cr = Cmin / Cmax; NTU = UA / Cmin; eps = eps12(NTU, Cr);
    Q = eps * Cmin * dT;
    const ThOut = hot.T - Q / Ch, TcOut = cold.T + Q / Cc;
    Ch = effC(hot, Math.min(ThOut, hot.T - 0.5), hot.T); Cc = effC(cold, cold.T, Math.max(TcOut, cold.T + 0.5));
  }
  const hotOut = hot.clone(`${spec.name} hot out`), coldOut = cold.clone(`${spec.name} cold out`);
  flashPH(hotOut, hot.P, streamEnthalpy(hot) - Q, "PR", hot.T - Q / Ch);
  flashPH(coldOut, cold.P, streamEnthalpy(cold) + Q, "PR", cold.T + Q / Cc);
  const lm = lmtdCounter(hot.T, hotOut.T, cold.T, coldOut.T);
  const F = fFactor12(hot.T, hotOut.T, cold.T, coldOut.T);
  const foulFactor = 1 + 2000 * (spec.RfHot + spec.RfCold); // [A] dP rise with deposit thickness
  const dPtube = spec.dPdesignTube * Math.pow(cold.mass / spec.mDesignTube, 1.8) * foulFactor;
  const frac = [0, 0.25, 0.5, 0.75, 1];
  return {
    hotOut, coldOut, Q, U, UA, NTU, eps, Cr, lmtd: lm, F, dPtube,
    profile: { frac, Th: frac.map((f) => hot.T - (f * Q) / Ch), Tc: frac.map((f) => coldOut.T - (f * Q) / Cc) },
  };
}

/** Ebert-Panchal-type threshold fouling rate, m2K/W per second. */
export function foulingRate(Tfilm: number, velocity: number, p: { alpha: number; E: number; gamma: number; vRef: number }): number {
  const Re = Math.max(0.1, velocity / p.vRef); // velocity ratio stands in for Re at fixed geometry/properties
  const deposition = p.alpha * Math.pow(Re, -0.66) * Math.exp(-p.E / (R * Tfilm));
  const removal = p.gamma * Math.pow(Re, 1.8); // wall shear ~ v^1.8
  return deposition - removal;
}
