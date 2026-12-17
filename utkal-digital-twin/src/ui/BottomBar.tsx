import { equipmentByTag } from '../data/equipment';
import { STREAM_STYLE } from '../data/streams';
import { usePlant } from '../state/store';

export function BottomBar() {
  const hovered = usePlant((s) => s.hoveredTag);
  const flows = usePlant((s) => s.showFlows);
  const h = hovered ? equipmentByTag(hovered) : undefined;
  return (
    <footer className="panel pointer-events-auto absolute bottom-0 left-0 right-0 flex h-12 items-center gap-4 border-x-0 border-b-0 px-4 text-[11px]">
      <div className="w-72 truncate text-slate-300" data-testid="hover-readout">
        {h ? <><span className="mono text-amber-300">{h.tag}</span> {h.name}</> : <span className="text-slate-500">Hover over equipment to identify it</span>}
      </div>
      {flows ? (
        <div className="flex flex-1 flex-wrap items-center gap-x-3 gap-y-0.5" data-testid="flow-legend">
          {Object.values(STREAM_STYLE).map((s) => (
            <span key={s.label} className="flex items-center gap-1 text-slate-300">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} />{s.label}
            </span>
          ))}
          <span className="text-slate-500">(particle speed not to scale)</span>
        </div>
      ) : (
        <div className="flex-1 text-slate-500">Left-drag rotate | Right-drag pan | Scroll zoom | Click equipment to inspect</div>
      )}
      <div className="text-slate-500">v0.3 | Phase 3-4 foundation</div>
    </footer>
  );
}
