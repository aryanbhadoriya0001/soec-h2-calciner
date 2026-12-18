import { lazy, Suspense, useEffect, useState } from "react";
import { useEngine, clock, CASES, setCase } from "./engine/client";
import { useNav, NAV } from "./nav";
import { Overview } from "./pages/Overview";
import { UnitPage } from "./pages/UnitPage";
import { ControlRoom } from "./pages/ControlRoom";
import { Optimise } from "./pages/Optimise";
import { Troubleshoot } from "./pages/Troubleshoot";
import { SafetyEnv } from "./pages/SafetyEnv";
import { Learn } from "./pages/Learn";
import { ModelPage } from "./pages/ModelPage";
import { SitePage } from "./pages/SitePage";
import { Tour } from "./components/Tour";
import { LESSONS } from "./data/learn";
const Plant3D = lazy(() => import("./three/Plant3D"));

const hms = (t: number) => { const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = Math.floor(t % 60); return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`; };

function TopBar() {
  const { snap, running, speed, caseId, ready, switching } = useEngine();
  const go = useNav((s) => s.go), setTour = useNav((s) => s.setTour);
  const al = snap?.alarms ?? [];
  const unack = al.filter((a) => a.state === "UNACK" || a.state === "RTN_UNACK").length;
  const crit = al.filter((a) => a.active && (a.priority === "critical" || a.priority === "high")).length;
  return <div className="h-12 flex items-center gap-3 px-4 border-b border-slate-800 bg-[#0d1629]">
    <div className="font-semibold tracking-wide text-cyan-300">INTEGRATED REFINERY 360</div>
    <div className="text-[11px] text-slate-500 hidden lg:block">Training digital twin · conceptual model · not a real plant</div>
    <div className="flex-1" />
    <select className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[12px] text-slate-200" value={caseId} disabled={!ready || switching} onChange={(e) => setCase(e.target.value)} title="Site case: changes the whole simulator">
      {CASES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
    </select>
    <div className="flex items-center gap-1 text-[12px]">
      <span className="text-slate-400 mr-1">Sim clock</span>
      <span className="num text-slate-100 w-16">{snap ? hms(snap.t) : "--:--:--"}</span>
      <button className={`btn ${running ? "btn-on" : ""}`} onClick={() => clock.play()} title="Play">▶</button>
      <button className={`btn ${!running ? "btn-on" : ""}`} onClick={() => clock.pause()} title="Pause">❚❚</button>
      {[1, 10, 60, 300].map((s) => <button key={s} className={`btn ${speed === s ? "btn-on" : ""}`} onClick={() => clock.speed(s)}>{s}×</button>)}
      <button className="btn" onClick={() => clock.reset()} title="Reset the dynamic plant to steady state">Reset</button>
    </div>
    <button className={`btn ${crit ? "bg-rose-900 border-rose-500" : ""} ${unack ? "blink" : ""}`} onClick={() => go("control")}>Alarms {al.filter((a) => a.active).length}{unack ? ` (${unack} unack)` : ""}</button>
    <button className="btn bg-cyan-900 border-cyan-500" onClick={() => setTour(0)}>Guided tour</button>
  </div>;
}

function Side() {
  const { page, go } = useNav();
  const groups = [...new Set(NAV.map((n) => n.group))];
  return <div className="w-56 shrink-0 border-r border-slate-800 bg-[#0d1629] overflow-y-auto py-2">
    {groups.map((g) => <div key={g} className="mb-2">
      <div className="px-4 py-1 text-[10px] uppercase tracking-widest text-slate-500">{g}</div>
      {NAV.filter((n) => n.group === g).map((n) => <button key={n.key} onClick={() => go(n.key)} className={`w-full text-left px-4 py-1.5 text-[13px] flex gap-2 ${page === n.key ? "bg-cyan-950 text-cyan-200 border-l-2 border-cyan-400" : "text-slate-300 hover:bg-slate-800/60"}`}>
        <span className="w-5 text-slate-500 num text-right">{n.n ?? ""}</span><span>{n.label}</span></button>)}
    </div>)}
  </div>;
}

export function App() {
  const { ready, error, initMs, epoch, caseId, switching } = useEngine();
  const page = useNav((s) => s.page);
  // the 3D scene stays mounted after its first visit (keeps camera state and avoids WebGL context churn)
  const [seen3d, setSeen3d] = useState(false);
  useEffect(() => { if (page === "plant3d") setSeen3d(true); }, [page]);
  let body;
  if (error) body = <div className="p-8 text-rose-300">Engine error: {error}</div>;
  else if (!ready) body = <div className="p-10 text-slate-300"><div className="text-lg mb-2">Starting the simulation engine…</div><div className="text-sm text-slate-500">Solving the full refinery flowsheet (about 30 unit models, thermodynamics, element balances) and calibrating the dynamic plant. This takes a few seconds.</div></div>;
  else if (page === "overview") body = <Overview />;
  else if (page === "plant3d") body = null;
  else if (page === "control") body = <ControlRoom />;
  else if (page === "optimise") body = <Optimise />;
  else if (page === "trouble") body = <Troubleshoot />;
  else if (page === "safety") body = <SafetyEnv />;
  else if (page === "learn") body = <Learn />;
  else if (page === "model") body = <ModelPage />;
  else if (page === "site") body = <SitePage />;
  else if (LESSONS.some((l) => l.key === page)) body = <UnitPage k={page} />;
  return <div className="h-full flex flex-col">
    <TopBar />
    <div className="flex flex-1 min-h-0">
      <Side />
      <main className="flex-1 overflow-y-auto relative">
        {ready && seen3d && <div className="absolute inset-0" style={{ display: page === "plant3d" ? "block" : "none" }}><Suspense fallback={<div className="p-6">Loading 3D…</div>}><Plant3D active={page === "plant3d"} /></Suspense></div>}
        {ready && caseId !== "generic" && page !== "site" && page !== "plant3d" && <div className="mx-4 mt-3 px-3 py-1.5 rounded border border-amber-700/60 bg-amber-950/40 text-[12px] text-amber-200">Site case: one equivalent train of the Jamnagar-type public-data case, {caseId === "R1" ? "refinery 1" : "refinery 2"} (independent educational approximation, not site data). <button className="underline" onClick={() => useNav.getState().go("site")}>Site view</button></div>}
        <div key={epoch}>{body}</div>
        {switching && <div className="absolute inset-0 z-50 bg-slate-950/80 flex items-center justify-center text-slate-200"><div><div className="text-lg">Switching site case…</div><div className="text-sm text-slate-400">Re-solving the flowsheet and re-calibrating the dynamic plant.</div></div></div>}
      </main>
    </div>
    {ready && <Tour />}
    {ready && initMs > 0 && <div className="hidden">{initMs}</div>}
  </div>;
}
