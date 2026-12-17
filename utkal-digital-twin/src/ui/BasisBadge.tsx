import type { Basis } from '../data/types';

export const BASIS_TEXT: Record<Basis, { label: string; cls: string; long: string }> = {
  P: { label: 'P', cls: 'bg-emerald-600', long: 'Public, Utkal-specific, primary source' },
  S: { label: 'S', cls: 'bg-teal-700', long: 'Utkal-specific, secondary source (confirm)' },
  L: { label: 'L', cls: 'bg-sky-700', long: 'Generic Bayer-process literature' },
  A: { label: 'A', cls: 'bg-amber-600', long: 'Illustrative model assumption' },
  O: { label: 'O', cls: 'bg-rose-700', long: 'Open: not found in public sources' },
};

export function BasisBadge({ basis, long = false }: { basis: Basis; long?: boolean }) {
  const b = BASIS_TEXT[basis];
  return (
    <span className="inline-flex items-center gap-1.5" title={b.long}>
      <span className={`mono inline-block rounded px-1.5 text-[10px] font-bold text-white ${b.cls}`}>[{b.label}]</span>
      {long && <span className="text-xs text-slate-300">{b.long}</span>}
    </span>
  );
}
