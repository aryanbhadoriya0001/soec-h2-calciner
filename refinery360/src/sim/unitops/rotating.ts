/**
 * Pumps and compressors.
 *
 * Centrifugal pump (per pump, at speed ratio s and wear factor w):
 *   H(Q) = w s^2 H0 [1 - (Q / (s Qmax))^2]                  quadratic head curve, affinity laws  Q ~ s, H ~ s^2
 *   eta(Q) = eta_BEP [1 - c ((Q - s Q_BEP)/(s Q_BEP))^2] * w_eta
 *   system:  H_sys(Q) = H_static + k Q^2  ;  operating point = intersection (closed form)
 *   P_shaft = rho g Q H / eta ;  NPSHa = (P_suct - P_vap)/(rho g) + z_s ;  NPSHr ~ NPSHr_BEP (Q/Q_BEP)^2   [A]
 *
 * Centrifugal compressor stage (polytropic):
 *   (n-1)/n = (k-1)/(k eta_p) ;  T2 = T1 (P2/P1)^((n-1)/n)
 *   H_p = Z R T1/MW * n/(n-1) [ (P2/P1)^((n-1)/n) - 1 ]   (J/kg) ;  P_gas = m H_p / eta_p ;  P_shaft = P_gas / eta_mech
 *   Head curve H_p(Q) = H_p0 [1 - a (Q/Q_d - 1)^2 ...] with surge at Q_surge  [A]
 */
import { R } from "../core/constants";
import { SimError } from "../core/errors";

const G = 9.80665;

export interface PumpSpec { H0: number; Qmax: number; QBEP: number; etaBEP: number; npshrBEP: number; etaCurvature: number }
export interface PumpState { speed: number; wear: number; etaWear: number }

export function pumpHead(spec: PumpSpec, st: PumpState, Q: number): number {
  const s = st.speed;
  return st.wear * s * s * spec.H0 * (1 - (Q / (s * spec.Qmax)) ** 2);
}
export function pumpEta(spec: PumpSpec, st: PumpState, Q: number): number {
  const qb = st.speed * spec.QBEP;
  return Math.max(0.05, spec.etaBEP * (1 - spec.etaCurvature * ((Q - qb) / qb) ** 2) * st.etaWear);
}

/** Operating point of a pump against H_sys = Hs + k Q^2 (closed-form quadratic). */
export function pumpOperatingPoint(spec: PumpSpec, st: PumpState, Hstatic: number, kSys: number) {
  const s = st.speed;
  const a = st.wear * s * s * spec.H0;
  // a (1 - Q^2/(s Qmax)^2) = Hs + k Q^2  ->  Q^2 (k + a/(s Qmax)^2) = a - Hs
  const denom = kSys + a / (s * spec.Qmax) ** 2;
  const Q = a > Hstatic ? Math.sqrt((a - Hstatic) / denom) : 0;
  return { Q, H: Hstatic + kSys * Q * Q, eta: pumpEta(spec, st, Q) };
}

export function pumpPower(rho: number, Q: number, H: number, eta: number): number {
  return (rho * G * Q * H) / Math.max(0.05, eta);
}

export function npsh(Psuct: number, Pvap: number, rho: number, zSuction: number): number {
  return (Psuct - Pvap) / (rho * G) + zSuction;
}
export function npshRequired(spec: PumpSpec, st: PumpState, Q: number): number {
  return spec.npshrBEP * Math.max(0.3, (Q / (st.speed * spec.QBEP)) ** 2);
}

/** Curves for plotting (head, efficiency, NPSHr vs Q, plus system curve). */
export function pumpCurves(spec: PumpSpec, st: PumpState, Hstatic: number, kSys: number, n = 25) {
  const Qs = Array.from({ length: n }, (_, i) => (i / (n - 1)) * spec.Qmax * st.speed);
  return {
    Q: Qs,
    H: Qs.map((q) => Math.max(0, pumpHead(spec, st, q))),
    eta: Qs.map((q) => pumpEta(spec, st, q)),
    npshr: Qs.map((q) => npshRequired(spec, st, q)),
    Hsys: Qs.map((q) => Hstatic + kSys * q * q),
  };
}

export interface CompressorResult { T2: number; head: number; powerGas: number; powerShaft: number; n: number; ratio: number }

/** Polytropic compression of a gas with mean MW (g/mol), k = cp/cv, Z, from (T1,P1) to P2. */
export function polytropic(m: number, MW: number, k: number, Z: number, T1: number, P1: number, P2: number, etaP: number, etaMech = 0.98): CompressorResult {
  if (P2 < P1) throw new SimError("compressor", "discharge pressure below suction");
  const r = P2 / P1;
  const sig = (k - 1) / (k * etaP); // (n-1)/n
  const T2 = T1 * Math.pow(r, sig);
  const head = (Z * (R / (MW / 1000)) * T1 / sig) * (Math.pow(r, sig) - 1); // polytropic head J/kg
  const powerGas = (m * head) / etaP;
  return { T2, head, powerGas, powerShaft: powerGas / etaMech, n: 1 / (1 - sig), ratio: r };
}

/** Multi-stage compression with intercooling back to Tic; equal pressure ratio per stage. */
export function multiStage(m: number, MW: number, k: number, Z: number, T1: number, P1: number, P2: number, stages: number, etaP: number, Tic: number) {
  const r = Math.pow(P2 / P1, 1 / stages);
  let T = T1, P = P1, power = 0, cooling = 0;
  const cp = (k / (k - 1)) * (R / (MW / 1000)); // J/kg/K ideal gas
  const st: CompressorResult[] = [];
  for (let i = 0; i < stages; i++) {
    const c = polytropic(m, MW, k, Z, T, P, P * r, etaP);
    st.push(c);
    power += c.powerShaft;
    P *= r;
    T = c.T2;
    if (i < stages - 1 || Tic > 0) { cooling += m * cp * Math.max(0, T - Tic); T = Math.min(T, Tic); }
  }
  return { power, cooling, stages: st, ratioPerStage: r, Tout: T };
}

/** Compressor performance map (normalised): head and efficiency vs flow, with surge and degradation. */
export function compressorMap(Qd: number, Hd: number, etaD: number, degradation = 1) {
  const surge = 0.65 * Qd, choke = 1.25 * Qd;
  const head = (Q: number) => degradation * Hd * (1.12 - 0.12 * (Q / Qd) ** 2 - 0.0 * (Q / Qd));
  const eta = (Q: number) => etaD * degradation ** 0.5 * (1 - 0.6 * (Q / Qd - 1) ** 2);
  return { surge, choke, head, eta };
}
