import { useState } from 'react';
import { CONTROLS, VAR_BY_ID, fmt } from '../../data/variables';
import { INTERLOCKS } from '../../data/interlocks';
import { ITEM_GROUPS } from '../../data/equipLinks';
import { send, useSim, EMPTY_ALARMS } from '../../sim/bridge';
import { usePlant } from '../../state/store';
import { AlarmList } from '../AlarmList';
import { MiniTrend, TrendPanel } from '../TrendPanel';
import { Btn, EquipSwitch, ILLUSTRATIVE, simTime } from '../common';
import { PidScreen, type Pick } from './pid';
import { SCREENS } from './screens';

const NAV: [string, string][] = [
  ['overview', 'Overview'], ['digestion', '200/300 Digestion'], ['clarification', '400 Clarification'], ['precipitation', '500 Precipitation'],
  ['evaporation', '600 Evaporation'], ['calcination', '700 Calcination'], ['utilities', '810/820 Utilities'],
  ['alarms', 'Alarm summary'], ['trends', 'Trends'], ['interlocks', 'Interlocks'], ['equipment', 'Equipment status'],
];

const OVERVIEW: { title: string; screen: string; vars: string[] }[] = [
  { title: 'Bauxite / grinding', screen: 'digestion', vars: ['stockpileDays', 'millFeed', 'pdsLevel', 'pdsTemp'] },
  { title: 'Digestion', screen: 'digestion', vars: ['digFeed', 'digTemp', 'digPress', 'liveSteam', 'extraction'] },
  { title: 'Clarification', screen: 'clarification', vars: ['mudRate', 'bedLevel', 'rakeTorque', 'ofSolids', 'filtrate'] },
  { title: 'Precipitation', screen: 'precipitation', vars: ['fillTemp', 'acSpent', 'yield', 'agitators', 'fines'] },
  { title: 'Evaporation', screen: 'evaporation', vars: ['evapSteam', 'economy', 'liquorLevel', 'caustic', 'naoh'] },
  { title: 'Calcination', screen: 'calcination', vars: ['calcFeed', 'calcTemp', 'loi', 'alpha', 'fe2o3'] },
  { title: 'Utilities', screen: 'utilities', vars: ['steamSupply', 'headerP', 'powerNet', 'cwFlow', 'cwReturn'] },
  { title: 'Plant KPIs', screen: 'trends', vars: ['production', 'energyTotal', 'causticUse', 'waterPerT'] },
];

function Cell({ id }: { id: string }) {
  const v = useSim((s) => s.snap?.values[id]);
  const pr = useSim((s) => {
    let p = 0;
    for (const a of s.snap?.alarms ?? []) if (a.varId === id && !a.shelved && a.state !== 'RTN_UNACK') p = p ? Math.min(p, a.priority) : a.priority;
    return p;
  });
  const d = VAR_BY_ID[id];
  return (
    <div className={`flex items-baseline gap-1 px-1 text-[11px] ${pr === 1 ? 'bg-rose-900/70' : pr ? 'bg-amber-900/60' : ''}`}>
      <span className="mono w-16 text-slate-400">{d.tag}</span>
      <span className="flex-1 truncate text-slate-300">{d.label}</span>
      <span className="mono text-white">{fmt(id, v)}</span>
      <span className="w-12 text-[9px] text-slate-500">{d.unit}</span>
    </div>
  );
}

function Overview({ go }: { go: (s: string) => void }) {
  return (
    <div className="grid h-full grid-cols-4 gap-2 overflow-y-auto p-2" data-testid="screen-overview">
      {OVERVIEW.map((g) => (
        <button key={g.title} onClick={() => go(g.screen)} className="rounded border border-slate-600 bg-[#2b323c] p-2 text-left hover:border-cyan-500">
          <div className="mb-1 text-xs font-semibold text-slate-100">{g.title}</div>
          {g.vars.map((v) => <Cell key={v} id={v} />)}
        </button>
      ))}
    </div>
  );
}

function Interlocks() {
  const ils = useSim((s) => s.snap?.interlocks);
  return (
    <div className="h-full overflow-y-auto p-3" data-testid="screen-interlocks">
      <p className="mb-2 text-[11px] text-slate-300">Interlock demonstration. "Test" forces the initiating signal in the SIMULATOR for 2 sim minutes so you can see the trip and its consequences. A tripped interlock stays latched until the cause is gone and the operator resets it. Illustrative logic only; real trip systems (SIS, BMS) are designed, tested and bypass-controlled under site procedures.</p>
      <table className="w-full text-left text-[11px]">
        <thead className="text-slate-400"><tr><th>ID</th><th>Initiator</th><th>Action</th><th>Why</th><th>State</th><th /></tr></thead>
        <tbody>
          {INTERLOCKS.map((d) => {
            const st = ils?.[d.id];
            return (
              <tr key={d.id} className="border-b border-slate-700 align-top">
                <td className="mono py-1 text-cyan-300">{d.id}</td>
                <td className="pr-2">{d.initiator}</td>
                <td className="pr-2">{d.action}</td>
                <td className="pr-2 text-slate-400">{d.why}<div className="text-[10px] text-slate-500">Reset: {d.reset}</div></td>
                <td className="whitespace-nowrap pr-2" data-testid={`il-state-${d.id}`}>
                  {st?.tripped ? <span className="animate-pulse rounded bg-rose-700 px-1 text-white">TRIPPED {simTime(st.at)}</span> : <span className="rounded bg-slate-700 px-1">healthy</span>}
                  {st?.cause && <div className="text-amber-300">cause present</div>}
                  {st?.tripped && <div className="max-w-40 truncate text-[10px] text-slate-400" title={st.detail}>{st.detail}</div>}
                </td>
                <td className="whitespace-nowrap">
                  <button data-testid={`il-test-${d.id}`} onClick={() => void send({ type: 'testInterlock', id: d.id })} className="mr-1 rounded bg-amber-700 px-2 py-0.5 text-white hover:bg-amber-600">Test</button>
                  <button data-testid={`il-reset-${d.id}`} onClick={() => void send({ type: 'resetInterlock', id: d.id })} className="rounded bg-slate-700 px-2 py-0.5 hover:bg-slate-600">Reset</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Faceplate({ pick, close }: { pick: Pick; close: () => void }) {
  const snap = useSim((s) => s.snap);
  const [sp, setSp] = useState('');
  if (!snap) return null;
  let body: React.ReactNode = null;
  let title = '';
  if (pick.kind === 'var' || pick.kind === 'ctl') {
    const ctl = pick.kind === 'ctl' ? CONTROLS.find((c) => c.id === pick.id) : CONTROLS.find((c) => c.pv === pick.id);
    const varId = pick.kind === 'var' ? pick.id : ctl!.pv;
    const d = VAR_BY_ID[varId];
    const val = snap.values[varId];
    const lim = d.limits ?? {};
    const span = d.range[1] - d.range[0];
    const pos = (x: number) => `${Math.max(0, Math.min(100, ((x - d.range[0]) / span) * 100))}%`;
    title = ctl ? `${ctl.tag} ${ctl.label}` : `${d.tag} ${d.label}`;
    body = (
      <div>
        <div className="mb-2 flex items-end gap-3">
          <div className="mono text-3xl text-white">{fmt(varId, val)}</div><div className="pb-1 text-slate-400">{d.unit}</div>
          {ctl && <div className="pb-1 text-xs text-slate-300">SP <span className="mono text-cyan-300">{snap.inputs[ctl.id]}</span> {ctl.unit}</div>}
        </div>
        <div className="relative mb-3 h-4 rounded bg-slate-800">
          {(['LL', 'L', 'H', 'HH'] as const).map((k) => lim[k] !== undefined && <div key={k} className={`absolute top-0 h-4 w-0.5 ${k.length === 2 ? 'bg-rose-500' : 'bg-amber-400'}`} style={{ left: pos(lim[k]!) }} title={`${k} ${lim[k]}`} />)}
          <div className="absolute top-0.5 h-3 w-1.5 rounded bg-cyan-300" style={{ left: pos(val) }} />
        </div>
        <div className="mb-2 text-[11px] text-slate-400">Range {d.range[0]}-{d.range[1]} {d.unit} | alarms {(['LL', 'L', 'H', 'HH'] as const).filter((k) => lim[k] !== undefined).map((k) => `${k} ${lim[k]}`).join(', ') || 'none'} [A]</div>
        {ctl && (
          <div className="mb-2 flex items-center gap-2 text-xs">
            <span>New SP</span>
            <input data-testid="fp-sp" value={sp} onChange={(e) => setSp(e.target.value)} placeholder={String(snap.inputs[ctl.id])} className="mono w-20 rounded bg-slate-900 px-1 py-0.5" />
            <span className="text-slate-500">{ctl.min}-{ctl.max}</span>
            <Btn small testid="fp-apply" onClick={() => { const x = Number(sp); if (Number.isFinite(x) && sp !== '') { void send({ type: 'setInput', id: ctl.id, value: Math.min(ctl.max, Math.max(ctl.min, x)) }); setSp(''); } }}>Apply</Btn>
            {(ctl.id === 'evapSteam' || ctl.id === 'levelSP') && (['MAN', 'AUTO'] as const).map((m) => <Btn small key={m} on={snap.modes.evap === m} onClick={() => void send({ type: 'setMode', loop: 'evap', mode: m })}>{m}</Btn>)}
            {ctl.id === 'causticSP' && (['MAN', 'AUTO'] as const).map((m) => <Btn small key={m} on={snap.modes.makeup === m} onClick={() => void send({ type: 'setMode', loop: 'makeup', mode: m })}>{m}</Btn>)}
          </div>
        )}
        <MiniTrend id={varId} window={3600} color="#22d3ee" height={120} />
        <p className="mt-2 text-[11px] text-slate-300">{d.desc}</p>
        {ctl && <p className="mt-1 text-[11px] text-slate-400">{ctl.explain}</p>}
      </div>
    );
  } else if (pick.kind === 'equip') {
    const it = snap.equip[pick.key];
    title = pick.key;
    body = (
      <div className="text-xs">
        <div className="mb-2">State: <b className={it?.run ? 'text-emerald-300' : it?.failed ? 'text-rose-400' : 'text-slate-300'}>{it?.run ? 'RUNNING' : it?.failed ? 'FAULT' : 'STOPPED'}</b> {it?.note && <span className="text-slate-400">({it.note})</span>}</div>
        <div className="flex gap-2">
          <Btn tone="go" testid="fp-start" onClick={() => void send({ type: 'setEquip', key: pick.key, on: true })}>Start</Btn>
          <Btn tone="danger" testid="fp-stop" onClick={() => void send({ type: 'setEquip', key: pick.key, on: false })}>Stop</Btn>
        </div>
        <p className="mt-2 text-[11px] text-slate-400">Simulated start/stop. A start is refused while a fault is present or (agitators) when the tank has sanded.</p>
      </div>
    );
  } else {
    const d = INTERLOCKS.find((x) => x.id === pick.id)!;
    const st = snap.interlocks[pick.id];
    title = `${d.id} interlock`;
    body = (
      <div className="text-xs">
        <p><b>Initiator:</b> {d.initiator}</p>
        <p><b>Action:</b> {d.action}</p>
        <p className="text-slate-400">{d.why}</p>
        <p className="my-2">State: {st.tripped ? <b className="text-rose-400">TRIPPED ({st.detail})</b> : <b className="text-emerald-300">healthy</b>}{st.cause ? ' | cause present' : ''}</p>
        <div className="flex gap-2">
          <Btn small onClick={() => void send({ type: 'testInterlock', id: pick.id })}>Test (simulated initiator)</Btn>
          <Btn small onClick={() => void send({ type: 'resetInterlock', id: pick.id })}>Reset</Btn>
        </div>
      </div>
    );
  }
  return (
    <div className="absolute right-3 top-3 z-20 w-96 rounded border border-slate-500 bg-[#1f252d] p-3 shadow-2xl" data-testid="faceplate">
      <div className="mb-2 flex items-center"><span className="flex-1 text-sm font-semibold text-white">{title}</span><button data-testid="fp-close" onClick={close} className="rounded bg-slate-700 px-2 text-xs">✕</button></div>
      {body}
    </div>
  );
}

function AlarmBanner() {
  const all = useSim((s) => s.snap?.alarms ?? EMPTY_ALARMS);
  const alarms = all.filter((a) => !a.shelved).slice(0, 3);
  return (
    <div className="border-t border-slate-600 bg-[#20262e] px-2 py-1 text-[11px]">
      {alarms.length === 0 ? <span className="text-slate-500">No active alarms</span> : alarms.map((a) => (
        <div key={a.id} className="flex gap-2">
          <span className={`inline-block h-3 w-3 rounded-sm ${a.priority === 1 ? 'bg-rose-600' : 'bg-amber-500'} ${a.state !== 'ACKED' ? 'animate-pulse' : ''}`} />
          <span className="mono text-slate-400">{simTime(a.raisedAt)}</span>
          <span className="text-slate-100">{a.message}</span>
          {a.state !== 'ACKED' && <button className="rounded bg-slate-700 px-1" onClick={() => void send({ type: 'ack', id: a.id })}>Ack</button>}
        </div>
      ))}
    </div>
  );
}

/** Full-screen operator console (Control room mode). */
export function ControlRoom() {
  const mode = usePlant((s) => s.mode);
  const bottomOpen = usePlant((s) => s.bottomOpen);
  const [screen, setScreen] = useState('overview');
  const [pick, setPick] = useState<Pick | null>(null);
  if (mode !== 'control') return null;
  const pid = SCREENS[screen];
  return (
    <div className={`pointer-events-auto absolute left-0 right-0 top-20 ${bottomOpen ? 'bottom-72' : 'bottom-9'} flex bg-[#2a3038]`} data-testid="control-room">
      <nav className="w-44 shrink-0 border-r border-slate-600 bg-[#20262e] p-1">
        <div className="mb-1 px-2 text-[10px] uppercase tracking-widest text-slate-400">DCS screens</div>
        {NAV.map(([id, label]) => (
          <button key={id} data-testid={`dcs-${id}`} onClick={() => { setScreen(id); setPick(null); }}
            className={`mb-0.5 block w-full rounded px-2 py-1 text-left text-xs ${screen === id ? 'bg-slate-500 text-white' : 'text-slate-300 hover:bg-slate-700'}`}>{label}</button>
        ))}
        <p className="mt-3 px-2 text-[10px] text-slate-500">{ILLUSTRATIVE}</p>
      </nav>
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div className="flex items-center border-b border-slate-600 px-3 py-1 text-xs text-slate-200">
          <span className="font-semibold">{pid?.title ?? NAV.find((n) => n[0] === screen)?.[1]}</span>
          <span className="ml-auto text-[10px] text-slate-400">Grey = normal, colour = abnormal (high-performance HMI style)</span>
        </div>
        <div className="relative min-h-0 flex-1">
          {screen === 'overview' && <Overview go={setScreen} />}
          {pid && <PidScreen els={pid.els} onPick={setPick} />}
          {screen === 'alarms' && <div className="h-full p-2"><AlarmList /></div>}
          {screen === 'trends' && <div className="h-full p-2"><TrendPanel /></div>}
          {screen === 'interlocks' && <Interlocks />}
          {screen === 'equipment' && (
            <div className="grid h-full grid-cols-3 gap-3 overflow-y-auto p-3" data-testid="screen-equipment">
              {ITEM_GROUPS.map((g) => <div key={g.title}><div className="mb-1 text-xs font-semibold text-slate-100">{g.title}</div>{g.keys.map((k) => <EquipSwitch key={k} k={k} />)}</div>)}
            </div>
          )}
          {pick && <Faceplate pick={pick} close={() => setPick(null)} />}
        </div>
        <AlarmBanner />
      </div>
    </div>
  );
}
