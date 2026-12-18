import { useEffect, useMemo, useState } from "react";
import { useEngine, call } from "../engine/client";
import { useNav } from "../nav";
import { DISPLAYS, Display, Shape, pvOf } from "../data/dcs";
import { Card, EChart, fmt, Tabs, Note, ax, Table } from "../components/ui";

const AREA_TABS = DISPLAYS.map((d) => ({ key: d.area, label: d.area === "CDU" ? "CDU / VDU" : d.area === "FCC" ? "FCC" : d.area === "U-330" ? "Diesel HDT" : d.area === "U-510" ? "H2 header" : d.area === "U-900" ? "Steam & CW" : "Tank farm" }));

function ShapeSvg({ s }: { s: Shape }) {
  const st = { fill: "#1a2540", stroke: "#64748b", strokeWidth: 1.5 };
  const lab = s.label && <text x={s.x + s.w / 2} y={s.y + s.h + 13} textAnchor="middle" fontSize="10" fill="#94a3b8">{s.label}</text>;
  switch (s.t) {
    case "column": return <g><rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.w / 2} {...st} />{Array.from({ length: Math.floor(s.h / 22) }, (_, i) => <line key={i} x1={s.x + 6} x2={s.x + s.w - 6} y1={s.y + 20 + i * 22} y2={s.y + 20 + i * 22} stroke="#334155" />)}{lab}</g>;
    case "hvessel": return <g><rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.h / 2} {...st} />{lab}</g>;
    case "vessel": case "reactor": return <g><rect x={s.x} y={s.y} width={s.w} height={s.h} rx={Math.min(s.w, s.h) / 3} {...st} />{lab}</g>;
    case "riser": return <g><rect x={s.x} y={s.y} width={s.w} height={s.h} {...st} /></g>;
    case "furnace": return <g><path d={`M${s.x},${s.y + s.h} L${s.x},${s.y + s.h * 0.35} L${s.x + s.w * 0.35},${s.y} L${s.x + s.w * 0.65},${s.y} L${s.x + s.w},${s.y + s.h * 0.35} L${s.x + s.w},${s.y + s.h} Z`} {...st} /><path d={`M${s.x + s.w * 0.3},${s.y + s.h - 8} q8,-25 ${s.w * 0.2},-35 q8,10 ${s.w * 0.2},35`} fill="#f97316" opacity="0.6" />{lab}</g>;
    case "hx": return <g><rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.h / 2} {...st} /><path d={`M${s.x + 8},${s.y + s.h / 2} h${s.w - 16}`} stroke="#475569" strokeDasharray="4 3" />{lab}</g>;
    case "pump": return <g><circle cx={s.x + s.w / 2} cy={s.y + s.h / 2} r={s.w / 2} {...st} /><path d={`M${s.x + s.w / 2},${s.y} h${s.w / 2}`} stroke="#64748b" strokeWidth={3} />{lab}</g>;
    case "comp": return <g><path d={`M${s.x},${s.y} L${s.x + s.w},${s.y + s.h * 0.25} L${s.x + s.w},${s.y + s.h * 0.75} L${s.x},${s.y + s.h} Z`} {...st} />{lab}</g>;
    case "tank": return <g><rect x={s.x} y={s.y} width={s.w} height={s.h} {...st} /><ellipse cx={s.x + s.w / 2} cy={s.y} rx={s.w / 2} ry={10} {...st} />{lab}</g>;
    case "tower": return <g><path d={`M${s.x},${s.y + s.h} Q${s.x + s.w * 0.25},${s.y + s.h / 2} ${s.x + s.w * 0.1},${s.y} L${s.x + s.w * 0.9},${s.y} Q${s.x + s.w * 0.75},${s.y + s.h / 2} ${s.x + s.w},${s.y + s.h} Z`} {...st} />{lab}</g>;
    default: return <g><rect x={s.x} y={s.y} width={s.w} height={s.h} rx={4} {...st} /><text x={s.x + s.w / 2} y={s.y + s.h / 2 + 4} textAnchor="middle" fontSize="11" fill="#cbd5e1">{s.label}</text></g>;
  }
}

function Schematic({ d, sel, onSel }: { d: Display; sel: string | null; onSel: (t: string) => void }) {
  const snap = useEngine((s) => s.snap);
  const meta = useEngine((s) => s.meta);
  if (!snap) return null;
  const v = snap.values;
  const alarmed = new Map(snap.alarms.filter((a) => a.active || a.state === "UNACK").map((a) => [a.tag, a]));
  const tank = d.area === "U-950" ? d.shapes.find((s) => s.t === "tank") : null;
  return <svg viewBox="0 0 1000 545" className="w-full bg-[#0a1020] rounded-md border border-slate-800" style={{ maxHeight: 560 }}>
    {d.lines.map((l, i) => <polyline key={i} points={l.p.map((q) => q.join(",")).join(" ")} fill="none" stroke={l.c ?? "#94a3b8"} strokeWidth={2} strokeDasharray={l.dash ? "5 4" : undefined} />)}
    {d.shapes.map((s, i) => <ShapeSvg key={i} s={s} />)}
    {tank && <rect x={tank.x + 2} y={tank.y + tank.h * (1 - v["LI-951"] / 100)} width={tank.w - 4} height={tank.h * (v["LI-951"] / 100)} fill="#facc15" opacity={0.25} />}
    {d.texts?.map((t, i) => <text key={i} x={t.x} y={t.y} fontSize="10" fill="#64748b">{t.s}</text>)}
    {d.valves.map((va) => {
      const pos = snap.valves[va.tag]?.pos ?? (snap.status[va.tag] === "open" ? 100 : snap.status[va.tag] ? 0 : NaN);
      const bad = snap.valves[va.tag]?.fault && snap.valves[va.tag]?.fault !== "none";
      return <g key={va.tag} transform={`translate(${va.x},${va.y})`}><path d="M-9,-6 L9,6 L9,-6 L-9,6 Z" fill={pos > 0.5 ? "#16a34a" : "#475569"} stroke="#cbd5e1" strokeWidth={1} />
        <text y={-10} textAnchor="middle" fontSize="9" fill={bad ? "#fca5a5" : "#94a3b8"}>{va.tag} {fmt(pos, 0)}%</text></g>;
    })}
    {d.tags.map((t) => {
      const isPid = !!snap.pids[t.tag];
      const pvTag = isPid ? pvOf(t.tag) : t.tag;
      const m = meta[pvTag]; const val = v[pvTag];
      const al = alarmed.get(pvTag) ?? alarmed.get(t.tag + ".OP");
      const col = al ? (al.priority === "critical" ? "#ef4444" : al.priority === "high" ? "#f97316" : "#facc15") : "#334155";
      const bad = snap.sensors[pvTag]?.bad;
      const w = isPid ? 118 : 104;
      return <g key={t.tag} transform={`translate(${t.x},${t.y})`} style={{ cursor: "pointer" }} onClick={() => onSel(t.tag)}>
        <rect width={w} height={isPid ? 44 : 32} rx={4} fill={sel === t.tag ? "#0e3a4f" : "#0f172a"} stroke={col} strokeWidth={al ? 2 : 1} className={al && (al.state === "UNACK") ? "blink" : ""} />
        <text x={5} y={11} fontSize="9" fill="#7dd3fc">{t.tag}{m?.kind === "calc" ? " (calc)" : ""}</text>
        <text x={5} y={26} fontSize="13" fill={bad ? "#f472b6" : "#f1f5f9"} className="num">{bad ? "BAD PV" : fmt(val, Math.abs(val) < 10 ? 2 : 1)} <tspan fontSize="9" fill="#94a3b8">{m?.unit}</tspan></text>
        {isPid && <text x={5} y={39} fontSize="9" fill="#a5b4fc">{snap.pids[t.tag].mode} SP {fmt(snap.pids[t.tag].sp, 1)} OP {fmt(snap.pids[t.tag].op, 0)}%</text>}
      </g>;
    })}
  </svg>;
}

function Faceplate({ tag }: { tag: string }) {
  const snap = useEngine((s) => s.snap)!;
  const meta = useEngine((s) => s.meta);
  const p = snap.pids[tag];
  const [sp, setSp] = useState(""); const [op, setOp] = useState("");
  const [tn, setTn] = useState<{ Kc: string; Ti: string; Td: string } | null>(null);
  useEffect(() => { setSp(""); setOp(""); setTn(null); }, [tag]);
  if (!p) {
    const m = meta[tag]; const se = snap.sensors[tag];
    return <Card title={`${tag} — ${m?.desc ?? ""}`}>
      <div className="num text-2xl">{fmt(snap.values[tag], 2)} <span className="text-sm text-slate-400">{m?.unit}</span></div>
      <div className="text-[12px] text-slate-400">Range {m?.lo} to {m?.hi} {m?.unit} · {m?.kind === "calc" ? "calculated (inferential / soft sensor)" : "measured"}</div>
      {se && <div className="text-[12px] mt-1">Transmitter status: {se.bad ? <span className="text-rose-300">BAD</span> : "good"} {se.fault !== "none" && <span className="text-amber-300">(fault: {se.fault})</span>}</div>}
      {m?.kind !== "calc" && se && <div className="mt-2 flex flex-wrap gap-1 text-[11px]"><span className="text-slate-400 w-full">Instructor: inject an instrument fault</span>
        {["frozen", "bias", "drift", "failHigh", "failLow", "none"].map((f) => <button key={f} className="btn" onClick={() => call("sensorFault", { tag, fault: f, arg: f === "bias" ? 0.05 * ((m?.hi ?? 1) - (m?.lo ?? 0)) : f === "drift" ? 0.001 * ((m?.hi ?? 1) - (m?.lo ?? 0)) : 0 })}>{f}</button>)}</div>}
    </Card>;
  }
  const pv = snap.values[pvOf(tag)];
  const pct = (x: number) => Math.max(0, Math.min(100, (100 * (x - p.pvLo)) / (p.pvHi - p.pvLo)));
  const m = meta[pvOf(tag)];
  return <Card title={`${tag} faceplate — ${m?.desc ?? ""}`}>
    <div className="flex gap-4">
      <div className="flex gap-3">
        {[["PV", pct(pv), "#22d3ee"], ["SP", pct(p.sp), "#a78bfa"], ["OP", p.op, "#f59e0b"]].map(([l, h, c]) => <div key={l as string} className="flex flex-col items-center">
          <div className="w-7 h-40 bg-slate-800 rounded relative overflow-hidden"><div className="absolute bottom-0 w-full" style={{ height: `${h}%`, background: c as string }} /></div><div className="text-[10px] text-slate-400 mt-1">{l as string}</div></div>)}
      </div>
      <div className="flex-1 text-[12px] space-y-1.5">
        <div className="num">PV <b className="text-cyan-300 text-[15px]">{fmt(pv, 2)}</b> {m?.unit} · SP <b className="text-violet-300">{fmt(p.sp, 2)}</b> · OP <b className="text-amber-300">{fmt(p.op, 1)} %</b></div>
        <div className="flex gap-1">{(["MAN", "AUTO", "CAS"] as const).map((md) => <button key={md} className={`btn ${p.mode === md ? "btn-on" : ""}`} onClick={() => call("pid", { tag, mode: md })}>{md}</button>)}</div>
        <div className="flex gap-1 items-center"><span className="w-8">SP</span><input className="w-20 bg-slate-900 border border-slate-700 rounded px-1" value={sp} placeholder={fmt(p.sp, 1)} onChange={(e) => setSp(e.target.value)} /><button className="btn" disabled={p.mode !== "AUTO" || sp === ""} onClick={() => { call("pid", { tag, sp: +sp }); setSp(""); }}>Set</button></div>
        <div className="flex gap-1 items-center"><span className="w-8">OP</span><input className="w-20 bg-slate-900 border border-slate-700 rounded px-1" value={op} placeholder={fmt(p.op, 1)} onChange={(e) => setOp(e.target.value)} /><button className="btn" disabled={p.mode !== "MAN" || op === ""} onClick={() => { call("pid", { tag, op: +op }); setOp(""); }}>Set</button><span className="text-slate-500">(MAN only)</span></div>
        <div className="text-slate-400">Tuning: Kc {fmt(p.tuning.Kc, 2)} · Ti {fmt(p.tuning.Ti, 0)} s · Td {fmt(p.tuning.Td, 0)} s · {p.direct ? "direct" : "reverse"} acting</div>
        {tn ? <div className="flex gap-1 items-center">{(["Kc", "Ti", "Td"] as const).map((k) => <input key={k} className="w-14 bg-slate-900 border border-slate-700 rounded px-1" value={tn[k]} onChange={(e) => setTn({ ...tn, [k]: e.target.value })} />)}<button className="btn" onClick={() => { call("pid", { tag, tuning: { Kc: +tn.Kc, Ti: +tn.Ti, Td: +tn.Td } }); setTn(null); }}>Apply</button></div>
          : <button className="btn" onClick={() => setTn({ Kc: String(p.tuning.Kc), Ti: String(p.tuning.Ti), Td: String(p.tuning.Td) })}>Edit tuning</button>}
        <div className="text-[11px] text-slate-500">Training controller (ISA form, anti-windup, bumpless transfer). Not a copy of any vendor's DCS block.</div>
      </div>
    </div>
  </Card>;
}

function TrendPanel({ tags }: { tags: string[] }) {
  const trend = useEngine((s) => s.trend);
  const meta = useEngine((s) => s.meta);
  useEffect(() => { call("watch", { tags }); }, [tags.join(",")]);
  const option = useMemo(() => {
    if (!trend) return {};
    const t0 = trend.t[trend.t.length - 1] ?? 0;
    // DCS convention: every pen is plotted in % of its own instrument range; the tooltip shows engineering units
    const rng = (k: string) => { const m = meta[k.split(".")[0]]; if (k.endsWith(".OP")) return { lo: 0, hi: 100, u: "%" }; const pm = meta[pvOf(k.split(".")[0])]; const mm = m ?? pm; return { lo: mm?.lo ?? 0, hi: mm?.hi ?? 100, u: mm?.unit ?? "" }; };
    const ser = tags.filter((k) => trend.series[k]);
    return {
      tooltip: { trigger: "axis", formatter: (ps: any[]) => `${fmt(ps[0]?.data?.[0], 1)} min<br/>` + ps.map((p) => `${p.marker}${p.seriesName}: <b>${fmt(p.data[2], 2)}</b> ${rng(ser[p.seriesIndex]).u}`).join("<br/>") },
      legend: { textStyle: { color: "#cbd5e1", fontSize: 10 }, top: 0, type: "scroll" }, grid: { left: 10, right: 10, top: 30, bottom: 25, containLabel: true },
      xAxis: ax({ type: "value", name: "min", min: (v: any) => v.min, max: 0, axisLabel: { color: "#94a3b8", formatter: (x: number) => x.toFixed(0) } }),
      yAxis: ax({ type: "value", min: 0, max: 100, name: "% of range" }),
      series: ser.map((k) => { const r = rng(k); return { name: `${k} [${r.lo}-${r.hi} ${r.u}]`, type: "line", showSymbol: false, data: trend.series[k].map((y, j) => [(trend.t[j] - t0) / 60, (100 * (y - r.lo)) / (r.hi - r.lo), y]) }; }),
    };
  }, [trend, tags.join(",")]);
  return <Card title="Trends (pens in % of instrument range; hover for engineering units; last 4 h of sim time)"><EChart option={option} height={260} /></Card>;
}

function AlarmSummary() {
  const snap = useEngine((s) => s.snap)!;
  const pc = { critical: "text-rose-400", high: "text-orange-300", medium: "text-yellow-300", low: "text-sky-300" } as Record<string, string>;
  const k = snap.alarmKpis as any;
  return <Card title="Alarm summary (ISA-18.2 states)" right={<div className="flex gap-2 items-center text-[11px] text-slate-400"><span>last 10 min: {k?.per10min ?? 0} · standing {k?.standing ?? 0} · chattering {k?.chattering ?? 0}</span><button className="btn" onClick={() => call("ack", {})}>Acknowledge all</button></div>}>
    {snap.alarms.length === 0 ? <div className="text-[12px] text-slate-500">No alarms. Introduce a disturbance from the troubleshooting page or move a controller to see alarms.</div> :
      <Table dense cols={[{ key: "priority", label: "Priority", fmt: (v) => <span className={pc[v]}>{v}</span> }, { key: "tag", label: "Tag" }, { key: "level", label: "Type" }, { key: "message", label: "Message" }, { key: "state", label: "State", fmt: (v) => <span className={v === "UNACK" ? "blink text-rose-300" : ""}>{v}</span> }, { key: "since", label: "Since", num: true, fmt: (v) => `${fmt(v / 60, 1)} min` },
        { key: "key", label: "", fmt: (v) => <span className="flex gap-1"><button className="btn" onClick={() => call("ack", { key: v })}>Ack</button><button className="btn" onClick={() => call("shelve", { key: v, duration: 1800 })}>Shelve 30 min</button></span> }]} rows={snap.alarms} />}
  </Card>;
}

function Inputs() {
  const snap = useEngine((s) => s.snap)!;
  const I = snap.inputs as any;
  const set = (k: string, v: unknown) => call("input", { [k]: v });
  const num = (k: string, label: string, step: number) => <div className="flex items-center gap-1"><span className="w-44 text-slate-400">{label}</span><button className="btn" onClick={() => set(k, I[k] - step)}>−</button><span className="num w-16 text-center">{fmt(I[k], 1)}</span><button className="btn" onClick={() => set(k, I[k] + step)}>+</button></div>;
  return <Card title="Operator boundary handles">
    <div className="text-[12px] space-y-1">
      {num("crudeSP", "Crude charge target (t/h)", 25)}{num("fccFeed", "FCC feed (t/h)", 10)}{num("fccTfeed", "FCC feed temperature (°C)", 10)}{num("dhdtFeed", "DHDT feed (t/h)", 10)}{num("twb", "Ambient wet bulb (°C)", 2)}
      <div className="flex gap-1 pt-1"><button className={`btn ${I.shipPump ? "btn-on" : ""}`} onClick={() => set("shipPump", !I.shipPump)}>Shipping pump P-951 {I.shipPump ? "enabled" : "disabled"}</button>
        <button className="btn" disabled={!snap.trips["I-951"]} onClick={() => set("resetTrip", true)}>Reset interlock I-951</button></div>
      {snap.trips["I-951"] && <Note tone="warn">Interlock I-951 has tripped: inlet valve XV-951 closed because 2 of 3 level transmitters read above 95 %. It can only be reset when 2 of 3 read healthy. (Conceptual demonstration of a 2oo3 SIF, not an operating procedure.)</Note>}
    </div>
  </Card>;
}

function Messages() {
  const snap = useEngine((s) => s.snap)!;
  return <Card title="Event log"><div className="text-[11px] max-h-40 overflow-auto space-y-0.5">{[...snap.messages].reverse().map((m, i) => <div key={i}><span className="num text-slate-500">{fmt(m.t / 60, 1)} min</span> {m.text}</div>)}</div></Card>;
}

function TuningStudio() {
  const [m, setM] = useState({ K: 1.5, tau: 60, theta: 10, rule: "SIMC", tauc: 10 });
  const [res, setRes] = useState<any>(null);
  const run = () => call("tuning", { ...m, tEnd: 8 * (m.tau + m.theta) }).then(setRes);
  useEffect(() => { run(); }, []);
  const opt = res && { tooltip: { trigger: "axis" }, legend: { textStyle: { color: "#cbd5e1" } }, grid: { left: 40, right: 20, top: 30, bottom: 30 }, xAxis: ax({ type: "value", name: "s" }), yAxis: ax({ type: "value" }),
    series: [{ name: "PV", type: "line", showSymbol: false, data: res.sim.t.map((t: number, i: number) => [t, res.sim.pv[i]]) }, { name: "SP", type: "line", showSymbol: false, data: res.sim.t.map((t: number, i: number) => [t, res.sim.sp[i]]) }, { name: "OP", type: "line", showSymbol: false, data: res.sim.t.map((t: number, i: number) => [t, res.sim.op[i]]) }] };
  return <Card title="Loop tuning studio (first-order-plus-dead-time process)">
    <div className="flex flex-wrap gap-3 text-[12px] items-center">
      {(["K", "tau", "theta", "tauc"] as const).map((k) => <label key={k} className="flex items-center gap-1">{k === "tau" ? "τ (s)" : k === "theta" ? "θ dead time (s)" : k === "tauc" ? "τc (SIMC/IMC)" : "Gain K"}<input className="w-16 bg-slate-900 border border-slate-700 rounded px-1" value={(m as any)[k]} onChange={(e) => setM({ ...m, [k]: +e.target.value })} /></label>)}
      <select className="bg-slate-900 border border-slate-700 rounded" value={m.rule} onChange={(e) => setM({ ...m, rule: e.target.value })}>{["SIMC", "IMC", "ZN", "CC"].map((r) => <option key={r}>{r}</option>)}</select>
      <button className="btn btn-on" onClick={run}>Tune and simulate</button>
    </div>
    {res && <><div className="text-[12px] mt-2 num">Kc {fmt(res.tuning.Kc, 3)} · Ti {fmt(res.tuning.Ti, 1)} s · Td {fmt(res.tuning.Td, 1)} s · overshoot {fmt(res.sim.metricsSp.overshoot, 1)} % · settling {fmt(res.sim.metricsSp.settlingTime, 0)} s · setpoint IAE {fmt(res.sim.metricsSp.iae, 0)} · disturbance IAE {fmt(res.sim.metricsDist.iae, 0)}</div><EChart option={opt} height={240} /></>}
    <div className="text-[11px] text-slate-500">Setpoint step at 10 % of the run, load disturbance at 55 %. Rules: Skogestad SIMC, IMC, Ziegler-Nichols, Cohen-Coon. Try ZN to see why it is called aggressive.</div>
  </Card>;
}

export function ControlRoom() {
  const { area, go } = useNav();
  const [tab, setTab] = useState("display");
  const d = DISPLAYS.find((x) => x.area === area) ?? DISPLAYS[0];
  const [sel, setSel] = useState<string | null>(null);
  const snap = useEngine((s) => s.snap);
  useEffect(() => setSel(null), [area]);
  const trendTags = useMemo(() => (sel ? (snap?.pids[sel] ? [pvOf(sel), `${sel}.SP`, `${sel}.OP`] : [sel]) : d.trend), [sel, d.area]);
  if (!snap) return null;
  return <div className="p-4 space-y-3">
    <div className="flex items-center justify-between"><div><div className="text-xl font-semibold">Control room</div><div className="text-[13px] text-slate-400">A live dynamic simulation with real PID controllers, valves, sensors, alarms and an interlock. Click any tag to open its faceplate.</div></div>
      <Tabs tabs={[{ key: "display", label: "Unit displays" }, { key: "tuning", label: "Loop tuning studio" }]} value={tab} onChange={setTab} /></div>
    {tab === "tuning" ? <TuningStudio /> : <>
      <Tabs tabs={AREA_TABS} value={d.area} onChange={(a) => go("control", a)} />
      <div className="grid grid-cols-1 2xl:grid-cols-3 gap-3">
        <div className="2xl:col-span-2 space-y-3"><Card title={d.title}><Schematic d={d} sel={sel} onSel={setSel} /></Card><TrendPanel tags={trendTags} /></div>
        <div className="space-y-3">{sel ? <Faceplate tag={sel} /> : <Card title="Faceplate"><div className="text-[12px] text-slate-400">Select a tag on the display. Controllers (…IC-…) show PV, SP and OP with MAN / AUTO / CAS modes. Indicators (calc) are soft sensors computed from the model.</div></Card>}<Inputs /><Messages /></div>
      </div>
      <AlarmSummary />
    </>}
  </div>;
}
