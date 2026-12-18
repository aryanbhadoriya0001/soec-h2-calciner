import { useMemo, useState } from "react";
import { useNav } from "../nav";
import { LESSONS, MCQS, INTERVIEW } from "../data/learn";
import { Card, Tabs, Note } from "../components/ui";

function Basics() {
  const go = useNav((s) => s.go);
  return <div className="space-y-3">
    <Card title="The refinery in 60 seconds">
      <div className="text-[14px] text-slate-300 space-y-2 max-w-4xl">
        <p><b>1. Separate.</b> Crude oil is a mixture. Heating it and letting it boil in a tall column (distillation) splits it by boiling point: gases at the top, naphtha, kerosene, diesel in the middle, heavy residue at the bottom.</p>
        <p><b>2. Convert.</b> The market wants more light fuels and chemicals than crude naturally contains. Conversion units break big molecules into smaller ones: the FCC (with catalyst), the hydrocracker (with hydrogen), the coker (with heat).</p>
        <p><b>3. Treat.</b> Hydrotreaters use hydrogen to remove sulphur so fuels meet clean-fuel standards; the removed sulphur is recovered as solid sulphur.</p>
        <p><b>4. Upgrade.</b> The reformer turns naphtha into high-octane aromatics and produces hydrogen; isomerisation and alkylation make clean gasoline blending components.</p>
        <p><b>5. Make chemicals.</b> The steam cracker turns light streams into ethylene and propylene; polymer plants turn those into plastics; the aromatics complex makes benzene and paraxylene.</p>
        <p><b>6. Blend and ship.</b> Streams are blended into products that must meet specifications (octane, sulphur, density, cetane, vapour pressure).</p>
        <p><b>Around it all:</b> utilities (steam, power, cooling water, fuel), a hydrogen network, safety systems and environmental controls.</p>
      </div>
    </Card>
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">{LESSONS.map((l) => <button key={l.key} onClick={() => go(l.key)} className="card p-3 text-left hover:border-cyan-600"><div className="font-semibold text-cyan-200">{l.title}</div><div className="text-[13px] text-slate-300 mt-1">{l.oneLiner}</div></button>)}</div>
  </div>;
}

function Quiz() {
  const [topic, setTopic] = useState("All");
  const topics = ["All", ...new Set(MCQS.map((q) => q.topic))];
  const qs = useMemo(() => MCQS.filter((q) => topic === "All" || q.topic === topic), [topic]);
  const [ans, setAns] = useState<Record<number, number>>({});
  const score = qs.filter((q) => ans[MCQS.indexOf(q)] === q.answer).length, done = qs.filter((q) => ans[MCQS.indexOf(q)] !== undefined).length;
  return <div className="space-y-3">
    <div className="flex items-center gap-2 flex-wrap">{topics.map((t) => <button key={t} className={`btn ${topic === t ? "btn-on" : ""}`} onClick={() => setTopic(t)}>{t}</button>)}<span className="text-[13px] ml-auto">Score <b className="text-cyan-300">{score}</b> / {done} answered of {qs.length}</span><button className="btn" onClick={() => setAns({})}>Reset</button></div>
    {qs.map((q) => { const i = MCQS.indexOf(q); const a = ans[i]; return <Card key={i} title={<span><span className="chip mr-2 text-slate-400">{q.topic}</span>{q.q}</span>}>
      <div className="flex flex-col gap-1">{q.options.map((o, j) => <button key={j} disabled={a !== undefined} onClick={() => setAns({ ...ans, [i]: j })} className={`text-left text-[13px] px-2 py-1 rounded border ${a === undefined ? "border-slate-700 hover:bg-slate-800" : j === q.answer ? "border-emerald-500 bg-emerald-950" : j === a ? "border-rose-500 bg-rose-950" : "border-slate-800 text-slate-500"}`}>{o}</button>)}</div>
      {a !== undefined && <div className="text-[12px] mt-2 text-slate-300">{a === q.answer ? "✔ Correct. " : "✘ Not quite. "}{q.why}</div>}
    </Card>; })}
  </div>;
}

function Interview() {
  const [open, setOpen] = useState<Record<number, boolean>>({});
  return <div className="space-y-2">{INTERVIEW.map((q, i) => <Card key={i}><div className="flex justify-between gap-3"><div className="text-[14px]">{i + 1}. {q.q}</div><button className="btn shrink-0" onClick={() => setOpen({ ...open, [i]: !open[i] })}>{open[i] ? "Hide" : "Show"} answer outline</button></div>{open[i] && <div className="text-[13px] text-emerald-200 mt-2">{q.hint}</div>}</Card>)}</div>;
}

function Exercises() {
  const go = useNav((s) => s.go);
  const ex = [
    { t: "Hidden instrument fault", d: "Introduce 'Temperature sensor drift' in the troubleshooting page. The furnace outlet temperature on the display stays at setpoint. What is really happening? Compare XI-115 (true value, instructor view) with TI-101, and the fuel flow trend." },
    { t: "Heat balance thinking", d: "In the FCC unit page, raise the riser outlet temperature in the what-if panel. Explain why coke make and regenerator temperature change, using the heat balance." },
    { t: "Hydrogen network", d: "On the hydrogen & sulphur page, cap the SMR at 3 t/h. Which units lose hydrogen first and what happens to diesel? What is the margin penalty?" },
    { t: "Control loop tuning", d: "In the control room's tuning studio, tune a process with τ = 60 s, θ = 30 s using ZN and SIMC. Compare overshoot and robustness." },
    { t: "Debottlenecking", d: "In the optimisation centre, read the shadow prices. Which unit would you debottleneck first, and how much is 1 t/h of extra capacity worth?" },
    { t: "Energy", d: "In the energy tab, change ΔTmin from 10 K to 40 K. Explain the capital-versus-energy trade-off." },
  ];
  return <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">{ex.map((e) => <Card key={e.t} title={e.t}><div className="text-[13px] text-slate-300">{e.d}</div></Card>)}
    <Card title="Mystery fault challenge"><div className="text-[13px] text-slate-300 mb-2">A random disturbance is introduced into the live plant; diagnose it from alarms and trends.</div><button className="btn btn-on" onClick={() => go("trouble")}>Open the challenge</button></Card></div>;
}

export function Learn() {
  const [tab, setTab] = useState("basics");
  return <div className="p-4 space-y-3">
    <div><div className="text-xl font-semibold">Learning centre</div><div className="text-[13px] text-slate-400">Start here if you are new to refining. Each unit page also has its own explanation next to live numbers.</div></div>
    <Tabs value={tab} onChange={setTab} tabs={[{ key: "basics", label: "Basics & units" }, { key: "quiz", label: `Quiz (${MCQS.length} questions)` }, { key: "interview", label: "Interview / viva questions" }, { key: "ex", label: "Hands-on exercises" }]} />
    {tab === "basics" && <Basics />}{tab === "quiz" && <Quiz />}{tab === "interview" && <Interview />}{tab === "ex" && <Exercises />}
    <Note>Content is generic textbook knowledge for training. It does not describe any specific company's plant or procedures.</Note>
  </div>;
}
