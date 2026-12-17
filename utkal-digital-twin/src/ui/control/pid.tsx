/**
 * A tiny P&ID drawing language rendered to SVG, in a high-performance HMI style (ISA-101 idea:
 * grey background, muted equipment, colour reserved for abnormal states and alarms).
 * Every instrument bubble and equipment symbol is live and clickable (opens a faceplate).
 */
import { CONTROLS, VAR_BY_ID, fmt } from '../../data/variables';
import { STREAM_STYLE } from '../../data/streams';
import type { StreamType } from '../../data/types';
import { useSim } from '../../sim/bridge';
import type { InterlockId } from '../../sim/types';

export type Pt = [number, number];
export type El =
  | { t: 'vessel'; x: number; y: number; w: number; h: number; label: string; level?: string; shape?: 'tank' | 'column' | 'thickener' | 'hx' | 'cyclone' | 'furnace' | 'mill' | 'box' | 'tower' }
  | { t: 'line'; pts: Pt[]; stream: StreamType; flow?: string; label?: string }
  | { t: 'pump'; x: number; y: number; k: string; label?: string }
  | { t: 'motor'; x: number; y: number; k: string; label: string; w?: number }
  | { t: 'inst'; x: number; y: number; v: string }
  | { t: 'valve'; x: number; y: number; ctl: string; vertical?: boolean }
  | { t: 'text'; x: number; y: number; s: string; size?: number; color?: string }
  | { t: 'il'; x: number; y: number; id: InterlockId };

export type Pick = { kind: 'var'; id: string } | { kind: 'equip'; key: string } | { kind: 'ctl'; id: string } | { kind: 'il'; id: InterlockId };

const GREY = '#9ca3af';
const FILL = '#2b323c';

function alarmPriority(alarms: { varId: string; priority: number; state: string; shelved: boolean }[], id: string): number {
  let p = 0;
  for (const a of alarms) if (a.varId === id && !a.shelved && a.state !== 'RTN_UNACK') p = p === 0 ? a.priority : Math.min(p, a.priority);
  return p;
}

function Vessel({ e }: { e: Extract<El, { t: 'vessel' }> }) {
  const lvl = useSim((s) => (e.level ? s.snap?.values[e.level] : undefined));
  const { x, y, w, h } = e;
  const frac = lvl === undefined ? 0 : Math.max(0, Math.min(1, lvl / 100));
  const body = (() => {
    switch (e.shape) {
      case 'thickener': return <path d={`M${x},${y} h${w} v${h * 0.6} l${-w / 2},${h * 0.4} l${-w / 2},${-h * 0.4} z`} />;
      case 'hx': return <rect x={x} y={y} width={w} height={h} rx={h / 2} />;
      case 'cyclone': return <path d={`M${x},${y} h${w} v${h * 0.4} l${-w * 0.35},${h * 0.6} h${-w * 0.3} l${-w * 0.35},${-h * 0.6} z`} />;
      case 'furnace': return <path d={`M${x + w * 0.2},${y} h${w * 0.6} l${w * 0.2},${h * 0.3} v${h * 0.7} h${-w} v${-h * 0.7} z`} />;
      case 'mill': return <rect x={x} y={y} width={w} height={h} rx={h * 0.45} />;
      case 'tower': return <path d={`M${x + w * 0.15},${y} h${w * 0.7} l${w * 0.15},${h} h${-w} z`} />;
      case 'column': return <rect x={x} y={y} width={w} height={h} rx={w / 2} />;
      case 'box': return <rect x={x} y={y} width={w} height={h} />;
      default: return <rect x={x} y={y} width={w} height={h} rx={4} />;
    }
  })();
  return (
    <g>
      <g fill={FILL} stroke={GREY} strokeWidth={1.2}>{body}</g>
      {e.level && (
        <g>
          <rect x={x + w + 3} y={y} width={5} height={h} fill="#111827" stroke="#4b5563" strokeWidth={0.6} />
          <rect x={x + w + 3} y={y + h * (1 - frac)} width={5} height={h * frac} fill="#60a5fa" />
        </g>
      )}
      <text x={x + w / 2} y={y + h / 2} textAnchor="middle" dominantBaseline="middle" fontSize={9} fill="#d1d5db">{e.label}</text>
    </g>
  );
}

function Line({ e }: { e: Extract<El, { t: 'line' }> }) {
  const f = useSim((s) => (e.flow ? s.snap?.values[e.flow] ?? 0 : 1));
  const d = e.pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
  const c = STREAM_STYLE[e.stream].color;
  const flowing = f > 0.5;
  const last = e.pts[e.pts.length - 1];
  const prev = e.pts[e.pts.length - 2];
  const ang = Math.atan2(last[1] - prev[1], last[0] - prev[0]);
  return (
    <g>
      <path d={d} stroke={flowing ? c : '#4b5563'} strokeOpacity={flowing ? 0.85 : 0.6} strokeWidth={2} fill="none" />
      {flowing && <path d={d} stroke="#f8fafc" strokeOpacity={0.5} strokeWidth={1} fill="none" strokeDasharray="3 14" className="pid-flow" />}
      <path d="M0,0 L-7,-3.5 L-7,3.5 z" fill={flowing ? c : '#4b5563'} transform={`translate(${last[0]},${last[1]}) rotate(${(ang * 180) / Math.PI})`} />
      {e.label && <text x={e.pts[0][0] + 3} y={e.pts[0][1] - 4} fontSize={8} fill="#9ca3af">{e.label}</text>}
    </g>
  );
}

function PumpSym({ e, onPick }: { e: Extract<El, { t: 'pump' }>; onPick: (p: Pick) => void }) {
  const it = useSim((s) => s.snap?.equip[e.k]);
  const col = it?.run ? '#10b981' : it?.failed ? '#ef4444' : '#6b7280';
  return (
    <g onClick={() => onPick({ kind: 'equip', key: e.k })} className="cursor-pointer" data-testid={`pid-${e.k}`}>
      <circle cx={e.x} cy={e.y} r={10} fill={FILL} stroke={col} strokeWidth={2} />
      <path d={`M${e.x - 6},${e.y - 6} L${e.x + 9},${e.y} L${e.x - 6},${e.y + 6}`} fill="none" stroke={col} strokeWidth={1.5} />
      <text x={e.x} y={e.y + 20} textAnchor="middle" fontSize={8} fill="#d1d5db">{e.label ?? e.k.slice(-6)}</text>
    </g>
  );
}

function MotorSym({ e, onPick }: { e: Extract<El, { t: 'motor' }>; onPick: (p: Pick) => void }) {
  const it = useSim((s) => s.snap?.equip[e.k]);
  const col = it?.run ? '#10b981' : it?.failed ? '#ef4444' : '#6b7280';
  const w = e.w ?? 64;
  return (
    <g onClick={() => onPick({ kind: 'equip', key: e.k })} className="cursor-pointer" data-testid={`pid-${e.k}`}>
      <rect x={e.x} y={e.y} width={w} height={20} rx={3} fill={FILL} stroke={col} strokeWidth={2} />
      <text x={e.x + w / 2} y={e.y + 13} textAnchor="middle" fontSize={8.5} fill="#e5e7eb">{e.label}</text>
      <circle cx={e.x + w - 5} cy={e.y + 5} r={2.5} fill={col} />
    </g>
  );
}

function Inst({ e, onPick }: { e: Extract<El, { t: 'inst' }>; onPick: (p: Pick) => void }) {
  const val = useSim((s) => s.snap?.values[e.v]);
  const pr = useSim((s) => alarmPriority(s.snap?.alarms ?? [], e.v));
  const d = VAR_BY_ID[e.v];
  if (!d) return null;
  const [fn, num] = d.tag.split('-');
  const ctl = CONTROLS.some((c) => c.pv === e.v);
  const col = pr === 1 ? '#ef4444' : pr ? '#f59e0b' : '#e5e7eb';
  return (
    <g onClick={() => onPick({ kind: 'var', id: e.v })} className="cursor-pointer" data-testid={`pid-${e.v}`}>
      {ctl ? <rect x={e.x - 15} y={e.y - 15} width={30} height={30} fill="#1f2937" stroke="#9ca3af" /> : null}
      <circle cx={e.x} cy={e.y} r={14} fill="#1f2937" stroke={pr ? col : '#9ca3af'} strokeWidth={pr ? 2 : 1} className={pr === 1 ? 'animate-pulse' : ''} />
      <line x1={e.x - 14} y1={e.y} x2={e.x + 14} y2={e.y} stroke="#6b7280" strokeWidth={0.6} />
      <text x={e.x} y={e.y - 3} textAnchor="middle" fontSize={7.5} fill="#e5e7eb">{fn}</text>
      <text x={e.x} y={e.y + 9} textAnchor="middle" fontSize={7.5} fill="#e5e7eb">{num}</text>
      <rect x={e.x + 16} y={e.y - 8} width={58} height={16} fill="#0b0f14" stroke={pr ? col : '#374151'} />
      <text x={e.x + 72} y={e.y + 4} textAnchor="end" fontSize={9} fill={col} className="mono">{fmt(e.v, val)}</text>
      <text x={e.x + 18} y={e.y + 18} fontSize={7} fill="#9ca3af">{d.unit}</text>
    </g>
  );
}

function Valve({ e, onPick }: { e: Extract<El, { t: 'valve' }>; onPick: (p: Pick) => void }) {
  const tr = e.vertical ? `rotate(90 ${e.x} ${e.y})` : undefined;
  return (
    <g onClick={() => onPick({ kind: 'ctl', id: e.ctl })} className="cursor-pointer" data-testid={`pid-valve-${e.ctl}`}>
      <g transform={tr}>
        <path d={`M${e.x - 8},${e.y - 6} L${e.x + 8},${e.y + 6} L${e.x + 8},${e.y - 6} L${e.x - 8},${e.y + 6} z`} fill="#1f2937" stroke="#d1d5db" strokeWidth={1.2} />
        <line x1={e.x} y1={e.y} x2={e.x} y2={e.y - 12} stroke="#d1d5db" />
        <path d={`M${e.x - 6},${e.y - 12} a6,6 0 0 1 12,0 z`} fill="#1f2937" stroke="#d1d5db" />
      </g>
    </g>
  );
}

function IlSym({ e, onPick }: { e: Extract<El, { t: 'il' }>; onPick: (p: Pick) => void }) {
  const il = useSim((s) => s.snap?.interlocks[e.id]);
  const col = il?.tripped ? '#ef4444' : il?.cause ? '#f59e0b' : '#6b7280';
  return (
    <g onClick={() => onPick({ kind: 'il', id: e.id })} className="cursor-pointer" data-testid={`pid-${e.id}`}>
      <path d={`M${e.x},${e.y - 12} L${e.x + 12},${e.y} L${e.x},${e.y + 12} L${e.x - 12},${e.y} z`} fill="#1f2937" stroke={col} strokeWidth={2} className={il?.tripped ? 'animate-pulse' : ''} />
      <text x={e.x} y={e.y + 3} textAnchor="middle" fontSize={6.5} fill="#e5e7eb">{e.id}</text>
    </g>
  );
}

export function PidScreen({ els, onPick }: { els: El[]; onPick: (p: Pick) => void }) {
  return (
    <svg viewBox="0 0 1000 560" className="h-full w-full" style={{ background: '#3a414b' }}>
      {els.filter((e) => e.t === 'line').map((e, i) => <Line key={`l${i}`} e={e as Extract<El, { t: 'line' }>} />)}
      {els.map((e, i) => {
        switch (e.t) {
          case 'vessel': return <Vessel key={i} e={e} />;
          case 'pump': return <PumpSym key={i} e={e} onPick={onPick} />;
          case 'motor': return <MotorSym key={i} e={e} onPick={onPick} />;
          case 'inst': return <Inst key={i} e={e} onPick={onPick} />;
          case 'valve': return <Valve key={i} e={e} onPick={onPick} />;
          case 'il': return <IlSym key={i} e={e} onPick={onPick} />;
          case 'text': return <text key={i} x={e.x} y={e.y} fontSize={e.size ?? 10} fill={e.color ?? '#d1d5db'}>{e.s}</text>;
          default: return null;
        }
      })}
    </svg>
  );
}
