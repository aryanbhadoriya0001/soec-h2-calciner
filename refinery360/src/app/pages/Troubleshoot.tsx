import { useEffect, useMemo, useState } from "react";
import { useEngine, call } from "../engine/client";
import { useNav } from "../nav";
import { Card, EChart, fmt, Note, Table, Tabs, ax } from "../components/ui";

type Sc = any;

function FaultTree({ n, depth = 0 }: { n: any; depth?: number }) {
  return <div style={{ marginLeft: depth * 16 }} className="text-[12px]">
    <div className="flex items-center gap-2 py-0.5">{n.gate ? <span className={`chip ${n.gate === "AND" ? "border-violet-500 text-violet-300" : "border-cyan-500 text-cyan-300"}`}>{n.gate}</span> : <span className="chip border-slate-600 text-slate-400">basic</span>}
      <span>{n.label}</span>{n.p !== undefined && <span className="text-slate-500 num">p = {n.p}</span>}</div>
    {n.children?.map((c: any) => <FaultTree key={c.id} n={c} depth={depth + 1} />)}
  </div>;
}

function LiveWatch({ s }: { s: Sc }) {
  const trend = useEngine((st) => st.trend);
  const meta = useEngine((st) => st.meta);
  useEffect(() => { call("watch", { tags: s.watch }); }, [s.id]);
  const opt = useMemo(() => {
    if (!trend) return {};
    const t0 = trend.t[trend.t.length - 1] ?? 0;
    return { tooltip: { trigger: "axis" }, legend: { top: 0, textStyle: { color: "#cbd5e1", fontSize: 10 }, type: "scroll" }, grid: { left: 10, right: 30, top: 40, bottom: 20, containLabel: true },
      xAxis: ax({ type: "value", name: "min", max: 0 }), yAxis: s.watch.map((_: string, i: number) => ax({ type: "value", scale: true, show: i === 0 })),
      series: s.watch.filter((k: string) => trend.series[k]).map((k: string, i: number) => ({ name: `${k} ${meta[k.split(".")[0]]?.desc ?? ""}`, type: "line", showSymbol: false, yAxisIndex: i, data: trend.series[k].map((y, j) => [(trend.t[j] - t0) / 60, y]) })) };
  }, [trend, s.id]);
  return <EChart option={opt} height={240} />;
}

function Diagnosis({ s, all }: { s: Sc; all: Sc[] }) {
  const [imp, setImp] = useState<any>(null);
  const [tab, setTab] = useState("path");
  useEffect(() => { setImp(null); if (s.hasSteady) call("scenarioImpact", { id: s.id }).then(setImp); }, [s.id]);
  void all;
  return <>
    <Tabs value={tab} onChange={setTab} tabs={[{ key: "path", label: "Diagnostic pathway" }, { key: "impact", label: "Plant-wide impact (steady state)" }, { key: "why", label: "Five whys" }, { key: "ft", label: "Fault tree" }, { key: "fmea", label: "FMEA" }]} />
    {tab === "path" && <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      <Card title="Symptoms you would see">{s.symptoms.map((x: string) => <div key={x} className="text-[13px]">• {x}</div>)}</Card>
      <Card title="Possible root causes and the evidence that separates them"><Table dense cols={[{ key: "cause", label: "Root cause" }, { key: "evidence", label: "Evidence to look for" }]} rows={s.rootCauses} /></Card>
      <Card title="Investigation steps (conceptual, not an operating procedure)">{s.investigation.map((x: string, i: number) => <div key={x} className="text-[13px]">{i + 1}. {x}</div>)}</Card>
      <Card title="Engineering principles">{s.principles.map((x: string) => <div key={x} className="text-[13px]">• {x}</div>)}</Card>
    </div>}
    {tab === "impact" && (!s.hasSteady ? <Note>This disturbance is a dynamic / instrument effect with no steady-state equivalent ({s.steadyNote})</Note> : !imp ? <div className="text-slate-400 text-[12px]">Re-solving the whole refinery with the disturbance…</div> :
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        <Card title="Whole-refinery consequence (rigorous steady state)"><div className="text-[11px] text-slate-400 mb-1">{s.steadyNote}</div>
          <Table dense cols={[{ key: "label", label: "Quantity" }, { key: "base", label: "Base", num: true, fmt: (v) => fmt(v, Math.abs(v) < 10 ? 2 : 1) }, { key: "scenario", label: "Disturbed", num: true, fmt: (v) => fmt(v, Math.abs(v) < 10 ? 2 : 1) }, { key: "delta", label: "Change", num: true, fmt: (v) => <span className={Math.abs(v) < 1e-6 ? "text-slate-500" : v > 0 ? "text-amber-300" : "text-sky-300"}>{(v > 0 ? "+" : "") + fmt(v, Math.abs(v) < 10 ? 2 : 1)}</span> }, { key: "unit", label: "" }]} rows={imp.rows} />
          {imp.failedSpecs.length > 0 && <Note tone="warn">Off-spec products: {imp.failedSpecs.join("; ")}</Note>}</Card>
        <Card title="Downstream trace (flow paths from the affected unit)">{imp.trace.slice(0, 14).map((p: string[], i: number) => <div key={i} className="text-[12px]">{p.join("  →  ")}</div>)}
          {imp.newWarnings.length > 0 && <div className="mt-2 text-[11px] text-amber-300">{imp.newWarnings.map((w: string) => <div key={w}>⚠ {w}</div>)}</div>}</Card>
      </div>)}
    {tab === "why" && <Card title="Five whys">{s.fiveWhys.map((w: string, i: number) => <div key={i} className="text-[13px] mb-1" style={{ marginLeft: i * 18 }}><span className="text-cyan-300">{i + 1}.</span> {w}</div>)}</Card>}
    {tab === "ft" && <div className="grid grid-cols-1 xl:grid-cols-2 gap-3"><Card title={`Fault tree · top event probability ${s.pTop.toExponential(2)}`}><FaultTree n={s.faultTree} /></Card>
      <Card title="Minimal cut sets and importance (MOCUS, Birnbaum, Fussell-Vesely)"><div className="text-[12px] mb-2">{s.cutSets.map((c: string[], i: number) => <span key={i} className="chip mr-1 text-slate-300">{"{" + c.join(", ") + "}"}</span>)}</div>
        <Table dense cols={[{ key: "label", label: "Basic event" }, { key: "p", label: "p", num: true, fmt: (v) => v }, { key: "birnbaum", label: "Birnbaum", num: true, fmt: (v) => fmt(v, 3) }, { key: "fussellVesely", label: "Fussell-Vesely", num: true, fmt: (v) => fmt(v, 3) }]} rows={s.importance} /></Card></div>}
    {tab === "fmea" && <Card title="FMEA (S × O × D = RPN)"><Table dense cols={[{ key: "item", label: "Item" }, { key: "mode", label: "Failure mode" }, { key: "effect", label: "Effect" }, { key: "cause", label: "Cause" }, { key: "S", label: "S", num: true, fmt: (v) => v }, { key: "O", label: "O", num: true, fmt: (v) => v }, { key: "D", label: "D", num: true, fmt: (v) => v }, { key: "rpn", label: "RPN", num: true, fmt: (v) => <b className={v >= 100 ? "text-rose-300" : ""}>{v}</b> }, { key: "detection", label: "Detection" }]} rows={s.fmea} /></Card>}
  </>;
}

function CauseEffect() {
  const [ce, setCe] = useState<any>(null); const [busy, setBusy] = useState(false);
  const opt = useMemo(() => ce && ({
    tooltip: { formatter: (p: any) => `${ce.rows[p.data[1]].title}<br/>${ce.tags[p.data[0]]}: score ${p.data[2]}` }, grid: { left: 260, right: 20, top: 10, bottom: 60 },
    xAxis: ax({ type: "category", data: ce.tags, axisLabel: { rotate: 60, color: "#94a3b8", fontSize: 10 } }), yAxis: ax({ type: "category", data: ce.rows.map((r: any) => r.title), axisLabel: { fontSize: 10, color: "#cbd5e1" } }),
    visualMap: { show: false, min: 0, max: 9, inRange: { color: ["#0f172a", "#155e75", "#f59e0b", "#ef4444"] } },
    series: [{ type: "heatmap", data: ce.rows.flatMap((r: any, i: number) => ce.tags.map((_: string, j: number) => [j, i, r.score[j]])), label: { show: true, formatter: (p: any) => p.data[2] || "", fontSize: 9 } }],
  }), [ce]);
  return <Card title="Cause-and-effect matrix (generated by simulating every disturbance for 3 h)" right={<button className="btn btn-on" disabled={busy} onClick={() => { setBusy(true); call("causeEffect").then((d) => { setCe(d); setBusy(false); }); }}>{busy ? "Simulating 16 × 3 h…" : ce ? "Recompute" : "Generate"}</button>}>
    {ce ? <><EChart option={opt} height={520} /><div className="text-[11px] text-slate-400">Score 9 = strong deviation, 3 = moderate, 1 = weak (relative to the tag's range). Note: sensor drift and valve stiction barely move the displayed variables — that is why hidden faults are hard.</div></> : <div className="text-[12px] text-slate-400">Runs the dynamic plant with each of the 16 disturbances and records how far every key tag moves. Takes about 10 s.</div>}
  </Card>;
}

export function Troubleshoot() {
  const [list, setList] = useState<Sc[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [sev, setSev] = useState(0.7);
  const [mode, setMode] = useState<"learn" | "mystery">("learn");
  const [mystery, setMystery] = useState<string | null>(null);
  const [guess, setGuess] = useState<string | null>(null);
  const snap = useEngine((st) => st.snap);
  const go = useNav((st) => st.go);
  useEffect(() => { call("scenarios").then((d) => { setList(d); setSelId(d[0].id); }); }, []);
  if (!list.length || !snap) return <div className="p-6">Loading scenarios…</div>;
  const s = list.find((x) => x.id === (mode === "mystery" && mystery ? mystery : selId))!;
  const active = Object.keys(snap.faults);
  const startMystery = async () => {
    await call("clearFaults"); await call("clock", { reset: true });
    const pick = list[Math.floor(Math.random() * list.length)];
    setMystery(pick.id); setGuess(null);
    await call("fault", { id: pick.id, severity: 0.8 }); await call("clock", { speed: 60, running: true }); useEngine.setState({ speed: 60, running: true });
  };
  return <div className="p-4 space-y-3">
    <div className="flex items-center justify-between"><div><div className="text-xl font-semibold">Troubleshooting simulator</div><div className="text-[13px] text-slate-400">Introduce a disturbance into the live plant, watch how it propagates, then work out the root cause.</div></div>
      <Tabs value={mode} onChange={(m) => setMode(m as any)} tabs={[{ key: "learn", label: "Guided (cause is known)" }, { key: "mystery", label: "Mystery fault challenge" }]} /></div>
    {mode === "mystery" ? <Card title="Mystery fault: a random disturbance is introduced; you diagnose it from the plant's behaviour">
      <div className="flex gap-2 items-center"><button className="btn btn-on" onClick={startMystery}>{mystery ? "New mystery fault" : "Start"}</button>
        <span className="text-[12px] text-slate-400">The plant is reset and the clock runs at 60×. Use the control room (alarms, trends, faceplates) to investigate, then choose your diagnosis.</span>
        <button className="btn" onClick={() => go("control")}>Go to control room</button></div>
      {mystery && <div className="mt-3"><div className="text-[12px] text-slate-400 mb-1">Your diagnosis:</div><div className="flex flex-wrap gap-1">{list.map((x) => <button key={x.id} className={`btn ${guess === x.id ? (x.id === mystery ? "bg-emerald-800 border-emerald-400" : "bg-rose-900 border-rose-500") : ""}`} onClick={() => setGuess(x.id)}>{x.title}</button>)}</div>
        {guess && (guess === mystery ? <Note>Correct: {s.title}. Below is the full diagnostic pathway.</Note> : <Note tone="warn">Not quite. Look again at which variables moved first and which controller outputs are saturating.</Note>)}</div>}
      {mystery && guess === mystery && <div className="mt-3"><Diagnosis s={s} all={list} /></div>}
    </Card> : <div className="grid grid-cols-1 xl:grid-cols-4 gap-3">
      <Card title="Disturbances (16)" className="xl:col-span-1"><div className="space-y-0.5 max-h-[680px] overflow-auto">{list.map((x) => <button key={x.id} onClick={() => setSelId(x.id)} className={`w-full text-left text-[12px] px-2 py-1 rounded ${x.id === selId ? "bg-cyan-950 text-cyan-200" : "hover:bg-slate-800"}`}>
        <span className={`chip mr-1 ${active.includes(x.id) ? "border-rose-500 text-rose-300" : "text-slate-500"}`}>{x.category}</span>{x.title}</button>)}</div></Card>
      <div className="xl:col-span-3 space-y-3">
        <Card title={s.title} right={<span className="text-[11px] text-slate-400">area {s.area}</span>}>
          <div className="text-[13px] text-slate-200 mb-2"><b>Initiating event.</b> {s.initiatingEvent}</div>
          <div className="text-[12px] text-slate-400 mb-2">Equipment involved: {s.equipment.join(", ")}</div>
          <div className="flex items-center gap-2 text-[12px]"><span>Severity</span><input type="range" min={0.1} max={1} step={0.1} value={sev} onChange={(e) => setSev(+e.target.value)} /><span className="num w-10">{Math.round(sev * 100)} %</span>
            {active.includes(s.id) ? <button className="btn bg-rose-900 border-rose-500" onClick={() => call("fault", { id: s.id, severity: 0 })}>Remove disturbance</button> : <button className="btn btn-on" onClick={() => call("fault", { id: s.id, severity: sev })}>Introduce into live plant</button>}
            <button className="btn" onClick={() => { call("clock", { speed: 60, running: true }); useEngine.setState({ speed: 60, running: true }); }}>Run at 60×</button>
            <button className="btn" onClick={() => go("control", s.area)}>Open {s.area} display</button></div>
          {s.instructor && <div className="text-[11px] text-slate-500 mt-1">Instructor notes: {s.instructor.join(" ")}</div>}
        </Card>
        <Card title="Live response of the key variables (sim time)"><LiveWatch s={s} /><div className="text-[11px] text-slate-400">Active alarms: {snap.alarms.filter((a) => a.active).map((a) => `${a.tag} ${a.level}`).join(", ") || "none"}</div></Card>
        <Diagnosis s={s} all={list} />
      </div>
    </div>}
    <CauseEffect />
    <Note>These are training simulations of generic equipment. Investigation steps describe engineering reasoning, not operating or emergency instructions for any real plant.</Note>
  </div>;
}
