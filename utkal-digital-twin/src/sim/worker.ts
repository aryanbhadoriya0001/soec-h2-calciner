/// <reference lib="webworker" />
/** Runs the simulation off the main thread and posts snapshots at about 10 Hz. */
import { Engine } from './engine';
import type { SimCommand } from './types';

const engine = new Engine();
let last = performance.now();

function post(): void {
  postMessage({ type: 'snap', snap: engine.snapshot(), rows: engine.drainRows() });
}

setInterval(() => {
  const now = performance.now();
  engine.advance((now - last) / 1000);
  last = now;
  post();
}, 100);

self.onmessage = (e: MessageEvent<{ id: number; cmd: SimCommand }>) => {
  const res = engine.command(e.data.cmd);
  postMessage({ type: 'result', id: e.data.id, res });
  post();
};

post();
