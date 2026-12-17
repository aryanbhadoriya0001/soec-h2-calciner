/**
 * Zone K - Product pools and specification checks (illustrative specs, not a regulatory compliance tool).
 *
 *  Gasoline: RON by linear volumetric blending of component RONs (blendRON, [A] component values) with optional
 *            per-stream overrides (e.g. FCC gasoline, whose olefins the P/N/A cut model does not resolve);
 *            true vapour pressure at 37.8 C by Peng-Robinson bubble-point (RVP ~ TVP, [A]); sulphur and benzene exact.
 *  Diesel:   ASTM D976 cetane index from density at 15 C and the 50 % TBP point (R-ASTM-D976) [L, verify];
 *            the TBP 50 % point is used in place of the D86 50 % point (a stated simplification).
 *  Jet:      sulphur, aromatics, density.
 *  Every spec limit below is a PARAMETER tagged [A] (typical Euro-V-like public values), editable by the user.
 */
import { Stream } from "../stream/stream";
import { COMPONENTS, comp } from "../thermo/db";
import { tAtVapourFraction } from "../thermo/flash";
import { brent } from "../core/numerics";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { blendRON } from "./reformer";

export const SPEC_PARAMS: ParamSet = {
  gasRON: P(95, "-", "A", "Gasoline minimum RON (Euro-95-like)", 85, 100),
  gasS: P(10, "ppm", "A", "Gasoline maximum sulphur", 1, 500),
  gasBz: P(1.0, "vol%", "A", "Gasoline maximum benzene", 0.5, 5),
  gasArom: P(35, "vol%", "A", "Gasoline maximum aromatics", 20, 50),
  gasRVP: P(60, "kPa", "A", "Gasoline maximum vapour pressure (summer)", 45, 100),
  dslS: P(10, "ppm", "A", "Diesel maximum sulphur", 1, 500),
  dslCI: P(46, "-", "A", "Diesel minimum cetane index", 40, 55),
  dslRho: P(845, "kg/m3", "A", "Diesel maximum density at 15 C", 820, 880),
  jetS: P(3000, "ppm", "A", "Jet maximum sulphur", 100, 3000),
  jetArom: P(25, "vol%", "A", "Jet maximum aromatics", 15, 30),
  foS: P(0.5, "wt%", "A", "Marine fuel oil maximum sulphur (IMO-2020-like)", 0.1, 3.5),
};

export interface SpecCheck { name: string; value: number; limit: number; unit: string; kind: "min" | "max"; ok: boolean }
export interface PoolResult { name: string; stream: Stream; components: { name: string; mass: number }[]; props: Record<string, number>; specs: SpecCheck[] }

const volOf = (s: Stream) => s.liquidVolume60().V;

/** True vapour pressure at T (Pa): bubble pressure by PR (Brent on P). */
export function tvp(s: Stream, T = 310.93): number {
  if (s.mass <= 0) return NaN;
  const f = (lnP: number) => { try { return tAtVapourFraction(s, Math.exp(lnP), 0.001, "PR", 150, 900) - T; } catch { return NaN; } };
  try { return Math.exp(brent((x) => f(x), Math.log(2e3), Math.log(4e6), 1e-6)); } catch { return NaN; }
}

/** ASTM D976 cetane index: D in g/mL at 15 C, B = mid-boiling temperature in C. */
export function cetaneIndexD976(D: number, B: number): number {
  return 454.74 - 1641.416 * D + 774.74 * D * D - 0.554 * B + 97.803 * Math.log10(B) ** 2;
}

export function gasolinePool(parts: { name: string; s: Stream; ron?: number }[], ov?: Overrides): PoolResult {
  const p = reader(SPEC_PARAMS, ov);
  const pool = new Stream("Gasoline pool", 298.15, 1e5);
  let V = 0, VR = 0;
  for (const x of parts) {
    if (x.s.mass <= 0) continue;
    pool.addFlows(x.s);
    const v = volOf(x.s); V += v; VR += v * (x.ron ?? blendRON(x.s));
  }
  const RON = V > 0 ? VR / V : NaN;
  const bzVol = V > 0 ? (pool.dk("BZ") / (comp("BZ").SG60! * 999.016)) / V * 100 : 0;
  let aroV = 0;
  for (const id of ["BZ", "TOL", "EB", "PX", "MX", "OX", "SM"]) aroV += pool.dk(id) / (comp(id).SG60! * 999.016);
  for (let i = 0; i < pool.m.length; i++) aroV += pool.ar[i] / (0.88 * 999.016);
  const aroVol = V > 0 ? (100 * aroV) / V : 0;
  const pv = tvp(pool) / 1000;
  const S = pool.sulphurPpm;
  const specs: SpecCheck[] = [
    { name: "RON", value: RON, limit: p.raw("gasRON"), unit: "-", kind: "min", ok: RON >= p.raw("gasRON") },
    { name: "Sulphur", value: S, limit: p.raw("gasS"), unit: "ppm", kind: "max", ok: S <= p.raw("gasS") },
    { name: "Benzene", value: bzVol, limit: p.raw("gasBz"), unit: "vol%", kind: "max", ok: bzVol <= p.raw("gasBz") },
    { name: "Aromatics", value: aroVol, limit: p.raw("gasArom"), unit: "vol%", kind: "max", ok: aroVol <= p.raw("gasArom") },
    { name: "Vapour pressure (TVP 37.8 C)", value: pv, limit: p.raw("gasRVP"), unit: "kPa", kind: "max", ok: pv <= p.raw("gasRVP") },
  ];
  return { name: "Gasoline", stream: pool, components: parts.map((x) => ({ name: x.name, mass: x.s.mass })), props: { RON, S, bzVol, aroVol, TVPkPa: pv, SG: pool.SG }, specs };
}

export function dieselPool(parts: { name: string; s: Stream }[], ov?: Overrides): PoolResult {
  const p = reader(SPEC_PARAMS, ov);
  const pool = new Stream("Diesel pool", 298.15, 1e5);
  for (const x of parts) pool.addFlows(x.s);
  const D = pool.SG * 0.999016; // g/mL at 15 C
  const B = pool.tbpAt(50);
  const CI = cetaneIndexD976(D, B);
  const S = pool.sulphurPpm, rho = D * 1000;
  return {
    name: "Diesel", stream: pool, components: parts.map((x) => ({ name: x.name, mass: x.s.mass })), props: { CI, S, rho, T50: B, T95: pool.tbpAt(95) },
    specs: [
      { name: "Sulphur", value: S, limit: p.raw("dslS"), unit: "ppm", kind: "max", ok: S <= p.raw("dslS") },
      { name: "Cetane index (D976)", value: CI, limit: p.raw("dslCI"), unit: "-", kind: "min", ok: CI >= p.raw("dslCI") },
      { name: "Density 15 C", value: rho, limit: p.raw("dslRho"), unit: "kg/m3", kind: "max", ok: rho <= p.raw("dslRho") },
    ],
  };
}

export function jetPool(parts: { name: string; s: Stream }[], ov?: Overrides): PoolResult {
  const p = reader(SPEC_PARAMS, ov);
  const pool = new Stream("Jet pool", 298.15, 1e5);
  for (const x of parts) pool.addFlows(x.s);
  const S = pool.sulphurPpm;
  const aro = pool.aromaticsWt * 0.92; // wt% -> vol% (aromatics are denser) [A]
  return {
    name: "Jet / kerosene", stream: pool, components: parts.map((x) => ({ name: x.name, mass: x.s.mass })), props: { S, aroVol: aro, rho: pool.SG * 999.016 },
    specs: [
      { name: "Sulphur", value: S, limit: p.raw("jetS"), unit: "ppm", kind: "max", ok: S <= p.raw("jetS") },
      { name: "Aromatics", value: aro, limit: p.raw("jetArom"), unit: "vol%", kind: "max", ok: aro <= p.raw("jetArom") },
    ],
  };
}

export function fuelOilPool(parts: { name: string; s: Stream }[], ov?: Overrides): PoolResult {
  const p = reader(SPEC_PARAMS, ov);
  const pool = new Stream("Fuel oil pool", 298.15, 1e5);
  for (const x of parts) pool.addFlows(x.s);
  const S = pool.sulphurWt;
  return {
    name: "Fuel oil", stream: pool, components: parts.map((x) => ({ name: x.name, mass: x.s.mass })), props: { S, rho: pool.SG * 999.016 },
    specs: [{ name: "Sulphur", value: S, limit: p.raw("foS"), unit: "wt%", kind: "max", ok: pool.mass <= 0 || S <= p.raw("foS") }],
  };
}

export function simplePool(name: string, parts: { name: string; s: Stream }[]): PoolResult {
  const pool = new Stream(name, 298.15, 1e5);
  for (const x of parts) pool.addFlows(x.s);
  return { name, stream: pool, components: parts.map((x) => ({ name: x.name, mass: x.s.mass })), props: {}, specs: [] };
}

/** Molecular purity of the main species of a stream (mass basis). */
export function purity(s: Stream, id: string): number { return s.mass > 0 ? s.dk(id) / s.mass : 0; }
void COMPONENTS;
