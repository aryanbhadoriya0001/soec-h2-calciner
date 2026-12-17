/**
 * Link between the 3D scene and the simulation snapshot. Render loops read the latest snapshot
 * through getState() so the scene never re-renders on simulation ticks.
 */
import { createContext, useContext } from 'react';
import { useSim } from '../sim/bridge';

export interface UnitInfo { tag: string; idx: number }
export const UnitCtx = createContext<UnitInfo | null>(null);
export const useUnit = () => useContext(UnitCtx);

const L = ['A', 'B', 'C'];

/** 0..1 activity of one drawn unit (1 = running at normal rate). Unknown units return 1. */
export function activity(tag: string | undefined, idx: number): number {
  const s = useSim.getState().snap;
  if (!s || !tag) return 1;
  const v = s.values;
  const run = (k: string) => (s.equip[k]?.run ? 1 : 0);
  switch (tag) {
    case '200-ML-01': return run(`200-ML-01${L[idx] ?? 'A'}`);
    case '300-DG-01': return Math.floor(idx / 4) < (v.circuits ?? 3) ? 1 : 0;
    case '300-FT-01': return Math.floor(idx / 4) < (v.circuits ?? 3) ? 1 : 0;
    case '500-PR-01': return s.isolated[idx] ? 0 : run(`500-AG-${String(idx + 1).padStart(2, '0')}`);
    case '600-EV-01': return run(`600-EV-01${L[Math.floor(idx / 5)] ?? 'A'}`) * Math.min(1, (v.evapSteam ?? 0) / 40);
    case '700-CL-01': return run(`700-CL-01${L[idx] ?? 'A'}`) * run(`700-FN-01${L[idx] ?? 'A'}`);
    case '700-ST-01': return run(`700-CL-01${L[idx] ?? 'A'}`) * run(`700-FN-01${L[idx] ?? 'A'}`);
    case '700-EP-01': return run(`700-FN-01${L[idx] ?? 'A'}`);
    case '810-ST-01': case '810-BL-01': return (v.boilers ?? 3) / 3;
    case '820-CT-01': return Math.min(1, (v.cwFlow ?? 12000) / 12000);
    case '100-CV-02': case '100-CV-03': case '100-SR-01': return run('100-CV-02');
    case '100-CV-04': case '100-SR-02': return (v.millFeed ?? 0) > 1 ? 1 : 0;
    case '450-CV-01': return Math.min(1, (v.mudOut ?? 0) / 320);
    case '550-FL-01': case '550-CY-01': return Math.min(1.2, (v.hydratePH ?? 0) / 240);
    default: return 1;
  }
}

/** Equipment tags with a standing (not shelved) alarm, and the worst priority. */
export function alarmedEquipment(varEquip: Record<string, string>): Map<string, number> {
  const s = useSim.getState().snap;
  const m = new Map<string, number>();
  if (!s) return m;
  for (const a of s.alarms) {
    if (a.shelved || a.state === 'RTN_UNACK') continue;
    const tag = varEquip[a.varId];
    if (!tag) continue;
    m.set(tag, Math.min(m.get(tag) ?? 9, a.priority));
  }
  return m;
}
