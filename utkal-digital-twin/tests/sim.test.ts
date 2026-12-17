import { describe, expect, test } from 'vitest';
import { Engine } from '../src/sim/engine';
import { AlarmManager } from '../src/sim/alarms';
import { Historian } from '../src/sim/historian';
import { piUpdate } from '../src/sim/pid';
import { psat, tsat } from '../src/sim/thermo';
import { spentAC, stepPlant } from '../src/sim/model';
import { P } from '../src/sim/params';
import { SCENARIOS } from '../src/data/scenarios';
import { VARIABLES } from '../src/data/variables';
import type { InputId } from '../src/sim/types';

const hours = (e: Engine, h: number) => { for (let i = 0; i < h * 360; i++) e.step(10); };
const runWith = (id: InputId, value: number, h = 24) => { const e = new Engine(); e.command({ type: 'setInput', id, value }); hours(e, h); return e.values; };

describe('thermodynamics', () => {
  test('Antoine psat(145 degC) = 4.13 bar abs within 1 % of steam tables (4.154)', () => {
    expect(Math.abs(psat(145) - 4.154) / 4.154).toBeLessThan(0.01);
  });
  test('tsat is the inverse of psat', () => {
    for (const t of [100, 130, 150, 170]) expect(tsat(psat(t))).toBeCloseTo(t, 6);
  });
  test('tsat rejects impossible pressure', () => { expect(() => tsat(-1)).toThrow(RangeError); });
});

describe('PI controller', () => {
  test('drives a first-order process to setpoint and does not wind up while saturated', () => {
    const st = { I: 0 };
    let y = 0;
    for (let i = 0; i < 2000; i++) {
      const u = piUpdate(st, 10 - y, 0.01, { kp: 0.5, ti: 0.5, bias: 0, lo: 0, hi: 100 });
      y += (u - y) * 0.01;
    }
    expect(y).toBeCloseTo(10, 2);
    const st2 = { I: 0 };
    for (let i = 0; i < 1000; i++) piUpdate(st2, 1000, 0.01, { kp: 1, ti: 0.1, bias: 0, lo: 0, hi: 5 });
    expect(st2.I).toBeLessThan(10);
  });
});

describe('default steady state (illustrative 2.0 Mtpa basis)', () => {
  const e = new Engine();
  const v = e.values;
  test('production about 240 t/h Al2O3 = 2.0 Mtpa', () => {
    expect(v.production).toBeGreaterThan(235);
    expect(v.production).toBeLessThan(245);
    expect(v.productionMtpa).toBeCloseTo(2.0, 1);
  });
  test('liquor loop: A/C 0.70 -> 0.36, yield about 78 kg/m3', () => {
    expect(v.acPreg).toBeCloseTo(0.70, 2);
    expect(v.acSpent).toBeCloseTo(0.36, 2);
    expect(v.yield).toBeGreaterThan(76);
    expect(v.yield).toBeLessThan(80);
  });
  test('digestion at 2.4 bar(g) gives about 145 degC and 225 t/h live steam', () => {
    expect(v.digTemp).toBeCloseTo(145, 0);
    expect(v.liveSteam).toBeGreaterThan(215);
    expect(v.liveSteam).toBeLessThan(235);
  });
  test('no alarms at the default operating point', () => {
    hours(e, 2);
    expect(e.alarms.list().map((a) => a.id)).toEqual([]);
  });
  test('water and soda inventories are stable (drift < 0.5 % level in 48 h)', () => {
    const e2 = new Engine();
    const l0 = e2.values.liquorLevel;
    hours(e2, 48);
    expect(Math.abs(e2.values.liquorLevel - l0)).toBeLessThan(0.5);
    expect(Math.abs(e2.values.caustic - 230)).toBeLessThan(1);
  });
});

describe('mass balances close (relative error < 1e-6)', () => {
  test('Al2O3: available = dissolved + lost to mud; water and soda: accumulation = in - out', () => {
    const e = new Engine();
    e.command({ type: 'setInput', id: 'feedRate', value: 820 });
    e.command({ type: 'setInput', id: 'evapSteam', value: 90 });
    hours(e, 3);
    const d = e.plant.dyn;
    const V0 = d.V; const M0 = d.Ms;
    const dt = 10;
    const v = stepPlant(e.plant, dt, () => undefined);
    expect(Math.abs(v.alBalanceIn - v.alBalanceToLiquor - v.alBalanceToMud) / v.alBalanceIn).toBeLessThan(1e-6);
    const dV = d.V - V0; const expV = (v.wIn - v.wOut) * dt / 3600;
    expect(Math.abs(dV - expV) / Math.abs(expV)).toBeLessThan(1e-6);
    const dM = d.Ms - M0; const expM = (v.makeup - v.makeupNeed) * dt / 3600;
    expect(Math.abs(dM - expM)).toBeLessThan(1e-9 + 1e-6 * Math.abs(expM));
  });
  test('hydrate stoichiometry 1.530 t Al(OH)3 per t Al2O3', () => {
    const e = new Engine();
    expect(e.values.hydrateRate / e.values.hydratePH).toBeCloseTo(1.53, 3);
    expect(P.hydratePerAlumina).toBeCloseTo((2 * 78.0) / 102.0, 2);
  });
});

describe('control directions (cause -> effect sign)', () => {
  const base = new Engine().values;
  test('more feed -> more production and more mud', () => {
    const v = runWith('feedRate', 800);
    expect(v.production).toBeGreaterThan(base.production);
    expect(v.mudRate).toBeGreaterThan(base.mudRate);
  });
  test('higher digester pressure -> higher temperature and more live steam', () => {
    const v = runWith('digPressure', 3.0, 2);
    expect(v.digTemp).toBeGreaterThan(base.digTemp + 3);
    expect(v.liveSteam).toBeGreaterThan(base.liveSteam);
  });
  test('fill temperature has a yield optimum: 60 degC > 70 degC > 80 degC', () => {
    expect(spentAC(0.7, 60, 400, 1).ac).toBeLessThan(spentAC(0.7, 70, 400, 1).ac);
    expect(spentAC(0.7, 70, 400, 1).ac).toBeLessThan(spentAC(0.7, 80, 400, 1).ac);
    expect(spentAC(0.7, 50, 400, 1).ac).toBeGreaterThan(spentAC(0.7, 60, 400, 1).ac);
  });
  test('more seed -> lower spent A/C', () => {
    expect(spentAC(0.7, 70, 600, 1).ac).toBeLessThan(spentAC(0.7, 70, 300, 1).ac);
  });
  test('hotter calciner -> lower LOI, more alpha, lower BET, more fuel', () => {
    const v = runWith('calcTemp', 1080, 2);
    expect(v.loi).toBeLessThan(base.loi);
    expect(v.alpha).toBeGreaterThan(base.alpha);
    expect(v.bet).toBeLessThan(base.bet);
    expect(v.fuelPerT).toBeGreaterThan(base.fuelPerT);
  });
  test('less evaporation -> liquor level rises and caustic falls', () => {
    const v = runWith('evapSteam', 90, 12);
    expect(v.liquorLevel).toBeGreaterThan(base.liquorLevel + 3);
    expect(v.caustic).toBeLessThan(base.caustic);
  });
  test('low cooling water -> warmer fill and lower yield', () => {
    const v = runWith('cwFlow', 7000, 4);
    expect(v.fillTemp).toBeGreaterThan(base.fillTemp + 2);
    expect(v.yield).toBeLessThan(base.yield);
  });
  test('cooler PDS -> lower desilication -> heaters foul faster', () => {
    const v = runWith('slurryTemp', 88, 24);
    expect(v.desil).toBeLessThan(base.desil);
    expect(v.fouling).toBeGreaterThan(base.fouling);
  });
});

describe('troubleshooting scenarios raise their expected alarm', () => {
  for (const sc of SCENARIOS) {
    test(`${sc.id} ${sc.title} -> ${sc.expectAlarm} within ${sc.expectWithinH} h`, () => {
      const e = new Engine();
      e.command({ type: 'injectFault', id: sc.fault });
      let seen = false;
      for (let i = 0; i < sc.expectWithinH * 360 && !seen; i++) {
        e.step(10);
        seen = e.alarms.records.has(sc.expectAlarm);
      }
      expect(seen).toBe(true);
    });
    test(`${sc.id} watch variables exist`, () => {
      for (const w of sc.watch) expect(VARIABLES.some((v) => v.id === w)).toBe(true);
    });
  }
  test('SC-01 recovery: starting the standby restores feed', () => {
    const e = new Engine();
    e.command({ type: 'injectFault', id: 'pumpTrip' });
    hours(e, 1);
    expect(e.values.digFeed).toBeLessThan(600);
    expect(e.command({ type: 'setEquip', key: '300-PU-01A', on: true })).toMatch(/fault/);
    e.command({ type: 'setEquip', key: '300-PU-01S', on: true });
    hours(e, 1);
    expect(e.values.digFeed).toBeGreaterThan(690);
  });
});

describe('interlocks', () => {
  test('IL-01: test forces HH pressure, trips live steam, reset refused while cause present', () => {
    const e = new Engine();
    e.command({ type: 'testInterlock', id: 'IL-01' });
    e.step(2);
    expect(e.plant.interlocks['IL-01'].tripped).toBe(true);
    e.step(2);
    expect(e.values.liveSteam).toBe(0);
    expect(e.command({ type: 'resetInterlock', id: 'IL-01' })).toMatch(/cannot be reset/);
    hours(e, 0.1);
    expect(e.command({ type: 'resetInterlock', id: 'IL-01' })).toBeNull();
    e.step(2);
    expect(e.values.liveSteam).toBeGreaterThan(100);
  });
  test('IL-04 isolates a tank after 10 min and a sanded agitator cannot restart', () => {
    const e = new Engine();
    e.command({ type: 'injectFault', id: 'agitTrip' });
    hours(e, 0.2);
    expect(e.plant.interlocks['IL-04'].tripped).toBe(true);
    expect(e.plant.dyn.isolated[6]).toBe(true);
    hours(e, 3);
    e.command({ type: 'clearFault', id: 'agitTrip' });
    expect(e.command({ type: 'setEquip', key: '500-AG-07', on: true })).toMatch(/sanded/);
  });
  test('raising digester pressure SP above the HH limit trips IL-01 for real', () => {
    const e = new Engine();
    e.command({ type: 'setInput', id: 'digPressure', value: 4.6 });
    hours(e, 2);
    expect(e.plant.interlocks['IL-01'].tripped).toBe(true);
  });
});

describe('alarm state machine (ISA-18.2 style)', () => {
  const am = new AlarmManager([{ id: 'x', tag: 'TI-1', label: 'x', unit: '', area: '300', equip: '', dec: 1, range: [0, 100], limits: { H: 80 }, desc: '' }]);
  const noop = () => undefined;
  test('UNACK -> ACKED -> cleared on RTN; RTN_UNACK -> cleared on ack', () => {
    am.evaluate({ x: 85 }, 1, noop);
    expect(am.records.get('x.H')?.state).toBe('UNACK');
    am.ack('x.H');
    expect(am.records.get('x.H')?.state).toBe('ACKED');
    am.evaluate({ x: 70 }, 2, noop);
    expect(am.records.has('x.H')).toBe(false);
    am.evaluate({ x: 90 }, 3, noop);
    am.evaluate({ x: 60 }, 4, noop);
    expect(am.records.get('x.H')?.state).toBe('RTN_UNACK');
    am.ack('x.H');
    expect(am.records.has('x.H')).toBe(false);
  });
  test('deadband prevents chattering just below the limit', () => {
    am.evaluate({ x: 81 }, 5, noop);
    am.evaluate({ x: 79.5 }, 6, noop);
    expect(am.records.get('x.H')?.state).toBe('UNACK');
  });
});

describe('historian', () => {
  test('ring buffer keeps the newest samples and decimates', () => {
    const h = new Historian(['a'], 100, 1);
    for (let t = 0; t < 250; t++) h.maybeRecord(t, { a: t });
    expect(h.length).toBe(100);
    const s = h.series('a');
    expect(s[0].v).toBe(150);
    expect(s[s.length - 1].v).toBe(249);
    expect(h.series('a', 10).length).toBe(11);
    expect(h.series('a', Infinity, 20).length).toBeLessThanOrEqual(20);
  });
});
