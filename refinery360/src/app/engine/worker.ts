/// <reference lib="webworker" />
/**
 * Engine worker: all simulation runs here so the UI never blocks.
 *  - steady-state flowsheet (runRefinery) on request
 *  - the dynamic training plant, stepped in real time x speed, streamed as snapshots
 *  - heavy analyses (LP, Pareto, tornado, fouling, cause-and-effect) with progress
 */
import { runRefinery, DEFAULT_CONFIG, RefineryConfig, RefineryResult } from "../../sim/flowsheet/refinery";
import { calibrateDynamics, DynCalibration } from "../../sim/dynamics/calibrate";
import { DynamicPlant, FaultId, AREAS } from "../../sim/dynamics/plant";
import { summarise } from "./summarise";
import { buildDeltaBase, solveSlateLP, verifyLP, co2Tradeoff, paretoSearch, tornado, DeltaBase, LOADS, AVAILABILITY } from "../../sim/analysis/optimise";
import { cduEnergyTargets, foulingEconomics, energySummary } from "../../sim/analysis/energy";
import { environmentSummary, compareEnvironment } from "../../sim/analysis/environment";
import { SCENARIOS, steadyImpact, downstreamTrace, scenarioById } from "../../sim/analysis/scenarios";
import { causeEffectMatrix } from "../../sim/analysis/causeEffect";
import { minimalCutSets, importance, ftProbability, rpn, equipmentAvailability } from "../../sim/analysis/rca";
import { tune, identifyFopdt, simulateLoop } from "../../sim/dynamics/tuning";

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let base: RefineryResult;
let cal: DynCalibration;
let plant: DynamicPlant;
let running = true, speed = 10;
let watch: string[] = [];
let db: DeltaBase | null = null;
const cache = new Map<string, unknown>();

const post = (m: unknown) => ctx.postMessage(m);
const progress = (id: number) => (done: number, total: number, label: string) => post({ id, progress: { done, total, label } });

function newPlant() { plant = new DynamicPlant(cal); plant.step(300); }

function init() {
  const t0 = performance.now();
  base = runRefinery(DEFAULT_CONFIG);
  cal = calibrateDynamics(base);
  newPlant();
  const meta = plant.meta;
  return { summary: summarise(base), meta, areas: AREAS, ms: performance.now() - t0 };
}

// real-time loop: 5 ticks per second
setInterval(() => {
  if (!plant) return;
  if (running) plant.step(Math.max(1, Math.round(speed / 5)));
  post({ tick: plant.snapshot() });
}, 200);
setInterval(() => { if (plant && watch.length) post({ trend: plant.trend(watch, 4 * 3600) }); }, 1000);

const scenarioView = (s: (typeof SCENARIOS)[number]) => {
  const { steady, faultTree, fmea, ...rest } = s;
  return { ...rest, hasSteady: !!steady, faultTree, fmea: fmea.map((r) => ({ ...r, rpn: rpn(r) })), cutSets: minimalCutSets(faultTree), importance: importance(faultTree), pTop: ftProbability(faultTree) };
};

async function handle(id: number, type: string, p: any): Promise<unknown> {
  switch (type) {
    case "init": return init();
    case "steady": { const r = runRefinery(p as RefineryConfig); return summarise(r); }
    case "clock": if (p.running !== undefined) running = p.running; if (p.speed) speed = p.speed; if (p.reset) newPlant(); if (p.step) plant.step(p.step); return { running, speed };
    case "watch": watch = p.tags; return true;
    case "fault": if (p.severity > 0) plant.setFault(p.id as FaultId, p.severity); else plant.clearFault(p.id as FaultId); return true;
    case "clearFaults": for (const k of Object.keys(plant.faults)) plant.clearFault(k as FaultId); return true;
    case "pid": {
      const c = plant.pids[p.tag]; if (!c) throw new Error("no controller " + p.tag);
      if (p.mode) c.setMode(p.mode); if (p.sp !== undefined) c.sp = p.sp; if (p.op !== undefined) c.op = p.op;
      if (p.tuning) Object.assign(c.tuning, p.tuning); return true;
    }
    case "input": Object.assign(plant.inputs, p); return true;
    case "ack": if (p.key) plant.alarms.ack(p.key, plant.t); else plant.alarms.ackAll(plant.t); return true;
    case "shelve": plant.alarms.shelve(p.key, plant.t, p.duration ?? 1800); return true;
    case "sensorFault": plant.setSensorFault(p.tag, p.fault, p.arg ?? 0); return true;
    case "scenarios": return SCENARIOS.map(scenarioView);
    case "scenarioImpact": {
      const key = "imp:" + p.id; if (cache.has(key)) return cache.get(key);
      const s = scenarioById(p.id as FaultId);
      const imp = steadyImpact(base, s);
      if (!imp) return { rows: [], failedSpecs: [], newWarnings: [], trace: downstreamTrace(base, s.sankeyNode) };
      const out = { rows: imp.table, failedSpecs: imp.failedSpecs, newWarnings: imp.newWarnings, trace: downstreamTrace(base, s.sankeyNode) };
      cache.set(key, out); return out;
    }
    case "causeEffect": { if (!cache.has("ce")) cache.set("ce", causeEffectMatrix(cal, 3)); return cache.get("ce"); }
    case "lp": {
      if (!db) db = buildDeltaBase(DEFAULT_CONFIG, 150, progress(id), base);
      const lp = solveSlateLP(db, { avail: p?.avail, caps: p?.caps });
      if (lp.status !== "optimal") return { status: lp.status };
      const v = verifyLP(DEFAULT_CONFIG, lp);
      return { lp, verify: { margin: v.margin, co2: v.co2, loads: v.loads, failedSpecs: v.failedSpecs, summary: summarise(v.result) }, tradeoff: co2Tradeoff(db, 10), db: { crudes: db.crudes, x0: db.x0, d: db.d, caps: db.caps, base: db.base }, loads: LOADS.map(({ key, label, unit }) => ({ key, label, unit })), avail: AVAILABILITY };
    }
    case "pareto": { const k = "pareto"; if (!cache.has(k)) cache.set(k, paretoSearch(p?.n ?? 24, 7, DEFAULT_CONFIG, progress(id))); return cache.get(k); }
    case "tornado": { const k = "tornado"; if (!cache.has(k)) cache.set(k, tornado(DEFAULT_CONFIG, progress(id), base)); return cache.get(k); }
    case "energy": {
      const k = "energy" + p.dTmin; if (cache.has(k)) return cache.get(k);
      const t = cduEnergyTargets(base, p.dTmin ?? 20);
      const out = { targets: { ...t, pinch: { ...t.pinch, intervals: undefined } }, summary: energySummary(base) };
      cache.set(k, out); return out;
    }
    case "fouling": { if (!cache.has("foul")) cache.set("foul", foulingEconomics(base)); return cache.get("foul"); }
    case "environment": {
      if (cache.has("env")) return cache.get("env");
      const cases = [{ name: "Base case", result: base }];
      const add = (name: string, c: Partial<RefineryConfig>) => { try { cases.push({ name, result: runRefinery({ ...DEFAULT_CONFIG, ...c }) }); } catch { /* skip */ } };
      add("Heavier slate (40 % heavy sour)", { slate: { LSW: 0.2, MSO: 0.4, HSO: 0.4 } });
      add("Lighter slate (60 % light sweet)", { slate: { LSW: 0.6, MSO: 0.3, HSO: 0.1 } });
      add("Max petrochemicals (all light naphtha to cracker)", { route: { ...DEFAULT_CONFIG.route, lnToCracker: 1 } });
      add("Fouled preheat (3x design)", { cduFouling: 3 });
      const out = { env: environmentSummary(base), compare: compareEnvironment(cases) };
      cache.set("env", out); return out;
    }
    case "reliability": return equipmentAvailability();
    case "tuning": {
      const m = { K: p.K, tau: p.tau, theta: p.theta };
      const tn = tune(m, p.rule, p.tauc);
      const sim = simulateLoop(m, tn, { tEnd: p.tEnd ?? 600 });
      return { tuning: tn, sim };
    }
    case "identify": return identifyFopdt(p.t, p.y, p.du);
    default: throw new Error("unknown request " + type);
  }
}

ctx.onmessage = async (e: MessageEvent) => {
  const { id, type, payload } = e.data;
  try { post({ id, ok: true, data: await handle(id, type, payload) }); }
  catch (err) { post({ id, ok: false, error: (err as Error).message }); }
};
