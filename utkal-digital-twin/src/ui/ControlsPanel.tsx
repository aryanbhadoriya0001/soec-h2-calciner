import { useEffect, useState } from 'react';
import { CONTROLS, VAR_BY_ID, fmt, type ControlDef } from '../data/variables';
import { ITEM_GROUPS } from '../data/equipLinks';
import { send, useSim } from '../sim/bridge';
import { DEFAULT_INPUTS } from '../sim/types';
import { Btn, EquipSwitch, useValue, useVarAlarm } from './common';

function limitsText(pv: string): string {
  const l = VAR_BY_ID[pv]?.limits;
  if (!l) return 'no alarms on this PV';
  return (['LL', 'L', 'H', 'HH'] as const).filter((k) => l[k] !== undefined).map((k) => `${k} ${l[k]}`).join('  ');
}

function ControlCard({ c }: { c: ControlDef }) {
  const sp = useSim((s) => s.snap?.inputs[c.id]);
  const evapMode = useSim((s) => s.snap?.modes.evap);
  const pv = useValue(c.pv);
  const al = useVarAlarm(c.pv);
  const [local, setLocal] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { setLocal(null); }, [sp]);
  const v = local ?? sp ?? DEFAULT_INPUTS[c.id];
  const commit = (x: number) => {
    const val = Math.min(c.max, Math.max(c.min, x));
    if (Number.isFinite(val)) void send({ type: 'setInput', id: c.id, value: val });
  };
  const inactive = (c.id === 'evapSteam' && evapMode === 'AUTO') || (c.id === 'levelSP' && evapMode !== 'AUTO');
  return (
    <div className={`rounded border p-2 ${al === 1 ? 'border-rose-600' : al ? 'border-amber-500' : 'border-slate-700'} ${inactive ? 'opacity-50' : ''}`} data-testid={`ctl-${c.id}`}>
      <div className="flex items-baseline gap-1 text-[11px]">
        <span className="mono text-cyan-400">{c.tag}</span>
        <span className="flex-1 truncate font-medium text-slate-100">{c.label}</span>
        <button onClick={() => setOpen(!open)} className="text-[10px] text-slate-400 hover:text-cyan-300" title="Explanation and downstream effects">{open ? 'less' : 'why?'}</button>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <input
          type="range" min={c.min} max={c.max} step={c.step} value={v} disabled={inactive}
          aria-label={`${c.label} setpoint`}
          onChange={(e) => setLocal(Number(e.target.value))}
          onPointerUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
          onKeyUp={(e) => commit(Number((e.target as HTMLInputElement).value))}
          className="h-1 flex-1 accent-cyan-400"
        />
        <input
          type="number" min={c.min} max={c.max} step={c.step} value={Number(v.toFixed(2))} disabled={inactive}
          data-testid={`sp-${c.id}`} aria-label={`${c.label} setpoint value`}
          onChange={(e) => setLocal(Number(e.target.value))}
          onBlur={(e) => commit(Number(e.target.value))}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(Number((e.target as HTMLInputElement).value)); }}
          className="mono w-16 rounded bg-slate-900 px-1 text-right text-xs text-white"
        />
        <span className="w-10 text-[10px] text-slate-400">{c.unit}</span>
      </div>
      <div className="mt-0.5 flex text-[10px] text-slate-500">
        <span className="flex-1">range {c.min}-{c.max} [A]</span>
        <span>PV <span className={`mono ${al === 1 ? 'text-rose-400' : al ? 'text-amber-300' : 'text-emerald-300'}`}>{fmt(c.pv, pv)}</span> {VAR_BY_ID[c.pv]?.unit}</span>
      </div>
      <div className="text-[10px] text-slate-500">alarms: {limitsText(c.pv)}</div>
      {open && (
        <div className="mt-1 border-t border-slate-800 pt-1 text-[11px] text-slate-300">
          <p className="mb-1">{c.explain}</p>
          <div className="text-[10px] uppercase tracking-wider text-cyan-500">Downstream effects</div>
          <ul className="list-disc pl-4">{c.downstream.map((d) => <li key={d}>{d}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

function LoopModes() {
  const modes = useSim((s) => s.snap?.modes);
  const makeupOut = useSim((s) => s.snap?.makeupOut ?? 0);
  if (!modes) return null;
  return (
    <div className="mb-2 rounded border border-slate-700 p-2 text-[11px]">
      <div className="mb-1 font-medium text-slate-100">Loop modes</div>
      <div className="mb-1 flex items-center gap-2">
        <span className="flex-1">Evaporation (FIC-601 / LIC-610)</span>
        {(['MAN', 'AUTO'] as const).map((m) => <Btn small key={m} testid={`evap-${m}`} on={modes.evap === m} onClick={() => void send({ type: 'setMode', loop: 'evap', mode: m })}>{m}</Btn>)}
      </div>
      <div className="flex items-center gap-2">
        <span className="flex-1">Caustic make-up (AIC-611)</span>
        {(['MAN', 'AUTO'] as const).map((m) => <Btn small key={m} on={modes.makeup === m} onClick={() => void send({ type: 'setMode', loop: 'makeup', mode: m })}>{m}</Btn>)}
      </div>
      {modes.makeup === 'MAN' && (
        <div className="mt-1 flex items-center gap-2">
          <span className="flex-1 text-slate-400">MAN output (t/h Na2CO3-eq)</span>
          <input type="number" min={0} max={40} step={0.5} defaultValue={makeupOut.toFixed(1)}
            onKeyDown={(e) => { if (e.key === 'Enter') void send({ type: 'setMakeupOut', value: Number((e.target as HTMLInputElement).value) }); }}
            className="mono w-16 rounded bg-slate-900 px-1 text-right" />
        </div>
      )}
    </div>
  );
}

export function ControlsPanel() {
  return (
    <div className="flex h-full gap-3">
      <div className="thin-scroll grid flex-1 grid-cols-2 gap-2 overflow-y-auto pr-1 xl:grid-cols-3 2xl:grid-cols-5" data-testid="controls">
        {CONTROLS.map((c) => <ControlCard key={c.id} c={c} />)}
      </div>
      <div className="thin-scroll w-80 shrink-0 overflow-y-auto pr-1">
        <LoopModes />
        <div className="mb-2 flex flex-wrap gap-1">
          <Btn small testid="btn-descale" onClick={() => void send({ type: 'descale' })} title="Simulated maintenance: descale heaters over 6 h">Descale heaters</Btn>
          <Btn small testid="btn-reset-plant" tone="danger" onClick={() => void send({ type: 'reset' })} title="Return to the default operating point">Reset plant</Btn>
        </div>
        <div className="text-[11px] font-medium text-slate-100">Equipment status (start / stop)</div>
        {ITEM_GROUPS.map((g) => (
          <details key={g.title} className="mb-1" open={g.title.startsWith('Digestion')}>
            <summary className="cursor-pointer text-[11px] text-cyan-300">{g.title}</summary>
            {g.keys.map((k) => <EquipSwitch key={k} k={k} />)}
          </details>
        ))}
      </div>
    </div>
  );
}
