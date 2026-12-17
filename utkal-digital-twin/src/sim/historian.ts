/**
 * Ring-buffer historian. One Float64Array per variable plus a time array.
 * Samples are taken every `interval` sim seconds; `capacity` samples are kept.
 */
export class Historian {
  readonly ids: string[];
  readonly capacity: number;
  readonly interval: number;
  private times: Float64Array;
  private data: Float64Array[];
  private head = 0;
  private size = 0;
  private lastT = -Infinity;

  constructor(ids: string[], capacity = 2160, interval = 10) {
    this.ids = ids;
    this.capacity = capacity;
    this.interval = interval;
    this.times = new Float64Array(capacity);
    this.data = ids.map(() => new Float64Array(capacity));
  }

  /** Record a sample if the interval has passed. Returns the sample row or null. */
  maybeRecord(t: number, values: Record<string, number>): number[] | null {
    if (t - this.lastT < this.interval) return null;
    this.lastT = t;
    const row = [t, ...this.ids.map((id) => values[id] ?? NaN)];
    this.push(row);
    return row;
  }

  /** Append a row [t, v0, v1, ...] (used by the main thread to mirror the worker). */
  push(row: number[]): void {
    const i = this.head;
    this.times[i] = row[0];
    for (let k = 0; k < this.ids.length; k++) this.data[k][i] = row[k + 1];
    this.head = (this.head + 1) % this.capacity;
    this.size = Math.min(this.size + 1, this.capacity);
    this.lastT = row[0];
  }

  get length(): number {
    return this.size;
  }

  /** Series for one variable over the last `window` sim seconds, oldest first, decimated to <= maxPoints. */
  series(id: string, window = Infinity, maxPoints = 400): { t: number; v: number }[] {
    const k = this.ids.indexOf(id);
    if (k < 0 || this.size === 0) return [];
    const start = (this.head - this.size + this.capacity) % this.capacity;
    const tEnd = this.times[(this.head - 1 + this.capacity) % this.capacity];
    const out: { t: number; v: number }[] = [];
    let first = 0;
    for (let n = 0; n < this.size; n++) {
      const i = (start + n) % this.capacity;
      if (tEnd - this.times[i] <= window) { first = n; break; }
    }
    const count = this.size - first;
    const step = Math.max(1, Math.ceil(count / maxPoints));
    for (let n = first; n < this.size; n += step) {
      const i = (start + n) % this.capacity;
      out.push({ t: this.times[i], v: this.data[k][i] });
    }
    return out;
  }

  reset(): void {
    this.head = 0;
    this.size = 0;
    this.lastT = -Infinity;
  }
}
