/**
 * Parameter register. Every model input carries a value, unit, tag and description, so the UI can list
 * the complete assumptions register and the engineer can verify or override any value.
 *   Tags: C confirmed by user, L literature, A assumption, R reference pack, O open (placeholder, needs input)
 * Values are stored in DISPLAY units (degC, bar(a), %, ...) and converted to SI by si().
 */
import { SimError } from "../core/errors";

export type Tag = "C" | "L" | "A" | "R" | "O";
export interface Param { v: number; unit: string; tag: Tag; desc: string; min?: number; max?: number; src?: string; group?: string }
export type ParamSet = Record<string, Param>;
export type Overrides = Record<string, number | undefined>;

export const P = (v: number, unit: string, tag: Tag, desc: string, min?: number, max?: number, src?: string): Param => ({ v, unit, tag, desc, min, max, src });

/** Convert a value in a display unit to SI. */
export function toSI(v: number, unit: string): number {
  switch (unit) {
    case "C": return v + 273.15;
    case "K": return v;
    case "bar": return v * 1e5;
    case "barg": return v * 1e5 + 101325;
    case "kPa": return v * 1e3;
    case "mmHg": return v * 133.322;
    case "%": return v / 100;
    case "wt%": return v / 100;
    case "vol%": return v / 100;
    case "mol%": return v / 100;
    case "kJ/kg/K": return v * 1e3;
    case "ppm": return v / 1e6;
    case "MW": return v * 1e6;
    case "kW": return v * 1e3;
    case "h": return v * 3600;
    case "d": return v * 86400;
    case "kJ/kg": return v * 1e3;
    case "kJ/mol": return v * 1e3;
    case "t/h": return v / 3.6;
    default: return v; // dimensionless or already SI (kg/s, m2, W/m2/K, ...)
  }
}

/** Read a parameter (override wins), validate its range, return it in SI units. */
export function si(ps: ParamSet, ov: Overrides | undefined, key: string): number {
  const p = ps[key];
  if (!p) throw new SimError("param", `unknown parameter ${key}`);
  const v = ov?.[key] ?? p.v;
  if (!Number.isFinite(v)) throw new SimError("param", `${key} is not a number`);
  if (p.min !== undefined && v < p.min - 1e-12) throw new SimError("param", `${key} = ${v} ${p.unit} is below the allowed minimum ${p.min}`);
  if (p.max !== undefined && v > p.max + 1e-12) throw new SimError("param", `${key} = ${v} ${p.unit} is above the allowed maximum ${p.max}`);
  return toSI(v, p.unit);
}
/** Raw value in display units. */
export function raw(ps: ParamSet, ov: Overrides | undefined, key: string): number {
  si(ps, ov, key);
  return ov?.[key] ?? ps[key].v;
}

/** Helper bound to one unit's parameter set. */
export function reader(ps: ParamSet, ov?: Overrides) {
  return { si: (k: string) => si(ps, ov, k), raw: (k: string) => raw(ps, ov, k) };
}
