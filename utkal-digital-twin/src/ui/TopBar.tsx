import { MODE_INFO, usePlant, type Mode } from '../state/store';
import { send, useSim, EMPTY_ALARMS } from '../sim/bridge';
import { Btn, simTime } from './common';

const MODES = Object.keys(MODE_INFO) as Mode[];
const SPEEDS = [1, 10, 60, 600];

function SimClock() {
  const t = useSim((s) => s.snap?.t ?? 0);
  const speed = useSim((s) => s.snap?.speed ?? 60);
  const paused = useSim((s) => s.snap?.paused ?? false);
  const runner = useSim((s) => s.runner);
  return (
    <div className="flex items-center gap-1" data-testid="sim-clock">
      <span className="mono rounded bg-slate-900 px-2 py-1 text-xs text-emerald-300" title={`Simulated time since start (runs in ${runner === 'worker' ? 'a Web Worker' : runner === 'main' ? 'the main thread' : '...'})`}>
        SIM {simTime(t)}
      </span>
      <Btn small testid="btn-pause" on={paused} title="Pause / resume the simulation" onClick={() => void send({ type: 'pause', on: !paused })}>{paused ? 'Resume' : 'Pause'}</Btn>
      {SPEEDS.map((s) => (
        <Btn small key={s} testid={`speed-${s}`} on={speed === s} title={`Simulation speed x${s} (${s === 1 ? 'real time' : `${s} sim seconds per second`})`} onClick={() => void send({ type: 'setSpeed', speed: s })}>x{s}</Btn>
      ))}
    </div>
  );
}

function AlarmSummary() {
  const alarms = useSim((s) => s.snap?.alarms ?? EMPTY_ALARMS);
  const setBottom = usePlant((s) => s.setBottom);
  const live = alarms.filter((a) => !a.shelved);
  const unack = live.filter((a) => a.state !== 'ACKED');
  const p1 = live.filter((a) => a.priority === 1 && a.state !== 'RTN_UNACK').length;
  const top = unack[0] ?? live[0];
  return (
    <button
      data-testid="alarm-summary"
      onClick={() => setBottom(true, 'alarms')}
      className={`flex min-w-0 max-w-[30rem] items-center gap-2 rounded px-2 py-1 text-xs ${unack.length ? (p1 ? 'animate-pulse bg-rose-900/80' : 'bg-amber-900/70') : 'bg-slate-900'}`}
      title="Open the alarm list"
    >
      <span className="mono rounded bg-rose-600 px-1.5 text-white">{p1}</span>
      <span className="mono rounded bg-amber-500 px-1.5 text-slate-950">{live.length - p1}</span>
      <span className="truncate text-slate-200">{top ? top.message : 'No active alarms'}</span>
    </button>
  );
}

export function TopBar() {
  const s = usePlant();
  const exitWalk = () => { s.setWalk(false); s.flyTo({ kind: 'overview' }); };
  return (
    <header className="panel pointer-events-auto absolute left-0 right-0 top-0 border-x-0 border-t-0">
      <div className="flex h-11 items-center gap-3 px-3">
        <div className="min-w-0 shrink">
          <div className="text-sm font-semibold tracking-wide text-slate-100">BAYER REFINERY DIGITAL TWIN</div>
          <div className="truncate text-[10px] text-slate-400">
            Inspired by public information on Utkal Alumina, Rayagada. Illustrative model: not plant drawings, data or procedures.
          </div>
        </div>
        <SimClock />
        <AlarmSummary />
        <div className="ml-auto flex items-center gap-1.5">
          <Btn small testid="btn-overview" title="Isometric view of the whole refinery" onClick={() => { if (s.walk) exitWalk(); s.setArea(null, false); s.flyTo({ kind: 'overview' }); }}>Overview</Btn>
          <Btn small testid="btn-top" title="Plan view from above" onClick={() => { if (s.walk) s.setWalk(false); s.flyTo({ kind: 'top' }); }}>Top</Btn>
          <Btn small testid="btn-walk" on={s.walk} title="First-person walk-through (WASD, mouse look)" onClick={() => (s.walk ? exitWalk() : s.setWalk(true))}>Walk</Btn>
          <span className="mx-1 h-5 w-px bg-slate-700" />
          <Btn small testid="btn-flow" on={s.showFlows} title="Trace every stream from bauxite to alumina" onClick={s.toggleFlows}>Flows</Btn>
          <Btn small testid="btn-labels" on={s.showLabels} title="Show area labels" onClick={s.toggleLabels}>Labels</Btn>
          <Btn small testid="btn-anim" on={s.animate} title="Pause or run all 3D animation (the simulation keeps running)" onClick={s.toggleAnimate}>{s.animate ? 'Anim on' : 'Anim paused'}</Btn>
        </div>
      </div>
      <nav className="flex h-9 items-center gap-1 overflow-x-auto border-t border-slate-800 px-3" aria-label="Modes">
        {MODES.map((m) => (
          <button
            key={m}
            data-testid={`mode-${m}`}
            title={MODE_INFO[m].hint}
            onClick={() => s.setMode(m)}
            className={`whitespace-nowrap rounded-t px-3 py-1.5 text-xs font-medium ${s.mode === m ? 'bg-cyan-500/20 text-cyan-300 shadow-[inset_0_-2px_0_#22d3ee]' : 'text-slate-300 hover:bg-slate-800'}`}
          >
            {MODE_INFO[m].label}
          </button>
        ))}
        <span className="ml-auto whitespace-nowrap pl-2 text-[11px] text-slate-500">{MODE_INFO[s.mode].hint}</span>
      </nav>
    </header>
  );
}
