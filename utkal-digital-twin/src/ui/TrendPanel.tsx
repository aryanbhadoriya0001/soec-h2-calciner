import { useEffect, useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { VARIABLES, VAR_BY_ID } from '../data/variables';
import { history, useSim } from '../sim/bridge';
import { usePlant } from '../state/store';
import { simTime } from './common';

const WINDOWS: [string, number][] = [['15 min', 900], ['1 h', 3600], ['6 h', 21600]];
const COLORS = ['#22d3ee', '#a3e635', '#f472b6', '#fbbf24', '#a78bfa', '#fb923c'];

/** Historian version sampled at most once per `ms` (charts need not redraw at the 10 Hz snapshot rate). */
function useThrottledHistVersion(ms = 1000): number {
  const [ver, setVer] = useState(() => useSim.getState().histVersion);
  useEffect(() => {
    const t = setInterval(() => setVer(useSim.getState().histVersion), ms);
    return () => clearInterval(t);
  }, [ms]);
  return ver;
}

/** One small trend chart with alarm limit lines. Data comes from the historian (sampled every 10 sim s). */
export function MiniTrend({ id, window, color, height = 110 }: { id: string; window: number; color: string; height?: number }) {
  const ver = useThrottledHistVersion(1000);
  const d = VAR_BY_ID[id];
  const data = useMemo(() => history.series(id, window, 180), [id, window, ver]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;
  const lim = d.limits ?? {};
  return (
    <div className="rounded border border-slate-800 bg-slate-950/60 p-1" data-testid={`trend-${id}`}>
      <div className="flex px-1 text-[10px]"><span className="mono text-cyan-400">{d.tag}</span><span className="ml-1 flex-1 truncate text-slate-300">{d.label}</span><span className="text-slate-500">{d.unit}</span></div>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={data} margin={{ top: 4, right: 6, bottom: 0, left: -18 }}>
          <CartesianGrid stroke="#1e293b" />
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={simTime} tick={{ fontSize: 9, fill: '#64748b' }} minTickGap={30} />
          <YAxis domain={['auto', 'auto']} tick={{ fontSize: 9, fill: '#64748b' }} width={48} tickFormatter={(x: number) => x.toFixed(d.dec > 2 ? 2 : d.dec)} />
          <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', fontSize: 11 }} labelFormatter={(t) => `SIM ${simTime(Number(t))}`}
            formatter={(x) => [Number(x).toFixed(d.dec), d.label]} />
          {(['HH', 'H', 'L', 'LL'] as const).map((k) => lim[k] !== undefined && (
            <ReferenceLine key={k} y={lim[k]} stroke={k.length === 2 ? '#ef4444' : '#f59e0b'} strokeDasharray="4 3" ifOverflow="hidden" />
          ))}
          <Line type="monotone" dataKey="v" stroke={color} dot={false} strokeWidth={1.6} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendPanel() {
  const ids = usePlant((s) => s.trendIds);
  const toggle = usePlant((s) => s.toggleTrend);
  const [win, setWin] = useState(3600);
  const trended = VARIABLES.filter((v) => v.trend);
  return (
    <div className="flex h-full gap-3">
      <div className="thin-scroll w-56 shrink-0 overflow-y-auto pr-1 text-[11px]">
        <div className="mb-1 flex gap-1">
          {WINDOWS.map(([l, w]) => (
            <button key={l} onClick={() => setWin(w)} className={`rounded px-2 py-0.5 ${win === w ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800'}`}>{l}</button>
          ))}
        </div>
        <div className="mb-1 text-slate-500">Pick up to 6 variables (sim time)</div>
        {trended.map((v) => (
          <label key={v.id} className="flex cursor-pointer items-center gap-1 py-0.5 hover:bg-slate-800/60">
            <input type="checkbox" checked={ids.includes(v.id)} onChange={() => toggle(v.id)} data-testid={`pick-${v.id}`} />
            <span className="mono text-slate-500">{v.tag}</span>
            <span className="truncate text-slate-300">{v.label}</span>
          </label>
        ))}
      </div>
      <div className="thin-scroll grid flex-1 grid-cols-2 gap-2 overflow-y-auto xl:grid-cols-3" data-testid="trends">
        {ids.map((id, i) => <MiniTrend key={id} id={id} window={win} color={COLORS[i % COLORS.length]} />)}
        {!ids.length && <div className="text-xs text-slate-500">Select variables on the left.</div>}
      </div>
    </div>
  );
}
