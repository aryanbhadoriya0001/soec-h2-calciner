/**
 * Alarm handling after the ISA-18.2 state model (simplified):
 *   NORMAL -> (limit crossed) -> UNACK -> (operator ack) -> ACKED -> (returns to normal) -> NORMAL
 *   UNACK  -> (returns to normal before ack) -> RTN_UNACK -> (ack) -> NORMAL
 *   RTN_UNACK -> (limit crossed again) -> UNACK
 * Shelving hides an alarm from the banner and list without changing its state.
 * A deadband of 1 % of the instrument range prevents chattering.
 */
import { VARIABLES, type VarDef } from '../data/variables';
import type { AlarmLimit, AlarmRecord, EventRecord } from './types';

const LIMITS: AlarmLimit[] = ['LL', 'L', 'H', 'HH'];

export function isActive(limit: AlarmLimit, value: number, sp: number, db: number, wasActive: boolean): boolean {
  const high = limit === 'H' || limit === 'HH';
  if (high) return wasActive ? value > sp - db : value >= sp;
  return wasActive ? value < sp + db : value <= sp;
}

export class AlarmManager {
  records = new Map<string, AlarmRecord>();
  private active = new Set<string>();
  private shelved = new Set<string>();
  private defs: VarDef[];

  constructor(defs: VarDef[] = VARIABLES) {
    this.defs = defs.filter((d) => d.limits);
  }

  evaluate(values: Record<string, number>, t: number, emit: (e: Omit<EventRecord, 't'>) => void): void {
    for (const d of this.defs) {
      const val = values[d.id];
      if (val === undefined || !Number.isFinite(val)) continue;
      const db = 0.01 * (d.range[1] - d.range[0]);
      for (const lim of LIMITS) {
        const sp = d.limits?.[lim];
        if (sp === undefined) continue;
        const id = `${d.id}.${lim}`;
        const was = this.active.has(id);
        const now = isActive(lim, val, sp, db, was);
        const rec = this.records.get(id);
        if (now && !was) {
          this.active.add(id);
          const priority: 1 | 2 | 3 = d.tag.startsWith('KPI') ? 3 : lim === 'HH' || lim === 'LL' ? 1 : 2;
          const message = `${d.tag} ${d.label} ${lim} (${val.toFixed(d.dec)} ${d.unit}, limit ${sp})`;
          if (rec && rec.state === 'RTN_UNACK') {
            rec.state = 'UNACK';
            rec.value = val;
          } else if (!rec) {
            this.records.set(id, {
              id, varId: d.id, limit: lim, priority, state: 'UNACK', shelved: this.shelved.has(id),
              raisedAt: t, value: val, setpoint: sp, message,
            });
          }
          emit({ kind: 'alarm', text: message });
        } else if (!now && was) {
          this.active.delete(id);
          if (rec) {
            if (rec.state === 'ACKED') this.records.delete(id);
            else rec.state = 'RTN_UNACK';
          }
          emit({ kind: 'rtn', text: `${d.tag} ${lim} returned to normal` });
        }
        if (now && rec) rec.value = val;
      }
    }
  }

  ack(id: string): boolean {
    const r = this.records.get(id);
    if (!r) return false;
    if (r.state === 'UNACK') r.state = 'ACKED';
    else if (r.state === 'RTN_UNACK') this.records.delete(id);
    return true;
  }

  ackAll(): void {
    for (const id of [...this.records.keys()]) this.ack(id);
  }

  shelve(id: string, on: boolean): void {
    if (on) this.shelved.add(id);
    else this.shelved.delete(id);
    const r = this.records.get(id);
    if (r) r.shelved = on;
  }

  list(): AlarmRecord[] {
    return [...this.records.values()].sort((a, b) => a.priority - b.priority || b.raisedAt - a.raisedAt);
  }

  clear(): void {
    this.records.clear();
    this.active.clear();
  }
}
