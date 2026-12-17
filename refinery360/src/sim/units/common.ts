/** Helpers shared by the process-unit models. */
import { Stream, elementClosure } from "../stream/stream";
import type { Kpi, UnitResult, UtilityUse } from "../unitops/types";
import { noUtilities } from "../unitops/types";
import type { SimWarning } from "../core/errors";
import { flashPT } from "../thermo/flash";

export const kpi = (label: string, value: number, unit: string, fmt = 1, note?: string, lo?: number, hi?: number): Kpi => ({ label, value, unit, fmt, note, lo, hi });

/** Set a stream's phase state by a PT flash at its own T and P. */
export function settle(s: Stream): Stream {
  if (s.mass <= 0) return s;
  const r = flashPT(s, s.T, s.P);
  s.vf = r.beta; s.phase = r.phase;
  return s;
}

export function at(s: Stream, T: number, P: number, name?: string): Stream {
  const c = s.clone(name ?? s.name);
  c.T = T; c.P = P;
  return settle(c);
}

/** Build a UnitResult, computing the element/mass closure over the declared inlets and outlets. */
export function unitResult(r: {
  id: string; name: string; inlets: Record<string, Stream>; outlets: Record<string, Stream>; kpis: Record<string, Kpi>;
  utilities?: Partial<UtilityUse>; warnings?: SimWarning[]; model: UnitResult["model"]; profiles?: Record<string, unknown>;
}): UnitResult {
  const ins = Object.values(r.inlets), outs = Object.values(r.outlets);
  const mi = ins.reduce((a, s) => a + s.mass, 0), mo = outs.reduce((a, s) => a + s.mass, 0);
  const ec = elementClosure(ins, outs);
  return {
    id: r.id, name: r.name, inlets: r.inlets, outlets: r.outlets, kpis: r.kpis,
    utilities: { ...noUtilities(), ...(r.utilities ?? {}) }, warnings: r.warnings ?? [], model: r.model, profiles: r.profiles,
    balance: { massRel: Math.abs(mi - mo) / Math.max(1e-12, mi), elementRel: ec.maxRel },
  };
}

/** Mass yield (wt%) of a product on a basis stream. */
export const yieldWt = (p: Stream, basis: number) => (100 * p.mass) / basis;
