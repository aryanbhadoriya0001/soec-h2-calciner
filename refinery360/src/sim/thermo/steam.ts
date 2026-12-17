/**
 * Water and steam properties from IAPWS-IF97 tables (generated from `chemicals.iapws`, R-IAPWS97).
 * Enthalpy reference: IAPWS (saturated liquid at the triple point). Used by the utilities engine
 * (steam headers, boilers, turbines, cooling water) and for the free-water phase in flashes.
 * Check values in data: hf(100 C) = 419.10 kJ/kg, hg(100 C) = 2675.57 kJ/kg.
 */
import data from "../data/steam.json";
import { interp1 } from "../core/numerics";
import { SimError } from "../core/errors";

const SAT = data.sat as number[][]; // [T, P, hf, hg]
const sT = SAT.map((r) => r[0]);
const sP = SAT.map((r) => r[1]);
const sLnP = sP.map(Math.log);
const sHf = SAT.map((r) => r[2]);
const sHg = SAT.map((r) => r[3]);
const SH = data.superheat as { P: number[]; T: number[]; h: (number | null)[][] };

export const T_CRIT_W = 647.096;

/** Saturation pressure of water, Pa (log-linear interpolation, 1 K grid). */
export function psatWater(T: number): number {
  if (T >= sT[sT.length - 1]) return Math.exp(interp1(sT, sLnP, Math.min(T, T_CRIT_W)));
  return Math.exp(interp1(sT, sLnP, T));
}
export function tsatWater(P: number): number {
  return interp1(sLnP, sT, Math.log(P));
}
export function hfWater(T: number): number { return interp1(sT, sHf, T); }
export function hgWater(T: number): number { return interp1(sT, sHg, T); }
export function latentWater(T: number): number { return T >= T_CRIT_W ? 0 : Math.max(0, hgWater(T) - hfWater(T)); }

/** Specific enthalpy of steam/water at (T, P), J/kg, IAPWS reference. Liquid below Tsat. */
export function hSteam(T: number, P: number): number {
  const Ts = tsatWater(P);
  if (T < Ts - 1e-6) return hfWater(T) + (P - psatWater(T)) * 0.001; // compressed liquid: v dP correction
  // superheated: bilinear in (T, ln P), falling back to saturated vapour + cp*(T-Tsat) where the grid has no value
  const iP = SH.P.findIndex((p) => p >= P);
  const lo = Math.max(0, (iP < 0 ? SH.P.length - 1 : iP) - 1), hi = Math.min(SH.P.length - 1, lo + 1);
  const atP = (k: number) => {
    const row = SH.h[k];
    const Tsk = tsatWater(SH.P[k]);
    const xs: number[] = [Tsk], ys: number[] = [hgWater(Tsk)];
    SH.T.forEach((t, j) => { if (row[j] != null && t > Tsk) { xs.push(t); ys.push(row[j] as number); } });
    return interp1(xs, ys, T);
  };
  if (P <= SH.P[0]) return atP(0);
  if (P >= SH.P[SH.P.length - 1]) return atP(SH.P.length - 1);
  const f = (Math.log(P) - Math.log(SH.P[lo])) / (Math.log(SH.P[hi]) - Math.log(SH.P[lo]));
  return atP(lo) * (1 - f) + atP(hi) * f;
}

/** Temperature of steam at (h, P), J/kg -> K, superheated or saturated region (bisection). */
export function tSteamFromH(h: number, P: number): { T: number; quality: number } {
  const Ts = tsatWater(P);
  const hf = hfWater(Ts), hg = hgWater(Ts);
  if (h <= hf) return { T: Math.max(273.16, Ts - (hf - h) / 4200), quality: 0 };
  if (h <= hg) return { T: Ts, quality: (h - hf) / (hg - hf) };
  let lo = Ts, hi = 1000;
  if (hSteam(hi, P) < h) throw new SimError("steam", "enthalpy above table range");
  for (let i = 0; i < 80; i++) { const mid = 0.5 * (lo + hi); if (hSteam(mid, P) > h) hi = mid; else lo = mid; }
  return { T: 0.5 * (lo + hi), quality: 1 };
}

export const STEAM_CHECK = data.check;
