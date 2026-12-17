/**
 * Cause-and-effect matrix computed by simulation (not hand-written): every disturbance in the scenario
 * library is injected into a fresh dynamic plant, run for `hours`, and the effect on each observed tag
 * is scored by its largest deviation from the undisturbed run, as a fraction of the tag's span.
 * Alarms that activated are recorded. Scores: 0 none, 1 weak (> 2 %), 3 medium (> 6 %), 9 strong (> 15 %).
 */
import { DynamicPlant, FaultId } from "../dynamics/plant";
import type { DynCalibration } from "../dynamics/calibrate";
import { SCENARIOS } from "./scenarios";

export const CE_TAGS = ["FI-100", "TI-102", "FI-102", "TI-101", "AI-107", "XI-108", "PI-112", "XI-106", "XI-150", "TI-201", "TI-204", "AI-203", "XI-206", "XI-207", "PI-701", "AI-336", "AI-333", "PI-901", "TI-911", "LI-951"];

export function causeEffectMatrix(cal: DynCalibration, hours = 3) {
  const ref = new DynamicPlant(cal); ref.step(600);
  const refRun: Record<string, number[]> = Object.fromEntries(CE_TAGS.map((t) => [t, []]));
  const N = Math.round((hours * 3600) / 60);
  for (let i = 0; i < N; i++) { ref.step(60); for (const t of CE_TAGS) refRun[t].push(ref.values[t]); }
  const rows = SCENARIOS.map((s) => {
    const p = new DynamicPlant(cal); p.step(600); p.setFault(s.id as FaultId, 1);
    const dev: Record<string, number> = Object.fromEntries(CE_TAGS.map((t) => [t, 0]));
    const steps = s.id === "tankHigh" ? N * 8 : N;
    for (let i = 0; i < steps; i++) {
      p.step(60);
      for (const t of CE_TAGS) { const m = p.meta[t]; const r = refRun[t][Math.min(i, N - 1)]; dev[t] = Math.max(dev[t], Math.abs(p.values[t] - r) / (m.hi - m.lo)); }
    }
    const score = Object.fromEntries(CE_TAGS.map((t) => [t, dev[t] > 0.15 ? 9 : dev[t] > 0.06 ? 3 : dev[t] > 0.02 ? 1 : 0]));
    const alarms = [...new Set(p.alarms.events.filter((e) => e.kind === "ACTIVE").map((e) => `${e.tag}.${e.level}`))];
    return { id: s.id, title: s.title, score, deviation: dev, alarms };
  });
  return { tags: CE_TAGS, rows };
}
