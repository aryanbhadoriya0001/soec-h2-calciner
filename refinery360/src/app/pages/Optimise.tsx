import { useEffect, useMemo, useState } from "react";
import { call, Progress } from "../engine/client";
import { Card, EChart, fmt, usd, Note, Table, Tabs, ax, ProgressBar, Stat } from "../components/ui";

function useJob<T>(type: string, payload?: unknown, auto = true) {
  const [data, setData] = useState<T | null>(null); const [prog, setProg] = useState<Progress | null>(null); const [err, setErr] = useState<string | null>(null);
  const run = () => { setErr(null); setProg({ done: 0, total: 1, label: "starting" }); call<T>(type, payload, setProg).then((d) => { setData(d); setProg(null); }).catch((e) => { setErr(e.message); setProg(null); }); };
  useEffect(() => { if (auto) run(); }, [type, JSON.stringify(payload)]);
  return { data, prog, err, run };
}

function SlateLP() {
  const { data, prog, err } = useJob<any>("lp");
  if (err) return <Note tone="warn">{err}</Note>;
  if (!data) return <ProgressBar p={prog} />;
  if (data.status) return <Note tone="warn">LP status: {data.status}</Note>;
  const { lp, verify, db, tradeoff } = data;
  const base = Object.fromEntries(db.crudes.map((c: string, i: number) => [c, db.x0[i]]));
  const slateOpt = { tooltip: { trigger: "axis" }, legend: { top: 0, textStyle: { color: "#cbd5e1" } }, grid: { left: 50, right: 20, top: 40, bottom: 30 }, xAxis: ax({ type: "category", data: db.crudes }), yAxis: ax({ type: "value", name: "t/h" }),
    series: [{ name: "Base slate", type: "bar", data: db.crudes.map((c: string) => +base[c].toFixed(0)) }, { name: "LP optimum", type: "bar", data: db.crudes.map((c: string) => +lp.x[c].toFixed(0)) }, { name: "Availability limit [A]", type: "scatter", symbol: "rect", symbolSize: [40, 3], data: db.crudes.map((c: string) => data.avail[c]) }] };
  const loadOpt = { tooltip: { trigger: "axis" }, grid: { left: 170, right: 30, top: 10, bottom: 30 }, xAxis: ax({ type: "value", name: "% of capacity", max: 105 }), yAxis: ax({ type: "category", data: lp.loads.map((l: any) => l.label) }),
    series: [{ type: "bar", data: lp.loads.map((l: any) => ({ value: +(100 * l.value / l.cap).toFixed(1), itemStyle: { color: l.value / l.cap > 0.995 ? "#ef4444" : "#22d3ee" } })), label: { show: true, position: "right", color: "#cbd5e1", formatter: (p: any) => p.value + " %" } }] };
  const tOpt = { tooltip: { trigger: "axis" }, grid: { left: 70, right: 20, top: 20, bottom: 40 }, xAxis: ax({ type: "value", name: "CO2 t/h", nameLocation: "middle", nameGap: 25, scale: true }), yAxis: ax({ type: "value", name: "margin $/h", scale: true }),
    series: [{ type: "line", data: tradeoff.map((p: any) => [+p.co2.toFixed(1), +p.margin.toFixed(0)]), symbolSize: 8 }] };
  return <div className="space-y-3">
    <Note>How this works: the full refinery model is run at the base slate and with +150 t/h of each crude. The differences give marginal yields, unit loads and margin per tonne of each crude (the industry "delta-base" method). A linear program then picks the most profitable slate within unit capacities (illustrative: 110 % of base loads) and crude availability. The answer is then re-run through the full non-linear model to check it.</Note>
    <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
      <Stat label="Base margin" value={usd(db.base.margin)} unit="/h" /><Stat label="LP optimum margin" value={usd(lp.margin)} unit="/h" tone="green" sub={`+${usd(lp.margin - db.base.margin)}/h`} />
      <Stat label="Rigorous re-run margin" value={usd(verify.margin.rigorous)} unit="/h" tone="green" sub={`LP error ${fmt(100 * (verify.margin.rigorous - lp.margin) / lp.margin, 2)} %`} />
      <Stat label="CO2 at optimum" value={fmt(verify.co2.rigorous, 0)} unit="t/h" tone="red" sub={`base ${fmt(db.base.co2, 0)}`} /><Stat label="Specs at optimum" value={verify.failedSpecs.length ? "FAIL" : "all met"} tone={verify.failedSpecs.length ? "red" : "green"} />
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      <Card title="Crude slate: base vs optimum"><EChart option={slateOpt} height={260} /></Card>
      <Card title="Unit loads at the optimum (red = binding constraint)"><EChart option={loadOpt} height={260} /></Card>
      <Card title="Shadow prices: what one more unit of capacity is worth">
        <Table dense cols={[{ key: "constraint", label: "Constraint" }, { key: "price", label: "Shadow price ($/h per unit)", num: true, fmt: (v) => fmt(v, 1) }, { key: "binding", label: "Binding?", fmt: (v) => v ? <b className="text-rose-300">yes</b> : "no" }]} rows={lp.shadow} />
        <div className="text-[12px] text-slate-400 mt-2">Interpretation: a positive shadow price says where debottlenecking pays. Slack constraints are worth nothing at the margin, however busy the unit looks.</div></Card>
      <Card title="Marginal value of each crude (from the delta-base runs)">
        <Table dense cols={[{ key: "c", label: "Crude" }, { key: "m", label: "Margin $/t", num: true, fmt: (v) => fmt(v, 1) }, { key: "co2", label: "CO2 t/t", num: true, fmt: (v) => fmt(v, 3) }]} rows={db.crudes.map((c: string, i: number) => ({ c, m: db.d.margin[i], co2: db.d.co2[i] }))} />
        <div className="text-[12px] text-slate-400 mt-2">The light sweet crude earns most per tonne but is limited by availability; heavy sour is cheaper but loads the coker, hydrotreaters and hydrogen plant. The LP balances these.</div>
        <Table dense cols={[{ key: "label", label: "LP vs rigorous load" }, { key: "lp", label: "LP", num: true }, { key: "rigorous", label: "Rigorous", num: true }]} rows={verify.loads} /></Card>
    </div>
    <Card title="Trade-off: maximum margin for a given CO2 cap (ε-constraint)"><EChart option={tOpt} height={260} />
      <div className="text-[12px] text-slate-400">Each point is an LP solve with a CO2 ceiling. The slope is the implicit CO2 abatement cost of changing the crude slate: compare it with a carbon price to judge whether slate change is a sensible lever.</div>
      <Table dense cols={[{ key: "co2", label: "CO2 t/h", num: true }, { key: "margin", label: "Margin $/h", num: true, fmt: (v) => usd(v) }, { key: "x", label: "Slate t/h", fmt: (v) => Object.entries(v).map(([k, x]) => `${k} ${fmt(x as number, 0)}`).join(" · ") }]} rows={tradeoff} /></Card>
  </div>;
}

function Pareto() {
  const { data, prog, run } = useJob<any>("pareto", { n: 24 }, false);
  if (!data) return <Card title="Multi-objective search: margin vs CO2 over operating variables"><div className="text-[12px] text-slate-400 mb-2">Samples 24 combinations of FCC riser temperature, reformer temperature, hydrocracker routing, cracker feed routing and cracker severity (Latin hypercube), solving the full refinery each time (about 30 s).</div>{prog ? <ProgressBar p={prog} /> : <button className="btn btn-on" onClick={run}>Run search</button>}</Card>;
  const pt = (r: any) => [+r.obj.co2.toFixed(2), +r.obj.margin.toFixed(0)];
  const opt = { tooltip: { formatter: (p: any) => { const r = p.data.r; return r ? Object.entries(r.vars).map(([k, v]) => `${k}: ${fmt(v as number, 2)}`).join("<br/>") + `<br/>margin ${usd(r.obj.margin)}/h<br/>CO2 ${fmt(r.obj.co2, 1)} t/h<br/>specs ${r.obj.specsOk ? "met" : "FAIL"}` : ""; } },
    legend: { textStyle: { color: "#cbd5e1" } }, grid: { left: 70, right: 20, top: 30, bottom: 40 }, xAxis: ax({ type: "value", name: "CO2 t/h", scale: true, nameLocation: "middle", nameGap: 25 }), yAxis: ax({ type: "value", name: "margin $/h", scale: true }),
    series: [{ name: "Meets all specs", type: "scatter", symbolSize: 10, data: data.runs.filter((r: any) => !r.error && r.obj.specsOk).map((r: any) => ({ value: pt(r), r })) },
      { name: "Off-spec product", type: "scatter", symbolSize: 8, itemStyle: { color: "#64748b" }, data: data.runs.filter((r: any) => !r.error && !r.obj.specsOk).map((r: any) => ({ value: pt(r), r })) },
      { name: "Pareto front (ignoring specs)", type: "line", lineStyle: { type: "dashed" }, data: data.paretoUnconstrained.map((r: any) => ({ value: pt(r), r })) },
      { name: "Pareto front (on-spec)", type: "line", data: data.pareto.map((r: any) => ({ value: pt(r), r })), symbolSize: 12 }] };
  return <Card title="Multi-objective search: margin vs CO2"><EChart option={opt} height={380} />
    <Note>Reading the chart: points up and to the left are better (more margin, less CO2). Most random operating points violate a gasoline octane or aromatics limit because the base case already runs against those limits — this is normal in real refineries, which operate at constraints. The gap between the dashed and solid fronts is the cost of the product specifications.</Note></Card>;
}

function Tornado() {
  const { data, prog, run } = useJob<any>("tornado", undefined, false);
  if (!data) return <Card title="Sensitivity (tornado)"><div className="text-[12px] text-slate-400 mb-2">Moves eight variables one at a time to low and high values and re-solves the refinery (16 runs, about 25 s).</div>{prog ? <ProgressBar p={prog} /> : <button className="btn btn-on" onClick={run}>Run sensitivity</button>}</Card>;
  const rows = [...data.rows].reverse();
  const mk = (key: "margin" | "co2", name: string) => ({ tooltip: { trigger: "axis" }, legend: { textStyle: { color: "#cbd5e1" } }, grid: { left: 190, right: 20, top: 30, bottom: 30 }, xAxis: ax({ type: "value", name }), yAxis: ax({ type: "category", data: rows.map((r: any) => `${r.label} [${r.lo} – ${r.hi}]`) }),
    series: [{ name: "low value", type: "bar", stack: "a", data: rows.map((r: any) => +r[key][0].toFixed(key === "co2" ? 2 : 0)) }, { name: "high value", type: "bar", stack: "b", barGap: "-100%", data: rows.map((r: any) => +r[key][1].toFixed(key === "co2" ? 2 : 0)) }] });
  return <div className="grid grid-cols-1 xl:grid-cols-2 gap-3"><Card title="Change in margin ($/h) from base"><EChart option={mk("margin", "$/h")} height={360} /></Card><Card title="Change in CO2 (t/h) from base"><EChart option={mk("co2", "t/h")} height={360} /></Card>
    <Card title="Spec status at each end" className="xl:col-span-2"><Table dense cols={[{ key: "label", label: "Variable" }, { key: "lo", label: "Low", num: true, fmt: (v) => v }, { key: "hi", label: "High", num: true, fmt: (v) => v }, { key: "specs", label: "Specs (low / high)", fmt: (v) => <span>{v.map((x: boolean) => x ? "✔" : "✘").join(" / ")}</span> }, { key: "h2", label: "ΔH2 SMR t/h (low / high)", fmt: (v) => v.map((x: number) => fmt(x, 2)).join(" / ") }]} rows={data.rows} />
      <div className="text-[12px] text-slate-400 mt-2">Trade-off example: a lower reformer temperature raises the calculated margin but the gasoline pool then misses its octane specification — the margin gain is not real. Always read sensitivity together with constraints.</div></Card></div>;
}

function Energy() {
  const [dT, setDT] = useState(20);
  const { data } = useJob<any>("energy", { dTmin: dT });
  const foul = useJob<any>("fouling");
  const comp = useMemo(() => data && ({ tooltip: { trigger: "axis" }, legend: { textStyle: { color: "#cbd5e1" } }, grid: { left: 60, right: 20, top: 30, bottom: 40 }, xAxis: ax({ type: "value", name: "Heat flow (MW)", nameLocation: "middle", nameGap: 25 }), yAxis: ax({ type: "value", name: "°C" }),
    series: [{ name: "Hot composite", type: "line", showSymbol: false, itemStyle: { color: "#ef4444" }, data: data.targets.pinch.composite.hot.H.map((h: number, i: number) => [h / 1e6, data.targets.pinch.composite.hot.T[i] - 273.15]) },
      { name: "Cold composite", type: "line", showSymbol: false, itemStyle: { color: "#38bdf8" }, data: data.targets.pinch.composite.cold.H.map((h: number, i: number) => [h / 1e6, data.targets.pinch.composite.cold.T[i] - 273.15]) }] }), [data]);
  const gcc = useMemo(() => data && ({ tooltip: { trigger: "axis" }, grid: { left: 60, right: 20, top: 20, bottom: 40 }, xAxis: ax({ type: "value", name: "Net heat flow (MW)", nameLocation: "middle", nameGap: 25 }), yAxis: ax({ type: "value", name: "shifted °C" }),
    series: [{ type: "line", showSymbol: false, data: data.targets.pinch.gcc.H.map((h: number, i: number) => [h / 1e6, data.targets.pinch.gcc.T[i] - 273.15]) }] }), [data]);
  if (!data) return <div className="text-slate-400">Computing…</div>;
  const t = data.targets;
  return <div className="space-y-3">
    <div className="flex items-center gap-2 text-[12px]"><span>Minimum approach temperature ΔTmin</span>{[10, 20, 30, 40].map((d) => <button key={d} className={`btn ${dT === d ? "btn-on" : ""}`} onClick={() => setDT(d)}>{d} K</button>)}</div>
    <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
      <Stat label="Actual CDU furnace duty" value={fmt(t.actual.furnace / 1e6, 1)} unit="MW" /><Stat label="Minimum hot utility (target)" value={fmt(t.pinch.QHmin / 1e6, 1)} unit="MW" tone="green" />
      <Stat label="Saving potential" value={fmt(t.savingPotential / 1e6, 1)} unit="MW" tone="amber" sub={`${fmt(100 * t.savingPotential / t.actual.furnace, 1)} % of furnace duty`} />
      <Stat label="Pinch (hot / cold)" value={`${fmt(t.pinch.pinchHot - 273.15, 0)} / ${fmt(t.pinch.pinchCold - 273.15, 0)}`} unit="°C" /><Stat label="Energy intensity" value={fmt(data.summary.intensity.GJperTonne, 2)} unit="GJ/t crude" />
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      <Card title="Composite curves — crude preheat network (non-linear enthalpy)"><EChart option={comp} height={300} /><div className="text-[11px] text-slate-400">The horizontal overlap is heat that can be recovered; the gap at the top is the minimum furnace duty.</div></Card>
      <Card title="Grand composite curve"><EChart option={gcc} height={300} /><div className="text-[11px] text-slate-400">The point where it touches zero is the pinch. The model's problem is a "threshold" case if no cold utility is needed below the pinch.</div></Card>
    </div>
    <Card title="Energy target vs ΔTmin (capital vs energy trade-off)"><Table dense cols={[{ key: "dTmin", label: "ΔTmin K", num: true, fmt: (v) => v }, { key: "QHmin", label: "QHmin MW", num: true, fmt: (v) => fmt(v / 1e6, 1) }, { key: "QCmin", label: "QCmin MW", num: true, fmt: (v) => fmt(v / 1e6, 1) }]} rows={t.sweep} />
      <div className="text-[12px] text-slate-400 mt-1">Smaller ΔTmin saves fuel but needs much more exchanger area. The economic ΔTmin balances the two.</div></Card>
    <Card title="Preheat fouling economics: optimal cleaning interval τ* = √(2 C_clean / a)">
      {foul.data ? <Table dense cols={[{ key: "id", label: "Exchanger" }, { key: "name", label: "Service" }, { key: "Q", label: "Duty MW", num: true, fmt: (v) => fmt(v / 1e6, 1) }, { key: "Tfilm", label: "Film T °C", num: true, fmt: (v) => fmt(v - 273.15, 0) }, { key: "rateYr", label: "Fouling rate m²K/W per yr", num: true, fmt: (v) => v > 0 ? v.toExponential(2) : "below threshold" }, { key: "tauDays", label: "Optimal interval days", num: true, fmt: (v) => Number.isFinite(v) ? fmt(v, 0) : "—" }, { key: "annualCost", label: "Fouling + cleaning $/yr", num: true, fmt: (v) => usd(v) }]} rows={foul.data.rows} /> : <div className="text-slate-400 text-[12px]">Running 9 CDU solves…</div>}
      <div className="text-[11px] text-slate-400 mt-1">Ebert-Panchal threshold fouling model with generic constants [A]; cleaning cost and fuel price are placeholders [O]. Low-temperature exchangers sit below the fouling threshold.</div></Card>
    <Card title="Utility use by unit"><Table dense cols={[{ key: "id", label: "Unit" }, { key: "name", label: "Name" }, { key: "firedMW", label: "Fired MW", num: true }, { key: "steamHP", label: "HP t/h", num: true }, { key: "powerMW", label: "Power MW", num: true }, { key: "coolingMW", label: "Cooling MW", num: true }]} rows={data.summary.byUnit} /></Card>
  </div>;
}

export function Optimise() {
  const [tab, setTab] = useState("lp");
  return <div className="p-4 space-y-3">
    <div><div className="text-xl font-semibold">Optimisation centre</div><div className="text-[13px] text-slate-400">Every optimisation here calls the full non-linear refinery model. The aim is to explain trade-offs, not just to give an answer.</div></div>
    <Tabs value={tab} onChange={setTab} tabs={[{ key: "lp", label: "Crude slate (LP) & CO2 trade-off" }, { key: "pareto", label: "Multi-objective (Pareto)" }, { key: "tornado", label: "Sensitivity (tornado)" }, { key: "energy", label: "Energy: pinch & fouling" }]} />
    {tab === "lp" && <SlateLP />}{tab === "pareto" && <Pareto />}{tab === "tornado" && <Tornado />}{tab === "energy" && <Energy />}
    <Note>Capacities, availabilities and prices are illustrative assumptions [A]/[O]. The method is real; the numbers are a teaching case, not investment advice.</Note>
  </div>;
}
