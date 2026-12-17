import { equipmentByTag } from '../data/equipment';
import { STREAM_STYLE } from '../data/streams';
import { usePlant, type BottomTab } from '../state/store';
import { useSim } from '../sim/bridge';
import { ControlsPanel } from './ControlsPanel';
import { TrendPanel } from './TrendPanel';
import { AlarmList, EventLog } from './AlarmList';

const TABS: [BottomTab, string][] = [['controls', 'Simulation controls'], ['trends', 'Trends'], ['alarms', 'Alarms'], ['events', 'Event journal']];

export function BottomPanel() {
  const open = usePlant((s) => s.bottomOpen);
  const tab = usePlant((s) => s.bottomTab);
  const setBottom = usePlant((s) => s.setBottom);
  const hovered = usePlant((s) => s.hoveredTag);
  const flows = usePlant((s) => s.showFlows);
  const filter = usePlant((s) => s.streamFilter);
  const nAlarms = useSim((s) => s.snap?.alarms.filter((a) => !a.shelved).length ?? 0);
  const h = hovered ? equipmentByTag(hovered) : undefined;
  return (
    <footer className={`panel pointer-events-auto absolute bottom-0 left-0 right-0 flex flex-col border-x-0 border-b-0 ${open ? 'h-72' : 'h-9'}`}>
      <div className="flex h-9 shrink-0 items-center gap-1 px-2 text-[11px]">
        {TABS.map(([id, label]) => (
          <button key={id} data-testid={`tab-${id}`} onClick={() => setBottom(true, id)}
            className={`rounded px-2.5 py-1 ${open && tab === id ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-300 hover:bg-slate-800'}`}>
            {label}{id === 'alarms' && nAlarms > 0 && <span className="mono ml-1 rounded bg-rose-600 px-1 text-white">{nAlarms}</span>}
          </button>
        ))}
        <button data-testid="btn-bottom-toggle" onClick={() => setBottom(!open)} className="rounded px-2 py-1 text-slate-400 hover:bg-slate-800" title={open ? 'Collapse' : 'Expand'}>{open ? '▾' : '▴'}</button>
        <div className="ml-3 w-72 truncate text-slate-300" data-testid="hover-readout">
          {h ? <><span className="mono text-amber-300">{h.tag}</span> {h.name}</> : <span className="text-slate-500">Hover equipment to identify | left-drag rotate, right-drag pan, scroll zoom</span>}
        </div>
        {flows && (
          <div className="flex flex-1 flex-wrap items-center justify-end gap-x-3 overflow-hidden" data-testid="flow-legend">
            {Object.entries(STREAM_STYLE).filter(([k]) => !filter || filter.includes(k as never)).map(([k, s]) => (
              <span key={k} className="flex items-center gap-1 whitespace-nowrap text-slate-300">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.label}
              </span>
            ))}
          </div>
        )}
      </div>
      {open && (
        <div className="min-h-0 flex-1 px-3 pb-2">
          {tab === 'controls' && <ControlsPanel />}
          {tab === 'trends' && <TrendPanel />}
          {tab === 'alarms' && <AlarmList />}
          {tab === 'events' && <EventLog />}
        </div>
      )}
    </footer>
  );
}
