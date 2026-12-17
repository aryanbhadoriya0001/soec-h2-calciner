import { useState } from 'react';
import { LESSONS, lessonForArea, type Question } from '../../data/learning';
import { useSim } from '../../sim/bridge';
import { usePlant } from '../../state/store';
import { List, Section } from '../common';

function Quiz({ q, i }: { q: Question; i: number }) {
  const [pick, setPick] = useState<number | null>(null);
  return (
    <div className="mb-2 rounded border border-slate-700 p-2">
      <div className="mb-1 text-slate-100">Q{i + 1}. {q.q}</div>
      {q.options.map((o, k) => (
        <button key={k} data-testid={`quiz-${i}-${k}`} onClick={() => setPick(k)}
          className={`mb-0.5 block w-full rounded px-2 py-0.5 text-left ${pick === null ? 'bg-slate-800 hover:bg-slate-700' : k === q.answer ? 'bg-emerald-800' : pick === k ? 'bg-rose-800' : 'bg-slate-800'}`}>{o}</button>
      ))}
      {pick !== null && <p className={`mt-1 ${pick === q.answer ? 'text-emerald-300' : 'text-rose-300'}`}>{pick === q.answer ? 'Correct. ' : 'Not quite. '}{q.explain}</p>}
    </div>
  );
}

export function LearningPanel() {
  const area = usePlant((s) => s.activeArea);
  const sel = usePlant((s) => s.selectedTag);
  const select = usePlant((s) => s.select);
  const values = useSim((s) => s.snap?.values);
  const initial = (sel && LESSONS.find((l) => l.equipment.includes(sel))?.id) || (area && lessonForArea(area)?.id) || LESSONS[0].id;
  const [id, setId] = useState(initial);
  const l = LESSONS.find((x) => x.id === id) ?? LESSONS[0];
  return (
    <div data-testid="learning-panel">
      <select value={l.id} onChange={(e) => setId(e.target.value)} className="mb-2 w-full rounded bg-slate-800 p-1 text-xs" data-testid="lesson-select">
        {LESSONS.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
      </select>
      <h2 className="mb-2 text-base font-semibold text-white">{l.title}</h2>
      <div className="mb-2 flex flex-wrap gap-1">
        {l.equipment.map((t) => <button key={t} onClick={() => select(t, true)} className="mono rounded bg-slate-800 px-1.5 text-[10px] text-cyan-300 hover:bg-slate-700">{t}</button>)}
      </div>
      <Section title="What is it?"><p>{l.what}</p></Section>
      <Section title="Why is it needed?"><p>{l.why}</p></Section>
      <Section title="How does it work?"><p>{l.how}</p></Section>
      <Section title="Where is it?"><p>{l.where}</p></Section>
      <Section title="What goes in and out?"><p>{l.inOut}</p></Section>
      <Section title="What if it fails?"><p>{l.failure}</p></Section>
      <Section title="What engineers watch">
        <p><b className="text-slate-100">Process:</b> {l.watch.process}</p>
        <p><b className="text-slate-100">Mechanical:</b> {l.watch.mechanical}</p>
        <p><b className="text-slate-100">Instrumentation:</b> {l.watch.instrument}</p>
      </Section>
      <Section title="Live calculations (simulated values)">
        {l.calcs.map((c) => (
          <div key={c.title} className="mb-2 rounded bg-slate-900/80 p-2">
            <div className="text-slate-100">{c.title}</div>
            <div className="mono text-[10px] text-slate-400">{c.formula}</div>
            <div className="mono text-[11px] text-emerald-300">{values ? c.compute(values) : '...'}</div>
          </div>
        ))}
      </Section>
      <Section title="Check your understanding">{l.questions.map((q, i) => <Quiz key={`${l.id}${i}`} q={q} i={i} />)}</Section>
      <Section title="Practical tasks for a trainee"><List items={[
        'Find this area on the 3D model and trace its inlet and outlet streams (Process flow mode).',
        'Change one control in Simulation mode and predict the direction of each downstream variable BEFORE you look.',
        'Redo one live calculation by hand from the trend values.',
        'Ask your supervisor which of these variables the real plant logs, and at what frequency.',
      ]} /></Section>
      <p className="text-[10px] text-slate-500">Generic engineering content [L]. Numbers come from the illustrative simulator [A], not from Utkal.</p>
    </div>
  );
}
