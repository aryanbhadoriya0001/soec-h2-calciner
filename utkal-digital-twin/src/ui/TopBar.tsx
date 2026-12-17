import { usePlant } from '../state/store';

function Btn({ on, onClick, children, testid, title }:
  { on?: boolean; onClick: () => void; children: React.ReactNode; testid: string; title: string }) {
  return (
    <button
      data-testid={testid}
      title={title}
      aria-pressed={on}
      onClick={onClick}
      className={`rounded px-3 py-1.5 text-xs font-medium transition ${on ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}
    >
      {children}
    </button>
  );
}

export function TopBar() {
  const s = usePlant();
  return (
    <header className="panel pointer-events-auto absolute left-0 right-0 top-0 flex h-14 items-center gap-4 border-x-0 border-t-0 px-4">
      <div className="min-w-0">
        <div className="text-sm font-semibold tracking-wide text-slate-100">BAYER REFINERY DIGITAL TWIN</div>
        <div className="truncate text-[11px] text-slate-400">
          Inspired by public information on the Utkal Alumina refinery, Rayagada. Illustrative model: not plant drawings, data or procedures.
        </div>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <Btn testid="btn-overview" title="Isometric view of the whole refinery" onClick={() => { s.setArea(null, false); s.flyTo({ kind: 'overview' }); }}>Overview</Btn>
        <Btn testid="btn-top" title="Plan view from above" onClick={() => s.flyTo({ kind: 'top' })}>Top view</Btn>
        <span className="mx-1 h-6 w-px bg-slate-700" />
        <Btn testid="btn-flow" on={s.showFlows} title="Trace every stream from bauxite to alumina" onClick={s.toggleFlows}>Process flow</Btn>
        <Btn testid="btn-labels" on={s.showLabels} title="Show area labels" onClick={s.toggleLabels}>Labels</Btn>
        <Btn testid="btn-anim" on={s.animate} title="Pause or run all animation" onClick={s.toggleAnimate}>{s.animate ? 'Animation on' : 'Animation paused'}</Btn>
      </div>
    </header>
  );
}
