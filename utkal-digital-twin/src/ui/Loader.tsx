import { usePlant } from '../state/store';

export function Loader() {
  const ready = usePlant((s) => s.ready);
  return (
    <div
      data-testid="loader"
      className={`pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 transition-opacity duration-700 ${ready ? 'opacity-0' : 'opacity-100'}`}
    >
      <div className="mb-4 h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-cyan-400" />
      <div className="text-sm tracking-widest text-slate-300">BUILDING REFINERY</div>
      <div className="mt-1 text-xs text-slate-500">Bauxite to alumina, Bayer process</div>
    </div>
  );
}
