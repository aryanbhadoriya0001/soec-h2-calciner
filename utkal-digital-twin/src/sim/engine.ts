/**
 * Simulation engine: owns the plant state, applies operator commands, faults and interlock
 * actions, steps the model, evaluates alarms and records history. No rendering code here; it
 * runs in a Web Worker (worker.ts) or on the main thread (bridge.ts fallback).
 */
import { VARIABLES } from '../data/variables';
import { AlarmManager } from './alarms';
import { Historian } from './historian';
import { initialDyn, stepPlant, type PlantData } from './model';
import { P } from './params';
import {
  DEFAULT_INPUTS, EQUIP_KEYS, type EquipState, type EventRecord, type FaultId, type FaultState,
  type InterlockId, type InterlockState, type SimCommand, type Snapshot,
} from './types';

/** Fault behaviour: ramp time (sim s) and the equipment item it fails, if any. */
export const FAULT_DEFS: Record<FaultId, { ramp: number; fails?: string; label: string }> = {
  pumpTrip: { ramp: 0, fails: '300-PU-01A', label: 'Digestion feed pump 300-PU-01A motor trip' },
  udBlock: { ramp: 7200, label: 'Decanter underflow line partially blocked (scale)' },
  hxFoul: { ramp: 3600, label: 'Accelerated scaling of digestion heaters' },
  boilerTrip: { ramp: 0, fails: '810-BL-01B', label: 'Boiler 810-BL-01B trip' },
  washValve: { ramp: 300, label: 'Wash-water control valve failed open' },
  ftBias: { ramp: 600, label: 'Digestion slurry flowmeter reading 18 % low' },
  cwPumpTrip: { ramp: 0, fails: '820-PU-01B', label: 'Cooling-water pump 820-PU-01B trip' },
  agitTrip: { ramp: 0, fails: '500-AG-07', label: 'Precipitator 7 agitator gearbox trip' },
  filterTear: { ramp: 3600, label: 'Security filter 420-FL-01A cloth tear' },
};

export const INTERLOCK_IDS: InterlockId[] = ['IL-01', 'IL-02', 'IL-03', 'IL-04', 'IL-05', 'IL-06', 'IL-07', 'IL-08'];

const STANDBY = new Set(['300-PU-01S', '420-FL-01D']);
const TRENDED = VARIABLES.filter((v) => v.trend).map((v) => v.id);

export class Engine {
  plant!: PlantData;
  alarms = new AlarmManager();
  historian = new Historian(TRENDED);
  events: EventRecord[] = [];
  values: Record<string, number> = {};
  speed = 60;
  paused = false;
  /** Rows recorded since the last drain (for the worker to post). */
  private pendingRows: number[][] = [];

  constructor(warmupHours = 24) {
    this.reset(warmupHours);
  }

  reset(warmupHours = 24): void {
    const equip: Record<string, EquipState> = {};
    for (const k of EQUIP_KEYS) equip[k] = { cmd: !STANDBY.has(k), failed: false, run: !STANDBY.has(k) };
    const faults = {} as Record<FaultId, FaultState>;
    for (const f of Object.keys(FAULT_DEFS) as FaultId[]) faults[f] = { active: false, sev: 0, ramp: FAULT_DEFS[f].ramp, since: 0 };
    const interlocks = {} as Record<InterlockId, InterlockState>;
    for (const id of INTERLOCK_IDS) interlocks[id] = { tripped: false, cause: false, testUntil: -1, at: 0, detail: '' };
    this.plant = {
      t: 0, inputs: { ...DEFAULT_INPUTS }, modes: { evap: 'MAN', makeup: 'AUTO' }, makeupOut: 11,
      equip, faults, interlocks, dyn: initialDyn(),
    };
    this.alarms.clear();
    this.historian.reset();
    this.events = [];
    this.pendingRows = [];
    // Warm-up: settle the dynamic states at the default operating point without alarms or history.
    const quiet = () => undefined;
    for (let s = 0; s < warmupHours * 360; s++) {
      this.updateRun();
      this.values = stepPlant(this.plant, 10, quiet);
    }
    this.plant.t = 0;
    this.log('info', 'Simulation started at the illustrative default operating point (all values [A]).');
  }

  private log(kind: EventRecord['kind'], text: string): void {
    this.events.push({ t: this.plant.t, kind, text });
    if (this.events.length > 400) this.events.splice(0, this.events.length - 400);
  }

  /** Running = commanded, not failed, and not held off by a latched interlock. */
  private updateRun(): void {
    const e = this.plant.equip;
    for (const k of Object.keys(e)) e[k].run = e[k].cmd && !e[k].failed;
  }

  command(c: SimCommand): string | null {
    const p = this.plant;
    switch (c.type) {
      case 'setInput': {
        const old = p.inputs[c.id];
        p.inputs[c.id] = c.value;
        this.log('op', `Operator: ${c.id} SP ${round(old)} -> ${round(c.value)}`);
        return null;
      }
      case 'setEquip': {
        const it = p.equip[c.key];
        if (!it) return `Unknown item ${c.key}`;
        if (c.on) {
          if (it.failed) {
            this.log('op', `Start ${c.key} refused: equipment fault present`);
            return `${c.key} cannot start: fault present (clear the fault first, or use the standby)`;
          }
          if (c.key.startsWith('500-AG-')) {
            const i = Number(c.key.slice(-2)) - 1;
            if (p.dyn.settled[i] > P.sandedLimit) {
              this.log('op', `Start ${c.key} refused: overload, settled solids ${p.dyn.settled[i].toFixed(0)} %`);
              return `${c.key} tripped on overload at start: ${p.dyn.settled[i].toFixed(0)} % solids settled (tank sanded)`;
            }
          }
        }
        it.cmd = c.on;
        it.note = c.on ? undefined : 'stopped by operator';
        this.log('op', `Operator: ${c.on ? 'start' : 'stop'} ${c.key}`);
        return null;
      }
      case 'setMode':
        p.modes[c.loop] = c.mode;
        if (c.loop === 'evap' && c.mode === 'AUTO') p.dyn.evapI = (this.values.evapSteam ?? 137) - 137;
        if (c.loop === 'evap' && c.mode === 'MAN') p.inputs.evapSteam = Math.round(this.values.evapSP ?? p.inputs.evapSteam);
        if (c.loop === 'makeup' && c.mode === 'MAN') p.makeupOut = this.values.makeup ?? p.makeupOut;
        if (c.loop === 'makeup' && c.mode === 'AUTO') p.dyn.makeupI = (this.values.makeup ?? 0) - (this.values.makeupNeed ?? 0);
        this.log('op', `Operator: ${c.loop === 'evap' ? 'LIC-610/FIC-601' : 'AIC-611'} to ${c.mode}`);
        return null;
      case 'setMakeupOut':
        p.makeupOut = c.value;
        this.log('op', `Operator: AIC-611 MAN output ${c.value.toFixed(1)} t/h`);
        return null;
      case 'injectFault': {
        const f = p.faults[c.id];
        f.active = true;
        f.sev = f.ramp === 0 ? 1 : 0;
        f.since = p.t;
        const def = FAULT_DEFS[c.id];
        if (def.fails) {
          p.equip[def.fails].failed = true;
          p.equip[def.fails].cmd = false;
          p.equip[def.fails].note = 'tripped (fault)';
          this.log('trip', `${def.fails} tripped`);
        }
        this.log('fault', `Scenario fault injected: ${def.label}`);
        return null;
      }
      case 'clearFault': {
        const f = p.faults[c.id];
        f.active = false;
        f.sev = 0;
        const def = FAULT_DEFS[c.id];
        if (def.fails) {
          p.equip[def.fails].failed = false;
          p.equip[def.fails].note = 'fault cleared, ready to start';
        }
        this.log('fault', `Fault cleared (simulated repair): ${def.label}`);
        return null;
      }
      case 'ack':
        if (this.alarms.ack(c.id)) this.log('ack', `Alarm acknowledged: ${c.id}`);
        return null;
      case 'ackAll':
        this.alarms.ackAll();
        this.log('ack', 'All alarms acknowledged');
        return null;
      case 'shelve':
        this.alarms.shelve(c.id, c.on);
        this.log('op', `${c.on ? 'Shelved' : 'Unshelved'} ${c.id}`);
        return null;
      case 'testInterlock': {
        const il = p.interlocks[c.id];
        il.testUntil = p.t + 120;
        if (c.id === 'IL-04') {
          // test by stopping agitator 12 for longer than the IL-04 delay
          p.dyn.stoppedFor[11] = P.il04Delay;
          p.equip['500-AG-12'].cmd = false;
          p.equip['500-AG-12'].note = 'stopped for IL-04 test';
        }
        this.log('info', `Interlock test (simulated initiator) started: ${c.id}`);
        return null;
      }
      case 'resetInterlock': {
        const il = p.interlocks[c.id];
        if (!il.tripped) return `${c.id} is not tripped`;
        if (il.cause) return `${c.id} cannot be reset: initiating condition still present (${il.detail})`;
        il.tripped = false;
        if (c.id === 'IL-04') {
          p.dyn.isolated = p.dyn.isolated.map((iso, i) => iso && !p.equip[`500-AG-${String(i + 1).padStart(2, '0')}`].run);
        }
        this.log('reset', `${c.id} reset by operator`);
        return null;
      }
      case 'descale':
        p.dyn.descaleLeft = 6;
        if (p.faults.hxFoul.active) {
          p.faults.hxFoul.active = false;
          p.faults.hxFoul.sev = 0;
        }
        this.log('op', 'Heater descaling started (one heater set at a time, simulated 6 h)');
        return null;
      case 'setSpeed':
        this.speed = Math.max(0, Math.min(3600, c.speed));
        return null;
      case 'pause':
        this.paused = c.on;
        return null;
      case 'reset':
        this.reset();
        return null;
    }
  }

  /** Advance by real seconds (scaled by speed). Steps are at most 2 sim seconds. */
  advance(realDt: number): void {
    if (this.paused) return;
    const simDt = Math.min(realDt, 0.25) * this.speed;
    const n = Math.max(1, Math.ceil(simDt / 2));
    const dt = simDt / n;
    for (let i = 0; i < n; i++) this.step(dt);
  }

  step(dt: number): void {
    const p = this.plant;
    for (const f of Object.values(p.faults)) if (f.active && f.ramp > 0) f.sev = Math.min(1, f.sev + dt / f.ramp);
    this.applyInterlockActions();
    this.updateRun();
    p.t += dt;
    this.values = stepPlant(p, dt, (e) => this.log(e.kind, e.text));
    this.alarms.evaluate(this.values, p.t, (e) => this.log(e.kind, e.text));
    const row = this.historian.maybeRecord(p.t, this.values);
    if (row) {
      this.pendingRows.push(row);
      if (this.pendingRows.length > 2000) this.pendingRows.shift();
    }
  }

  /** Final elements driven by latched interlocks (in addition to those inside the model). */
  private applyInterlockActions(): void {
    const p = this.plant;
    const stop = (k: string, why: string) => {
      if (p.equip[k].cmd) {
        p.equip[k].cmd = false;
        p.equip[k].note = why;
      }
    };
    if (p.interlocks['IL-05'].tripped) stop('700-CL-01A', 'fuel tripped by IL-05 (BMS)');
    if (p.interlocks['IL-06'].tripped) {
      stop('700-CL-01A', 'fuel and feed tripped by IL-06');
      stop('700-FN-01A', 'ID fan trip (IL-06 test)');
    }
    if (p.interlocks['IL-07'].tripped) stop('100-CV-04', 'stopped by IL-07 pull-cord');
  }

  drainRows(): number[][] {
    const r = this.pendingRows;
    this.pendingRows = [];
    return r;
  }

  snapshot(): Snapshot {
    const p = this.plant;
    return {
      t: p.t,
      speed: this.speed,
      paused: this.paused,
      values: { ...this.values },
      inputs: { ...p.inputs },
      modes: { ...p.modes },
      makeupOut: p.makeupOut,
      equip: structuredCloneSafe(p.equip),
      faults: structuredCloneSafe(p.faults),
      interlocks: structuredCloneSafe(p.interlocks),
      alarms: this.alarms.list().map((a) => ({ ...a })),
      events: this.events.slice(-150),
      settled: [...p.dyn.settled],
      isolated: [...p.dyn.isolated],
    };
  }
}

function round(x: number): string {
  return Math.abs(x) >= 100 ? x.toFixed(0) : x.toFixed(2);
}

function structuredCloneSafe<T>(o: T): T {
  return JSON.parse(JSON.stringify(o)) as T;
}
