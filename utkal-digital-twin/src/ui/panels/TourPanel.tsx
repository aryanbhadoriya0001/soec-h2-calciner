import { useEffect, useState } from 'react';
import { TOUR } from '../../data/tour';
import { usePlant } from '../../state/store';
import { Btn } from '../common';

/** Animation mode: a timed camera tour with narration. */
export function TourPanel() {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const select = usePlant((s) => s.select);
  useEffect(() => { usePlant.setState({ showFlows: true, streamFilter: null }); }, []);
  useEffect(() => { select(TOUR[i].tag, true); setElapsed(0); }, [i, select]);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setElapsed((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [playing]);
  useEffect(() => { if (elapsed >= TOUR[i].seconds) setI((k) => (k + 1) % TOUR.length); }, [elapsed, i]);
  const left = TOUR[i].seconds - elapsed;
  const s = TOUR[i];
  return (
    <div data-testid="tour-panel">
      <h2 className="mb-1 text-base font-semibold text-white">Plant tour</h2>
      <p className="mb-2 text-[11px] text-slate-400">Follows the alumina from mine to silo. The camera moves on its own; you can still rotate and zoom.</p>
      <div className="mb-2 flex gap-1">
        <Btn small onClick={() => setI((i - 1 + TOUR.length) % TOUR.length)}>◀ Prev</Btn>
        <Btn small testid="btn-tour-play" on={playing} onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</Btn>
        <Btn small testid="btn-tour-next" onClick={() => setI((i + 1) % TOUR.length)}>Next ▶</Btn>
        <span className="ml-auto self-center text-[11px] text-slate-500">{playing ? `${left}s` : 'paused'}</span>
      </div>
      <div className="mb-3 rounded border border-cyan-800 bg-cyan-950/40 p-3">
        <div className="text-sm font-semibold text-cyan-200" data-testid="tour-title">{s.title}</div>
        <p className="mt-1 text-xs leading-relaxed text-slate-200">{s.text}</p>
      </div>
      <ol className="text-[11px]">
        {TOUR.map((t, k) => (
          <li key={t.title}><button onClick={() => setI(k)} className={`w-full rounded px-1 py-0.5 text-left ${k === i ? 'bg-slate-700 text-white' : 'text-slate-400 hover:bg-slate-800'}`}>{t.title}</button></li>
        ))}
      </ol>
    </div>
  );
}
