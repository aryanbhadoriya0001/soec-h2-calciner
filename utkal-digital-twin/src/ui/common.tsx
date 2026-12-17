import type { ReactNode } from 'react';
import { useSim, send } from '../sim/bridge';
import { VAR_BY_ID, fmt } from '../data/variables';

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="mb-3">
      <h4 className="mb-1 flex items-center text-[10px] font-semibold uppercase tracking-widest text-cyan-400">
        <span className="flex-1">{title}</span>{right}
      </h4>
      <div className="text-xs leading-relaxed text-slate-300">{children}</div>
    </section>
  );
}

export function List({ items }: { items: string[] }) {
  if (!items.length) return <span className="text-slate-500">None</span>;
  return <ul className="list-disc pl-4">{items.map((i) => <li key={i}>{i}</li>)}</ul>;
}

export function Btn({ on, onClick, children, testid, title, small, tone }:
  { on?: boolean; onClick: () => void; children: ReactNode; testid?: string; title?: string; small?: boolean; tone?: 'danger' | 'go' }) {
  const base = small ? 'px-2 py-1 text-[11px]' : 'px-3 py-1.5 text-xs';
  const color = on ? 'bg-cyan-500 text-slate-950'
    : tone === 'danger' ? 'bg-rose-700 text-white hover:bg-rose-600'
      : tone === 'go' ? 'bg-emerald-700 text-white hover:bg-emerald-600'
        : 'bg-slate-800 text-slate-200 hover:bg-slate-700';
  return (
    <button data-testid={testid} title={title} aria-pressed={on} onClick={onClick} className={`rounded font-medium transition ${base} ${color}`}>
      {children}
    </button>
  );
}

/** Alarm state of a variable: 0 none, 1 P1, 2 P2/P3. */
export function useVarAlarm(id: string): number {
  return useSim((s) => {
    let p = 0;
    for (const a of s.snap?.alarms ?? []) if (a.varId === id && a.state !== 'RTN_UNACK') p = p === 0 ? a.priority : Math.min(p, a.priority);
    return p;
  });
}

export function useValue(id: string): number | undefined {
  return useSim((s) => s.snap?.values[id]);
}

/** A live reading: label, value, unit; red/amber when in alarm. */
export function Reading({ id, label, compact, onClick }: { id: string; label?: string; compact?: boolean; onClick?: () => void }) {
  const v = useValue(id);
  const al = useVarAlarm(id);
  const d = VAR_BY_ID[id];
  const color = al === 1 ? 'text-rose-400' : al >= 2 ? 'text-amber-300' : 'text-emerald-300';
  return (
    <div
      onClick={onClick}
      className={`flex items-baseline gap-2 ${compact ? 'py-0' : 'py-0.5'} ${onClick ? 'cursor-pointer hover:bg-slate-800/60' : ''}`}
      title={d?.desc}
    >
      <span className="flex-1 truncate text-slate-300">{label ?? d?.label ?? id}</span>
      <span className={`mono ${color}`}>{fmt(id, v)}</span>
      <span className="w-14 text-[10px] text-slate-500">{d?.unit}</span>
    </div>
  );
}

/** Horizontal bar with a value label. */
export function Bar({ label, value, max, color, unit, dec = 0 }: { label: string; value: number; max: number; color: string; unit: string; dec?: number }) {
  const w = Math.max(0, Math.min(100, (100 * value) / Math.max(max, 1e-9)));
  return (
    <div className="mb-1">
      <div className="flex text-[11px]"><span className="flex-1 text-slate-300">{label}</span><span className="mono text-slate-200">{Number.isFinite(value) ? value.toFixed(dec) : '--'} {unit}</span></div>
      <div className="h-2 rounded bg-slate-800"><div className="h-2 rounded" style={{ width: `${w}%`, background: color }} /></div>
    </div>
  );
}

export function EquipSwitch({ k, label }: { k: string; label?: string }) {
  const it = useSim((s) => s.snap?.equip[k]);
  if (!it) return null;
  const state = it.run ? 'RUN' : it.failed ? 'FAULT' : 'STOP';
  const col = it.run ? 'bg-emerald-600' : it.failed ? 'bg-rose-600' : 'bg-slate-600';
  return (
    <div className="flex items-center gap-2 py-0.5 text-[11px]" title={it.note}>
      <span className={`mono w-12 rounded px-1 text-center text-[10px] text-white ${col}`}>{state}</span>
      <span className="flex-1 truncate text-slate-300"><span className="mono text-slate-400">{k}</span> {label}</span>
      <button data-testid={`sw-${k}`} onClick={() => void send({ type: 'setEquip', key: k, on: !it.cmd })}
        className={`rounded px-2 py-0.5 text-[10px] ${it.cmd ? 'bg-slate-700 hover:bg-rose-700' : 'bg-slate-700 hover:bg-emerald-700'}`}>
        {it.cmd ? 'Stop' : 'Start'}
      </button>
    </div>
  );
}

export function simTime(t: number): string {
  const d = Math.floor(t / 86400);
  const h = Math.floor((t % 86400) / 3600);
  const m = Math.floor((t % 3600) / 60);
  return `${d > 0 ? `${d}d ` : ''}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export const ILLUSTRATIVE = 'Simulated values from an illustrative model [A]. Not Utkal data, setpoints or procedures.';
