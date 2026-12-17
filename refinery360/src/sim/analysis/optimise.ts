/**
 * Optimisation centre (Layer 4: analytics and optimisation).
 *
 * A. Crude-slate LP by the industry "delta-base" method: the rigorous flowsheet is run at the base slate and
 *    with each crude increased by D t/h; the differences give marginal yields/loads/margin per tonne of each
 *    crude (a linearisation valid near the base). The LP maximises margin subject to unit capacities and crude
 *    availability; its duals are the shadow prices of the capacities. The LP optimum is then re-run through
 *    the non-linear flowsheet to show the linearisation error and any specification consequences.
 * B. epsilon-constraint trade-off margin vs CO2 from the LP (fast), validated at selected points.
 * C. Operating-variable Pareto search (margin vs CO2) by Latin-hypercube sampling of the full flowsheet.
 * D. One-at-a-time sensitivity (tornado) of margin, CO2 and hydrogen to key variables.
 * Capacities and availabilities are illustrative [A]; prices are [O] placeholders.
 */
import { runRefinery, RefineryConfig, RefineryResult, DEFAULT_CONFIG } from "../flowsheet/refinery";
import { simplexMax, latinHypercube } from "../core/numerics";

type Progress = (done: number, total: number, label: string) => void;

export interface LoadDef { key: string; label: string; unit: string; get: (r: RefineryResult) => number }
export const LOADS: LoadDef[] = [
  { key: "cdu", label: "CDU charge", unit: "t/h", get: (r) => r.config.crudeRate },
  { key: "coker", label: "Coker feed", unit: "t/h", get: (r) => (r.units["U-400"]?.inlets.feed.mass ?? 0) * 3.6 },
  { key: "fcc", label: "FCC feed", unit: "t/h", get: (r) => r.units.FCC.inlets.feed.mass * 3.6 },
  { key: "hcu", label: "Hydrocracker fresh feed", unit: "t/h", get: (r) => r.units["U-300"].inlets.fresh.mass * 3.6 },
  { key: "dhdt", label: "Diesel hydrotreater feed", unit: "t/h", get: (r) => r.units["U-330"].inlets.feed.mass * 3.6 },
  { key: "smr", label: "SMR hydrogen", unit: "t/h", get: (r) => r.h2.smr },
  { key: "sru", label: "Sulphur recovery", unit: "t/d", get: (r) => (r.products.find((p) => p.key === "sulphur")?.tph ?? 0) * 24 },
];
export const CAPACITY_MARGIN = 1.1; // design capacities = 110 % of base-case loads [A]
export const AVAILABILITY: Record<string, number> = { LSW: 700, MSO: 1000, HSO: 700 }; // t/h [A]

function slateRun(base: RefineryConfig, tph: Record<string, number>) {
  const tot = Object.values(tph).reduce((a, b) => a + b, 0);
  return runRefinery({ ...base, crudeRate: tot, slate: Object.fromEntries(Object.entries(tph).map(([k, v]) => [k, v / tot])) });
}

export interface DeltaBase { crudes: string[]; x0: number[]; base: { margin: number; co2: number; loads: number[] }; d: { margin: number[]; co2: number[]; loads: number[][] }; caps: number[] }

/** Build the delta-base vectors (1 + number of crudes full flowsheet runs). */
export function buildDeltaBase(cfg: RefineryConfig = DEFAULT_CONFIG, D = 150, progress?: Progress, baseResult?: RefineryResult): DeltaBase {
  const crudes = Object.keys(cfg.slate);
  const x0 = crudes.map((c) => cfg.slate[c] * cfg.crudeRate);
  const b = baseResult ?? runRefinery(cfg);
  progress?.(1, crudes.length + 1, "base case");
  const loads0 = LOADS.map((l) => l.get(b));
  const d = { margin: [] as number[], co2: [] as number[], loads: LOADS.map(() => [] as number[]) };
  crudes.forEach((c, i) => {
    const tph = Object.fromEntries(crudes.map((k, j) => [k, x0[j] + (k === c ? D : 0)]));
    const r = slateRun(cfg, tph);
    d.margin.push((r.economics.margin - b.economics.margin) / D);
    d.co2.push((r.emissions.co2Total - b.emissions.co2Total) / D);
    LOADS.forEach((l, u) => d.loads[u].push((l.get(r) - loads0[u]) / D));
    progress?.(i + 2, crudes.length + 1, `+${D} t/h ${c}`);
  });
  return { crudes, x0, base: { margin: b.economics.margin, co2: b.emissions.co2Total, loads: loads0 }, d, caps: loads0.map((v, u) => (LOADS[u].key === "cdu" ? 1650 : v * CAPACITY_MARGIN)) };
}

/** Solve the slate LP; optional CO2 cap (t/h) for the epsilon-constraint method. */
export function solveSlateLP(db: DeltaBase, opts: { co2Cap?: number; caps?: number[]; avail?: Record<string, number> } = {}) {
  const caps = opts.caps ?? db.caps, avail = opts.avail ?? AVAILABILITY;
  const n = db.crudes.length;
  // variables are absolute crude rates x; linear model q = q0 + d.(x - x0)
  const Aub: number[][] = [], bub: number[] = [], rowNames: string[] = [];
  LOADS.forEach((l, u) => { Aub.push(db.d.loads[u].slice()); bub.push(caps[u] - db.base.loads[u] + db.d.loads[u].reduce((a, v, i) => a + v * db.x0[i], 0)); rowNames.push(l.label); });
  if (opts.co2Cap !== undefined) { Aub.push(db.d.co2.slice()); bub.push(opts.co2Cap - db.base.co2 + db.d.co2.reduce((a, v, i) => a + v * db.x0[i], 0)); rowNames.push("CO2 cap"); }
  const res = simplexMax({ c: db.d.margin.slice(), Aub, bub, lo: new Array(n).fill(0), hi: db.crudes.map((c) => avail[c] ?? Infinity) });
  if (res.status !== "optimal") return { status: res.status } as const;
  const dx = res.x.map((v, i) => v - db.x0[i]);
  const lin = (vec: number[]) => vec.reduce((a, v, i) => a + v * dx[i], 0);
  const loads = LOADS.map((l, u) => ({ key: l.key, label: l.label, unit: l.unit, value: db.base.loads[u] + lin(db.d.loads[u]), cap: caps[u] }));
  return {
    status: "optimal" as const, x: Object.fromEntries(db.crudes.map((c, i) => [c, res.x[i]])),
    margin: db.base.margin + lin(db.d.margin), co2: db.base.co2 + lin(db.d.co2), loads,
    shadow: rowNames.map((nm, i) => ({ constraint: nm, price: res.duals?.[i] ?? 0, binding: Math.abs(Aub[i].reduce((a, v, j) => a + v * res.x[j], 0) - bub[i]) < 1e-6 * Math.max(1, Math.abs(bub[i])) })),
  };
}

/** Re-run the LP optimum through the rigorous flowsheet and report the linearisation error. */
export function verifyLP(cfg: RefineryConfig, lp: { x: Record<string, number>; margin: number; co2: number; loads: { key: string; value: number }[] }) {
  const r = slateRun(cfg, lp.x);
  const loads = LOADS.map((l) => ({ key: l.key, label: l.label, lp: lp.loads.find((x) => x.key === l.key)!.value, rigorous: l.get(r) }));
  const specs = Object.entries(r.pools).flatMap(([k, p]) => p.specs.filter((s) => !s.ok).map((s) => `${k}: ${s.name} = ${s.value.toFixed(2)} (${s.kind} ${s.limit})`));
  return { result: r, margin: { lp: lp.margin, rigorous: r.economics.margin }, co2: { lp: lp.co2, rigorous: r.emissions.co2Total }, loads, failedSpecs: specs };
}

/** epsilon-constraint: maximise margin for a sweep of CO2 caps. */
export function co2Tradeoff(db: DeltaBase, steps = 9) {
  const free = solveSlateLP(db);
  if (free.status !== "optimal") return [];
  const hiC = free.co2;
  const out: { co2Cap: number; margin: number; co2: number; x: Record<string, number> }[] = [];
  for (let k = 0; k < steps; k++) {
    const cap = hiC * (1 - 0.06 * k);
    const s = solveSlateLP(db, { co2Cap: cap });
    if (s.status !== "optimal") break;
    out.push({ co2Cap: cap, margin: s.margin, co2: s.co2, x: s.x });
  }
  return out;
}

export interface DecisionVar { key: string; label: string; lo: number; hi: number; apply: (c: RefineryConfig, v: number) => RefineryConfig }
const withOv = (c: RefineryConfig, unit: keyof RefineryConfig["ov"], o: Record<string, number>): RefineryConfig => ({ ...c, ov: { ...c.ov, [unit]: { ...(c.ov[unit] ?? {}), ...o } } });
export const DECISIONS: DecisionVar[] = [
  { key: "rot", label: "FCC riser outlet temperature (C)", lo: 510, hi: 545, apply: (c, v) => withOv(c, "FCC", { ROT: v }) },
  { key: "wait", label: "CCR reactor inlet temperature (C)", lo: 505, hi: 530, apply: (c, v) => withOv(c, "CCR", { WAIT: v }) },
  { key: "hcu", label: "HVGO share to hydrocracker (-)", lo: 0.2, hi: 0.9, apply: (c, v) => ({ ...c, route: { ...c.route, hvgoToHcu: v } }) },
  { key: "crk", label: "Light naphtha share to cracker (-)", lo: 0.3, hi: 1.0, apply: (c, v) => ({ ...c, route: { ...c.route, lnToCracker: v } }) },
  { key: "cot", label: "Steam cracker COT (C)", lo: 815, hi: 855, apply: (c, v) => withOv(c, "CRACKER", { COT: v }) },
];

const objectives = (r: RefineryResult) => ({
  margin: r.economics.margin, co2: r.emissions.co2Total, h2: r.h2.smr, energy: r.fuel.demandMW,
  specsOk: Object.values(r.pools).every((p) => p.specs.every((s) => s.ok)),
});

/** Latin-hypercube exploration of operating decisions with a non-dominated (Pareto) filter on (max margin, min CO2). */
export function paretoSearch(n = 24, seed = 7, cfg: RefineryConfig = DEFAULT_CONFIG, progress?: Progress) {
  const pts = latinHypercube(n, DECISIONS.length, seed);
  const runs: { vars: Record<string, number>; obj: ReturnType<typeof objectives>; error?: string }[] = [];
  pts.forEach((u, i) => {
    let c = cfg; const vars: Record<string, number> = {};
    DECISIONS.forEach((d, j) => { const v = d.lo + u[j] * (d.hi - d.lo); vars[d.key] = v; c = d.apply(c, v); });
    try { runs.push({ vars, obj: objectives(runRefinery(c)) }); }
    catch (e) { runs.push({ vars, obj: { margin: NaN, co2: NaN, h2: NaN, energy: NaN, specsOk: false }, error: (e as Error).message }); }
    progress?.(i + 1, n, `sample ${i + 1}`);
  });
  const ok = runs.filter((r) => !r.error && r.obj.specsOk);
  const pareto = ok.filter((a) => !ok.some((b) => b !== a && b.obj.margin >= a.obj.margin && b.obj.co2 <= a.obj.co2 && (b.obj.margin > a.obj.margin || b.obj.co2 < a.obj.co2)))
    .sort((a, b) => a.obj.co2 - b.obj.co2);
  // the front ignoring product specifications shows what the specs cost (the base case sits on the RON / aromatics limits)
  const all = runs.filter((r) => !r.error);
  const paretoUnconstrained = all.filter((a) => !all.some((b) => b !== a && b.obj.margin >= a.obj.margin && b.obj.co2 <= a.obj.co2 && (b.obj.margin > a.obj.margin || b.obj.co2 < a.obj.co2)))
    .sort((a, b) => a.obj.co2 - b.obj.co2);
  return { paretoUnconstrained, decisions: DECISIONS.map(({ key, label, lo, hi }) => ({ key, label, lo, hi })), runs, pareto };
}

export interface TornadoVar { key: string; label: string; lo: number; hi: number; base: number; apply: (c: RefineryConfig, v: number) => RefineryConfig }
export const TORNADO: TornadoVar[] = [
  { key: "rate", label: "Crude rate (t/h)", lo: 1350, hi: 1650, base: 1500, apply: (c, v) => ({ ...c, crudeRate: v }) },
  { key: "hso", label: "Heavy sour share of slate", lo: 0.1, hi: 0.3, base: 0.2, apply: (c, v) => ({ ...c, slate: { LSW: 0.3, MSO: 0.7 - v, HSO: v } }) },
  { key: "rot", label: "FCC ROT (C)", lo: 520, hi: 540, base: 530, apply: (c, v) => withOv(c, "FCC", { ROT: v }) },
  { key: "wait", label: "CCR WAIT (C)", lo: 510, hi: 530, base: 520, apply: (c, v) => withOv(c, "CCR", { WAIT: v }) },
  { key: "hcu", label: "HVGO share to HCU", lo: 0.3, hi: 0.7, base: 0.5, apply: (c, v) => ({ ...c, route: { ...c.route, hvgoToHcu: v } }) },
  { key: "crk", label: "LN share to cracker", lo: 0.5, hi: 0.9, base: 0.7, apply: (c, v) => ({ ...c, route: { ...c.route, lnToCracker: v } }) },
  { key: "cot", label: "Cracker COT (C)", lo: 825, hi: 845, base: 835, apply: (c, v) => withOv(c, "CRACKER", { COT: v }) },
  { key: "foul", label: "Preheat fouling (x design)", lo: 0.5, hi: 3, base: 1, apply: (c, v) => ({ ...c, cduFouling: v }) },
];

export function tornado(cfg: RefineryConfig = DEFAULT_CONFIG, progress?: Progress, baseResult?: RefineryResult) {
  const b = objectives(baseResult ?? runRefinery(cfg));
  const rows = TORNADO.map((t, i) => {
    const lo = objectives(runRefinery(t.apply(cfg, t.lo))); progress?.(2 * i + 1, 2 * TORNADO.length, t.label);
    const hi = objectives(runRefinery(t.apply(cfg, t.hi))); progress?.(2 * i + 2, 2 * TORNADO.length, t.label);
    return { key: t.key, label: t.label, lo: t.lo, hi: t.hi, base: t.base, margin: [lo.margin - b.margin, hi.margin - b.margin], co2: [lo.co2 - b.co2, hi.co2 - b.co2], h2: [lo.h2 - b.h2, hi.h2 - b.h2], specs: [lo.specsOk, hi.specsOk] };
  });
  return { base: b, rows: rows.sort((x, y) => Math.abs(y.margin[1] - y.margin[0]) - Math.abs(x.margin[1] - x.margin[0])) };
}
