/**
 * Connects the UI to the simulation. Prefers a Web Worker; falls back to running the engine
 * on the main thread if workers are unavailable (e.g. blocked by a content-security policy).
 */
import { create } from 'zustand';
import { VARIABLES } from '../data/variables';
import { Historian } from './historian';
import type { AlarmRecord, EventRecord, SimCommand, Snapshot } from './types';

/** Stable empty arrays for selectors (a new [] each call would re-render forever). */
export const EMPTY_ALARMS: AlarmRecord[] = [];
export const EMPTY_EVENTS: EventRecord[] = [];

interface SimStore {
  snap: Snapshot | null;
  histVersion: number;
  runner: 'worker' | 'main' | 'starting';
  toast: { text: string; n: number } | null;
}

export const useSim = create<SimStore>(() => ({ snap: null, histVersion: 0, runner: 'starting', toast: null }));

export const history = new Historian(VARIABLES.filter((v) => v.trend).map((v) => v.id));

let worker: Worker | null = null;
let mainEngine: import('./engine').Engine | null = null;
let seq = 0;
const pending = new Map<number, (r: string | null) => void>();

function onSnap(snap: Snapshot, rows: number[][]): void {
  const prev = useSim.getState().snap;
  if (prev && snap.t + 1 < prev.t) history.reset();
  for (const r of rows) history.push(r);
  useSim.setState((s) => ({ snap, histVersion: rows.length ? s.histVersion + 1 : s.histVersion }));
}

function toast(text: string): void {
  useSim.setState((s) => ({ toast: { text, n: (s.toast?.n ?? 0) + 1 } }));
}

async function startMain(): Promise<void> {
  const { Engine } = await import('./engine');
  const eng = new Engine();
  mainEngine = eng;
  useSim.setState({ runner: 'main' });
  let last = performance.now();
  setInterval(() => {
    const now = performance.now();
    eng.advance((now - last) / 1000);
    last = now;
    onSnap(eng.snapshot(), eng.drainRows());
  }, 100);
  onSnap(eng.snapshot(), eng.drainRows());
}

export function startSimulation(): void {
  if (worker || mainEngine) return;
  try {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    let alive = false;
    const timer = setTimeout(() => {
      if (!alive) {
        worker?.terminate();
        worker = null;
        void startMain();
      }
    }, 4000);
    worker.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (!alive) {
        alive = true;
        clearTimeout(timer);
        useSim.setState({ runner: 'worker' });
      }
      if (m.type === 'snap') onSnap(m.snap as Snapshot, m.rows as number[][]);
      else if (m.type === 'result') {
        pending.get(m.id)?.(m.res);
        pending.delete(m.id);
      }
    };
    worker.onerror = () => {
      if (!alive) {
        clearTimeout(timer);
        worker?.terminate();
        worker = null;
        void startMain();
      }
    };
  } catch {
    worker = null;
    void startMain();
  }
}

/** Send a command; resolves with an error message or null. Errors are also shown as a toast. */
export function send(cmd: SimCommand): Promise<string | null> {
  const done = (r: string | null) => {
    if (r) toast(r);
    return r;
  };
  if (mainEngine) {
    const r = mainEngine.command(cmd);
    onSnap(mainEngine.snapshot(), mainEngine.drainRows());
    return Promise.resolve(done(r));
  }
  if (!worker) return Promise.resolve(done('Simulation is still starting'));
  const id = ++seq;
  return new Promise((resolve) => {
    pending.set(id, (r) => resolve(done(r)));
    worker!.postMessage({ id, cmd });
  });
}

/** Non-reactive accessor for render loops. */
export const simValue = (id: string): number => useSim.getState().snap?.values[id] ?? NaN;
export const equipRunning = (key: string): boolean => useSim.getState().snap?.equip[key]?.run ?? true;
