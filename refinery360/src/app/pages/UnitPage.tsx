import { useMemo, useState } from "react";
import { useEngine, call } from "../engine/client";
import { useNav } from "../nav";
import { lessonByKey } from "../data/learn";
import { Card, Table, fmt, Badge, Note, EChart, ax, Stat } from "../components/ui";
import type { Summary } from "../engine/summarise";

type U = Summary["units"][number];

function UnitData({ u }: { u: U }) {
  return <Card title={<span>{u.id} · {u.name} <Badge status={u.model.status} /></span>} right={u.balance && <span className="text-[11px] text-slate-400 num">element balance error {u.balance.elementRel.toExponential(1)}</span>}>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-1.5 mb-2">
      {u.kpis.slice(0, 16).map((k) => {
        const out = (k.lo !== undefined && k.value < k.lo) || (k.hi !== undefined && k.value > k.hi);
        return <div key={k.key} className={`rounded px-2 py-1 border ${out ? "border-amber-600" : "border-slate-700"} bg-slate-900/40`} title={k.note ?? ""}>
          <div className="text-[10px] text-slate-400 truncate">{k.label}</div>
          <div className="num text-[13px]">{fmt(k.value, k.fmt ?? (Math.abs(k.value) < 10 ? 2 : 1))} <span className="text-[10px] text-slate-400">{k.unit}</span></div></div>;
      })}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
      <div><div className="text-[11px] text-slate-400 mb-1">Inlet streams</div><Table dense cols={[{ key: "name", label: "Stream" }, { key: "tph", label: "t/h", num: true }, { key: "T", label: "T °C", num: true, fmt: (v) => fmt(v, 0) }, { key: "P", label: "P bar", num: true }, { key: "S", label: "S ppm", num: true, fmt: (v) => fmt(v, 0) }]} rows={u.inlets} /></div>
      <div><div className="text-[11px] text-slate-400 mb-1">Outlet streams</div><Table dense cols={[{ key: "name", label: "Stream" }, { key: "tph", label: "t/h", num: true }, { key: "T", label: "T °C", num: true, fmt: (v) => fmt(v, 0) }, { key: "P", label: "P bar", num: true }, { key: "S", label: "S ppm", num: true, fmt: (v) => fmt(v, 0) }]} rows={u.outlets} /></div>
    </div>
    <div className="text-[11px] text-slate-400 mt-2">Model: <span className="text-slate-300">{u.model.name}</span> — {u.model.basis}</div>
    {u.warnings.length > 0 && <div className="text-[11px] text-amber-300 mt-1">{u.warnings.map((w, i) => <div key={i}>⚠ {w.message}</div>)}</div>}
  </Card>;
}

/** What-if: re-run the whole flowsheet with one operating variable changed (rigorous, takes ~1 s). */
const WHATIF: Record<string, { label: string; unit: string; min: number; max: number; step: number; base: number; apply: (v: number) => any }[]> = {
  crude: [{ label: "Heavy sour crude share", unit: "%", min: 0, max: 50, step: 5, base: 20, apply: (v) => ({ slate: { LSW: 0.3, MSO: 0.7 - v / 100, HSO: v / 100 } }) },
          { label: "Crude rate", unit: "t/h", min: 1200, max: 1650, step: 50, base: 1500, apply: (v) => ({ crudeRate: v }) }],
  cdu: [{ label: "Preheat fouling (× design)", unit: "×", min: 0, max: 6, step: 0.5, base: 1, apply: (v) => ({ cduFouling: v }) }],
  fcc: [{ label: "Riser outlet temperature", unit: "°C", min: 505, max: 550, step: 5, base: 530, apply: (v) => ({ ov: { FCC: { ROT: v } } }) }],
  hcu: [{ label: "HVGO share sent to hydrocracker", unit: "%", min: 10, max: 90, step: 10, base: 50, apply: (v) => ({ route: { vrToCoker: 1, hvgoToHcu: v / 100, lnToCracker: 0.7, reformateToAro: 0.6, tdp: 1, benzeneToSM: 1 } }) }],
  ccr: [{ label: "Reactor inlet temperature (WAIT)", unit: "°C", min: 500, max: 535, step: 5, base: 520, apply: (v) => ({ ov: { CCR: { WAIT: v } } }) }],
  cracker: [{ label: "Coil outlet temperature", unit: "°C", min: 810, max: 860, step: 5, base: 835, apply: (v) => ({ ov: { CRACKER: { COT: v } } }) },
            { label: "Light naphtha share to cracker", unit: "%", min: 20, max: 100, step: 10, base: 70, apply: (v) => ({ route: { vrToCoker: 1, hvgoToHcu: 0.5, lnToCracker: v / 100, reformateToAro: 0.6, tdp: 1, benzeneToSM: 1 } }) }],
  aro: [{ label: "Reformate share to aromatics", unit: "%", min: 20, max: 100, step: 10, base: 60, apply: (v) => ({ route: { vrToCoker: 1, hvgoToHcu: 0.5, lnToCracker: 0.7, reformateToAro: v / 100, tdp: 1, benzeneToSM: 1 } }) }],
  h2s: [{ label: "SMR maximum hydrogen", unit: "t/h", min: 2, max: 8, step: 0.5, base: 8, apply: (v) => ({ smrMaxH2: v }) }],
};

function WhatIf({ k }: { k: string }) {
  const defs = WHATIF[k];
  const base = useEngine((s) => s.base)!;
  const [i, setI] = useState(0);
  const d = defs?.[i];
  const [v, setV] = useState(d?.base ?? 0);
  const [res, setRes] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  if (!defs) return null;
  const run = async () => { setBusy(true); try { setRes(await call("steady", { ...base.config, ...d.apply(v) })); } finally { setBusy(false); } };
  const row = (label: string, f: (s: Summary) => number, unit: string, dp = 1) => ({ label, unit, base: f(base), now: res ? f(res) : NaN, dp });
  const prod = (s: Summary, key: string) => s.products.find((p) => p.key === key)?.tph ?? 0;
  const rows = [
    row("Gross margin (illustrative)", (s) => s.economics.margin, "$/h", 0), row("Gasoline", (s) => prod(s, "gasoline"), "t/h"), row("Diesel", (s) => prod(s, "diesel"), "t/h"),
    row("Jet", (s) => prod(s, "jet"), "t/h"), row("Fuel oil", (s) => prod(s, "fuelOil"), "t/h"), row("LPG", (s) => prod(s, "lpg"), "t/h"),
    row("Polymers", (s) => s.products.filter((p) => p.group === "polymers").reduce((a, p) => a + p.tph, 0), "t/h"),
    row("Hydrogen from SMR", (s) => s.h2.smr, "t/h", 2), row("Fired fuel", (s) => s.fuel.demandMW, "MW"), row("CO2", (s) => s.emissions.co2Total, "t/h"),
  ];
  const fails = res ? Object.values(res.pools).flatMap((p) => p.specs.filter((s) => !s.ok).map((s) => `${p.name} ${s.name} ${fmt(s.value, 2)}`)) : [];
  return <Card title="What if…? (re-solves the entire refinery)">
    <div className="flex gap-2 items-center flex-wrap text-[12px]">
      {defs.length > 1 && <select className="bg-slate-900 border border-slate-700 rounded px-1" value={i} onChange={(e) => { setI(+e.target.value); setV(defs[+e.target.value].base); setRes(null); }}>{defs.map((x, j) => <option key={j} value={j}>{x.label}</option>)}</select>}
      <span>{d.label}</span>
      <input type="range" min={d.min} max={d.max} step={d.step} value={v} onChange={(e) => setV(+e.target.value)} />
      <span className="num w-20">{v} {d.unit}</span>
      <button className="btn btn-on" onClick={run} disabled={busy}>{busy ? "Solving…" : "Run flowsheet"}</button>
      <span className="text-slate-500">base: {d.base} {d.unit}</span>
    </div>
    {res && <><Table dense cols={[{ key: "label", label: "Result" }, { key: "base", label: "Base", num: true, fmt: (x, r) => fmt(x, r.dp) }, { key: "now", label: "What-if", num: true, fmt: (x, r) => fmt(x, r.dp) }, { key: "d", label: "Change", num: true, fmt: (_, r) => <span className={r.now - r.base >= 0 ? "text-emerald-300" : "text-rose-300"}>{(r.now - r.base >= 0 ? "+" : "") + fmt(r.now - r.base, r.dp)}</span> }, { key: "unit", label: "" }]} rows={rows} />
      {fails.length > 0 ? <Note tone="warn">Product specification problems in the what-if case: {fails.join(", ")}. A real refinery would not run here without changing something else; this is the trade-off.</Note> : <Note>All product specifications still met.</Note>}</>}
  </Card>;
}

function CduExtras({ b }: { b: Summary }) {
  const col = (b.column as any)?.column;
  const tbp = b.tbp;
  const opt = useMemo(() => tbp && ({ tooltip: { trigger: "axis" }, grid: { left: 50, right: 20, top: 20, bottom: 40 }, xAxis: ax({ type: "value", name: "wt % distilled", nameLocation: "middle", nameGap: 25, max: 100 }), yAxis: ax({ type: "value", name: "TBP °C" }), series: [{ type: "line", showSymbol: false, data: tbp.pct.map((p, i) => [p, tbp.tC[i]]) }] }), [tbp]);
  const colOpt = useMemo(() => col && ({ tooltip: { trigger: "axis" }, grid: { left: 110, right: 20, top: 10, bottom: 30 }, yAxis: ax({ type: "category", data: col.label, inverse: true }), xAxis: ax({ type: "value", name: "°C", min: (v: any) => Math.floor(v.min / 50) * 50 }), series: [{ type: "line", data: col.T.map((t: number) => +(t - 273.15).toFixed(1)) }] }), [col]);
  return <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
    {opt && <Card title="Crude blend true-boiling-point curve (from the assay blend)"><EChart option={opt} height={240} /></Card>}
    {colOpt && <Card title="Atmospheric column temperature profile (model)"><EChart option={colOpt} height={240} /></Card>}
  </div>;
}

export function UnitPage({ k }: { k: string }) {
  const L = lessonByKey(k)!;
  const b = useEngine((s) => s.base)!;
  const go = useNav((s) => s.go);
  const units = L.units.map((id) => b.units.find((u) => u.id === id)).filter(Boolean) as U[];
  return <div className="p-4 space-y-3">
    <div className="flex items-start justify-between gap-4">
      <div><div className="text-xl font-semibold">{L.title}</div><div className="text-slate-300 text-[14px]">{L.oneLiner}</div></div>
      <div className="flex gap-2 shrink-0">
        {L.dynArea && <button className="btn" onClick={() => go("control", L.dynArea)}>Open control-room display</button>}
        <button className="btn" onClick={() => go("plant3d")}>Show in 3D</button>
      </div>
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
      <Card title="Why it exists"><div className="text-[13px] text-slate-300">{L.why}</div></Card>
      <Card title="What goes in"><div className="text-[13px] text-slate-300">{L.feed}</div></Card>
      <Card title="What comes out"><div className="text-[13px] text-slate-300">{L.products}</div></Card>
    </div>
    <Card title="How it works"><div className="text-[13px] text-slate-300">{L.principle}</div>
      <div className="flex flex-wrap gap-1 mt-2">{L.equipment.map((e) => <span key={e} className="chip text-slate-300">{e}</span>)}</div></Card>
    {k === "utilities" ? <UtilityData b={b} /> : units.map((u) => <UnitData key={u.id} u={u} />)}
    {(k === "cdu" || k === "crude") && <CduExtras b={b} />}
    <WhatIf k={k} />
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      <Card title="Critical variables and what they do">{L.variables.map((v) => <div key={v.name} className="text-[13px] mb-1.5"><b className="text-cyan-200">{v.name}.</b> <span className="text-slate-300">{v.effect}</span></div>)}</Card>
      <Card title="Chemistry and balances">{L.reactions.map((r) => <div key={r} className="text-[13px] font-mono text-emerald-200 mb-1">{r}</div>)}<div className="text-[13px] text-slate-300 mt-2">{L.balance}</div></Card>
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-4 gap-3">
      <Card title="Common problems">{L.problems.map((p) => <div key={p} className="text-[13px] text-slate-300">• {p}</div>)}</Card>
      <Card title="Process engineer watches">{L.monitor.process.map((p) => <div key={p} className="text-[13px] text-slate-300">• {p}</div>)}</Card>
      <Card title="Mechanical engineer watches">{L.monitor.mechanical.map((p) => <div key={p} className="text-[13px] text-slate-300">• {p}</div>)}</Card>
      <Card title="Instrument engineer watches">{L.monitor.instrument.map((p) => <div key={p} className="text-[13px] text-slate-300">• {p}</div>)}</Card>
    </div>
    <Note>Numbers above come from the engine's conceptual models with generic, public-domain correlations and illustrative crude assays. They show realistic trends and balances; they are not validated against any specific plant.</Note>
  </div>;
}

function UtilityData({ b }: { b: Summary }) {
  const rows = b.units.map((u) => ({ id: u.id, name: u.name, ...u.utilities })).filter((r) => Math.abs(r.firedMW) + Math.abs(r.steamHP) + Math.abs(r.steamMP) + Math.abs(r.steamLP) + Math.abs(r.powerMW) + Math.abs(r.coolingMW) > 1e-3);
  return <><div className="grid grid-cols-2 md:grid-cols-6 gap-2">
    <Stat label="Fired duty demand" value={fmt(b.fuel.demandMW, 0)} unit="MW" /><Stat label="Fuel gas available" value={fmt(b.fuel.fuelGasMW, 0)} unit="MW" />
    <Stat label="CHP power" value={fmt(b.fuel.chpPowerMW, 0)} unit="MW" /><Stat label="Power import" value={fmt(b.utilities.powerImportMW, 0)} unit="MW" />
    <Stat label="HP steam" value={fmt(b.utilities.steamHP, 0)} unit="t/h" sub="net; negative = generated" /><Stat label="Cooling duty" value={fmt(b.utilities.coolingMW, 0)} unit="MW" />
  </div>
  <Card title="Utility use by unit (negative = produced)"><Table dense cols={[{ key: "id", label: "Unit" }, { key: "name", label: "Name" }, { key: "firedMW", label: "Fired MW", num: true }, { key: "steamHP", label: "HP t/h", num: true }, { key: "steamMP", label: "MP t/h", num: true }, { key: "steamLP", label: "LP t/h", num: true }, { key: "powerMW", label: "Power MW", num: true }, { key: "coolingMW", label: "Cooling MW", num: true }]} rows={rows} /></Card></>;
}
