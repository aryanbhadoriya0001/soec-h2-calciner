/** UI-side engine client: promise RPC to the worker plus a zustand store for live data. */
import { create } from "zustand";
import type { Summary } from "./summarise";
import type { DynamicPlant, TagMeta } from "../../sim/dynamics/plant";

export type Snapshot = ReturnType<DynamicPlant["snapshot"]>;
export interface Trend { t: number[]; series: Record<string, number[]> }

const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
let seq = 0;
const pending = new Map<number, { res: (v: any) => void; rej: (e: Error) => void; onProgress?: (p: Progress) => void }>();
export interface Progress { done: number; total: number; label: string }

interface Store {
  ready: boolean; error: string | null; base: Summary | null; meta: Record<string, TagMeta>; areas: Record<string, string>;
  snap: Snapshot | null; trend: Trend | null; running: boolean; speed: number; initMs: number;
}
export const useEngine = create<Store>(() => ({ ready: false, error: null, base: null, meta: {}, areas: {}, snap: null, trend: null, running: true, speed: 10, initMs: 0 }));

worker.onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.tick) { useEngine.setState({ snap: m.tick }); return; }
  if (m.trend) { useEngine.setState({ trend: m.trend }); return; }
  const p = pending.get(m.id); if (!p) return;
  if (m.progress) { p.onProgress?.(m.progress); return; }
  pending.delete(m.id);
  if (m.ok) p.res(m.data); else p.rej(new Error(m.error));
};
worker.onerror = (e) => useEngine.setState({ error: e.message || "engine worker failed to load" });

export function call<T = any>(type: string, payload?: unknown, onProgress?: (p: Progress) => void): Promise<T> {
  const id = ++seq;
  return new Promise<T>((res, rej) => { pending.set(id, { res, rej, onProgress }); worker.postMessage({ id, type, payload }); });
}

call("init").then((d: any) => useEngine.setState({ ready: true, base: d.summary, meta: d.meta, areas: d.areas, initMs: d.ms }))
  .catch((e: Error) => useEngine.setState({ error: e.message }));

export const clock = {
  play: () => { useEngine.setState({ running: true }); return call("clock", { running: true }); },
  pause: () => { useEngine.setState({ running: false }); return call("clock", { running: false }); },
  speed: (s: number) => { useEngine.setState({ speed: s }); return call("clock", { speed: s }); },
  reset: () => call("clock", { reset: true }),
};
