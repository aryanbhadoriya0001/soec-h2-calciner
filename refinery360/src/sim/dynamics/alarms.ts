/**
 * Alarm management for the training simulator, following the concepts of ISA-18.2 / EEMUA 191 [L]
 * (R-ISA182-2016, R-EEMUA191-2013): absolute limits (HH/H/L/LL), deadband, on-delay, priorities, the
 * alarm state machine (NORMAL -> UNACK -> ACK -> RTN-UNACK -> NORMAL), shelving, and performance KPIs
 * (alarm rate per 10 min, standing alarms, chattering).
 *
 * Limits and priorities are illustrative [A]. This is not an alarm philosophy for any real plant.
 */
export type AlarmLevel = "HH" | "H" | "L" | "LL";
export type Priority = "critical" | "high" | "medium" | "low";
export type AlarmState = "NORMAL" | "UNACK" | "ACK" | "RTN_UNACK" | "SHELVED";

export interface AlarmDef { tag: string; level: AlarmLevel; limit: number; priority: Priority; deadband: number; onDelay: number; message: string; unit?: string }
export interface AlarmRecord { def: AlarmDef; state: AlarmState; active: boolean; since: number; pending: number; count: number; lastActivated: number; shelvedUntil: number }
export interface AlarmEvent { t: number; tag: string; level: AlarmLevel; priority: Priority; kind: "ACTIVE" | "RTN" | "ACK" | "SHELVE" | "UNSHELVE"; value: number; message: string }

const key = (d: { tag: string; level: AlarmLevel }) => `${d.tag}.${d.level}`;

export class AlarmManager {
  records = new Map<string, AlarmRecord>();
  events: AlarmEvent[] = [];
  private activations: number[] = [];
  constructor(defs: AlarmDef[] = []) { for (const d of defs) this.add(d); }
  add(d: AlarmDef) { this.records.set(key(d), { def: d, state: "NORMAL", active: false, since: 0, pending: 0, count: 0, lastActivated: -1e9, shelvedUntil: 0 }); }

  private violated(d: AlarmDef, v: number, active: boolean) {
    // deadband: an active alarm clears only when the value is back inside by the deadband
    switch (d.level) {
      case "HH": case "H": return active ? v > d.limit - d.deadband : v > d.limit;
      case "L": case "LL": return active ? v < d.limit + d.deadband : v < d.limit;
    }
  }

  /** Evaluate all alarms at time t with the current tag values (PVs as displayed, i.e. what the operator sees). */
  scan(t: number, h: number, values: Record<string, number>, bad: Record<string, boolean> = {}) {
    for (const r of this.records.values()) {
      const v = values[r.def.tag];
      if (v === undefined) continue;
      if (r.state === "SHELVED") {
        if (t >= r.shelvedUntil) { r.state = r.active ? "UNACK" : "NORMAL"; this.log(t, r, "UNSHELVE", v); }
        else { r.active = this.violated(r.def, v, r.active); continue; }
      }
      const vio = !bad[r.def.tag] && this.violated(r.def, v, r.active);
      if (vio && !r.active) {
        r.pending += h;
        if (r.pending >= r.def.onDelay) {
          r.active = true; r.since = t; r.count++; r.pending = 0;
          r.state = "UNACK"; r.lastActivated = t; this.activations.push(t);
          this.log(t, r, "ACTIVE", v);
        }
      } else if (!vio) {
        r.pending = 0;
        if (r.active) {
          r.active = false;
          r.state = r.state === "ACK" ? "NORMAL" : "RTN_UNACK";
          this.log(t, r, "RTN", v);
        }
      }
    }
    while (this.activations.length && this.activations[0] < t - 600) this.activations.shift();
  }
  private log(t: number, r: AlarmRecord, kind: AlarmEvent["kind"], v: number) {
    this.events.push({ t, tag: r.def.tag, level: r.def.level, priority: r.def.priority, kind, value: v, message: r.def.message });
    if (this.events.length > 5000) this.events.splice(0, 1000);
  }
  ack(k: string, t: number) {
    const r = this.records.get(k); if (!r) return;
    if (r.state === "UNACK") r.state = "ACK"; else if (r.state === "RTN_UNACK") r.state = "NORMAL"; else return;
    this.log(t, r, "ACK", NaN);
  }
  ackAll(t: number) { for (const k of this.records.keys()) this.ack(k, t); }
  shelve(k: string, t: number, duration: number) {
    const r = this.records.get(k); if (!r) return;
    r.state = "SHELVED"; r.shelvedUntil = t + duration; this.log(t, r, "SHELVE", NaN);
  }
  /** Alarms to show in the summary: active or unacknowledged, sorted by priority then time. */
  summary() {
    const rank: Record<Priority, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    return [...this.records.entries()].filter(([, r]) => r.active || r.state === "UNACK" || r.state === "RTN_UNACK" || r.state === "SHELVED")
      .map(([k, r]) => ({ key: k, tag: r.def.tag, level: r.def.level, priority: r.def.priority, state: r.state, active: r.active, since: r.since, message: r.def.message, limit: r.def.limit, unit: r.def.unit ?? "" }))
      .sort((a, b) => rank[a.priority] - rank[b.priority] || b.since - a.since);
  }
  /** EEMUA 191-style KPIs: activations in the last 10 min, standing (active > 10 min), chattering (>= 3 activations of one alarm in 1 min). */
  kpis(t: number) {
    let standing = 0, chattering = 0;
    for (const r of this.records.values()) {
      if (r.active && t - r.since > 600) standing++;
      const recent = this.events.filter((e) => e.kind === "ACTIVE" && e.tag === r.def.tag && e.level === r.def.level && e.t > t - 60).length;
      if (recent >= 3) chattering++;
    }
    return { per10min: this.activations.length, standing, chattering, active: [...this.records.values()].filter((r) => r.active).length };
  }
  reset() { for (const r of this.records.values()) { r.state = "NORMAL"; r.active = false; r.pending = 0; r.count = 0; } this.events = []; this.activations = []; }
}
