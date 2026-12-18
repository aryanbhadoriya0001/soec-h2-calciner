/** Turn engine results into plain, serialisable view models for the UI (the engine stays the single source of numbers). */
import type { RefineryResult } from "../../sim/flowsheet/refinery";
import type { Stream } from "../../sim/stream/stream";

export interface StreamView { key: string; name: string; tph: number; T: number; P: number; S: number; API: number | null; vf: number }
const sv = (key: string, s: Stream): StreamView => {
  let API: number | null = null, S = 0, vf = 0;
  try { S = s.sulphurPpm; } catch { /* gas */ }
  try { const a = s.API; API = Number.isFinite(a) ? a : null; } catch { API = null; }
  try { vf = s.vf ?? 0; } catch { vf = 0; }
  return { key, name: s.name, tph: s.mass * 3.6, T: s.T - 273.15, P: s.P / 1e5, S, API, vf };
};

export function summarise(r: RefineryResult) {
  const units = Object.values(r.units).map((u) => ({
    id: u.id, name: u.name, kpis: Object.entries(u.kpis).map(([k, v]) => ({ key: k, ...v })),
    inlets: Object.entries(u.inlets).filter(([, s]) => s && s.mass > 1e-9).map(([k, s]) => sv(k, s)),
    outlets: Object.entries(u.outlets).filter(([, s]) => s && s.mass > 1e-9).map(([k, s]) => sv(k, s)),
    model: u.model, balance: u.balance ?? null,
    utilities: { firedMW: u.utilities.firedDuty / 1e6, steamHP: u.utilities.steamHP * 3.6, steamMP: u.utilities.steamMP * 3.6, steamLP: u.utilities.steamLP * 3.6, powerMW: u.utilities.power / 1e6, coolingMW: u.utilities.coolingDuty / 1e6 },
    warnings: u.warnings,
  }));
  const cdu = r.details.cdu;
  let column: unknown = null;
  try { column = (cdu.cdu.profiles as Record<string, unknown> | undefined) ?? null; } catch { column = null; }
  return {
    config: r.config,
    products: r.products.map((p) => ({ key: p.key, name: p.name, group: p.group, tph: p.tph, price: p.price, value: p.value })),
    pools: Object.fromEntries(Object.entries(r.pools).map(([k, p]) => [k, { name: p.name, tph: p.stream.mass * 3.6, props: p.props, specs: p.specs, components: p.components.map((c) => ({ name: c.name, tph: c.mass * 3.6 })) }])),
    h2: r.h2, fuel: r.fuel, utilities: r.utilities, emissions: r.emissions, balances: r.balances, economics: r.economics,
    sankey: r.sankey, warnings: r.warnings, units, timings: r.timings,
    crude: sv("crude", r.streams.crude),
    tbp: (() => { try { return r.streams.crude.tbpCurve(); } catch { return null; } })(),
    column,
  };
}
export type Summary = ReturnType<typeof summarise>;
