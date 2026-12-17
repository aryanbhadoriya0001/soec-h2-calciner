import { describe, expect, it } from 'vitest';
import { EQUIPMENT } from '../src/data/equipment';
import { EQUIP_ITEMS, ITEM_GROUPS } from '../src/data/equipLinks';
import { LESSONS } from '../src/data/learning';
import { TOUR } from '../src/data/tour';
import { SCENARIOS } from '../src/data/scenarios';
import { INTERLOCKS } from '../src/data/interlocks';
import { CONTROLS, VARIABLES, VAR_BY_ID } from '../src/data/variables';
import { SCREENS } from '../src/ui/control/screens';
import { EQUIP_KEYS, DEFAULT_INPUTS } from '../src/sim/types';
import { Engine } from '../src/sim/engine';

const tags = new Set(EQUIPMENT.map((e) => e.tag));
const keys = new Set<string>(EQUIP_KEYS);
const engine = new Engine(1);
const values = engine.values as Record<string, number>;

describe('cross-references between UI data and the simulator', () => {
  it('every variable definition is produced by the simulator', () => {
    for (const v of VARIABLES) expect(Number.isFinite(values[v.id]), v.id).toBe(true);
  });

  it('every control maps to a simulator input with a default inside its range', () => {
    for (const c of CONTROLS) {
      const d = (DEFAULT_INPUTS as Record<string, number>)[c.id];
      expect(Number.isFinite(d), c.id).toBe(true);
      expect(d, c.id).toBeGreaterThanOrEqual(c.min);
      expect(d, c.id).toBeLessThanOrEqual(c.max);
      expect(Number.isFinite(values[c.pv]), c.pv).toBe(true);
    }
  });

  it('3D equipment links point at simulated items', () => {
    for (const [tag, items] of Object.entries(EQUIP_ITEMS)) {
      expect(tags.has(tag), tag).toBe(true);
      for (const it of items) expect(keys.has(it.key), it.key).toBe(true);
    }
    for (const g of ITEM_GROUPS) for (const k of g.keys) expect(keys.has(k), k).toBe(true);
  });

  it('lessons, tour stops and scenarios reference existing 3D equipment', () => {
    for (const l of LESSONS) for (const t of l.equipment) expect(tags.has(t), `${l.id}:${t}`).toBe(true);
    for (const s of TOUR) expect(tags.has(s.tag), s.title).toBe(true);
    for (const s of SCENARIOS) for (const t of s.equipment) expect(tags.has(t), `${s.id}:${t}`).toBe(true);
  });

  it('lesson calculations evaluate on live values and quiz answers are valid', () => {
    for (const l of LESSONS) {
      for (const c of l.calcs) expect(c.compute(values), `${l.id}:${c.title}`).not.toMatch(/NaN|undefined/);
      for (const q of l.questions) {
        expect(q.answer, q.q).toBeGreaterThanOrEqual(0);
        expect(q.answer, q.q).toBeLessThan(q.options.length);
      }
    }
  });

  it('P&ID screens reference real variables, equipment, controls and interlocks', () => {
    const ctl = new Set(CONTROLS.map((c) => c.id));
    const ils = new Set(INTERLOCKS.map((i) => i.id));
    for (const [name, s] of Object.entries(SCREENS)) {
      for (const e of s.els) {
        const where = `${name}:${JSON.stringify(e).slice(0, 60)}`;
        if (e.t === 'inst') expect(VAR_BY_ID[e.v], where).toBeDefined();
        if (e.t === 'vessel' && e.level) expect(Number.isFinite(values[e.level]), where).toBe(true);
        if (e.t === 'line' && e.flow) expect(Number.isFinite(values[e.flow]), where).toBe(true);
        if (e.t === 'pump' || e.t === 'motor') expect(keys.has(e.k), where).toBe(true);
        if (e.t === 'valve') expect(ctl.has(e.ctl), where).toBe(true);
        if (e.t === 'il') expect(ils.has(e.id), where).toBe(true);
      }
    }
  });
});
