import { useEffect, useState } from 'react';
import { useSim } from '../sim/bridge';
import { usePlant } from '../state/store';

/** Shows simulator refusals (e.g. "cannot start: fault present") for a few seconds. */
export function Toast() {
  const toast = useSim((s) => s.toast);
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!toast) return;
    setShown(toast.text);
    const t = setTimeout(() => setShown(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);
  if (!shown) return null;
  return <div data-testid="toast" className="pointer-events-auto absolute left-1/2 top-24 z-30 max-w-lg -translate-x-1/2 rounded border border-amber-500 bg-amber-950/95 px-4 py-2 text-xs text-amber-100 shadow-xl">{shown}</div>;
}

export function WalkHelp() {
  const walk = usePlant((s) => s.walk);
  if (!walk) return null;
  return (
    <div className="pointer-events-auto absolute bottom-80 left-1/2 z-20 -translate-x-1/2 rounded bg-slate-950/85 px-4 py-2 text-center text-xs text-slate-200" data-testid="walk-help">
      <button id="walk-lock" className="mb-1 rounded bg-cyan-600 px-3 py-1 font-medium text-white hover:bg-cyan-500">Click here to look around with the mouse</button>
      <div>W A S D / arrows move | Shift run | Q / E up / down | Esc releases the mouse | Overview button exits</div>
      <div className="text-slate-400">You start outside the control room at eye height (1.7 m). Equipment is to scale with the plot plan [A].</div>
    </div>
  );
}
