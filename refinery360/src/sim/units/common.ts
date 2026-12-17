/** Helpers shared by the process-unit models. */
import { Stream, elementClosure } from "../stream/stream";
import type { Kpi, UnitResult, UtilityUse } from "../unitops/types";
import { noUtilities } from "../unitops/types";
import type { SimWarning } from "../core/errors";
import { flashPT } from "../thermo/flash";
import { COMPONENTS } from "../thermo/db";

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

/**
 * Gas-plant LPG recovery by component recoveries [A] (absorber / deethaniser / debutaniser lumped): C3 and C4
 * species go to LPG with the stated recoveries, the rest of the light species (H2, inerts, C1-C2, H2S) to fuel
 * gas; C5+ discrete hydrocarbons, the C4 slip and all petroleum cuts go to the debutanised liquid. Water leaves
 * separately. Exact mass split (every flow goes to exactly one outlet fraction).
 */
export function gasPlant(feed: Stream, rec: { C2?: number; C3?: number; C4?: number } = {}) {
  const fg = new Stream(`${feed.name} fuel gas`, 313.15, 6e5), lpg = new Stream(`${feed.name} LPG`, 313.15, 15e5);
  const liq = feed.clone(`${feed.name} C5+`); liq.d.fill(0); liq.T = 313.15; liq.P = 6e5;
  const water = new Stream(`${feed.name} water`, 313.15, 6e5);
  const rC2 = rec.C2 ?? 0.02, rC3 = rec.C3 ?? 0.97, rC4 = rec.C4 ?? 0.99;
  const C2 = ["C2H6", "C2H4", "C2H2"], C3 = ["C3H8", "C3H6", "MA"], C4 = ["iC4", "nC4", "1C4=", "iC4=", "2C4=", "BD"];
  for (let j = 0; j < COMPONENTS.length; j++) {
    const c = COMPONENTS[j], v = feed.d[j];
    if (v === 0) continue;
    if (c.id === "H2O") { water.d[j] = v; continue; }
    let fl = 0, fq = 0;
    if (C2.includes(c.id)) fl = rC2;
    else if (C3.includes(c.id)) fl = rC3;
    else if (C4.includes(c.id)) { fl = rC4; fq = 1 - rC4; }
    else if (c.atoms.C && c.Tb && c.Tb > 298 && c.id !== "COS") fq = 1;
    lpg.d[j] = v * fl; liq.d[j] = v * fq; fg.d[j] = v - lpg.d[j] - liq.d[j];
  }
  return { fuelGas: fg, lpg, liquid: liq, water };
}
