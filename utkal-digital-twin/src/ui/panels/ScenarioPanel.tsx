import { SCENARIOS } from '../../data/scenarios';
import { send, useSim } from '../../sim/bridge';
import { usePlant } from '../../state/store';
import { Btn, List, Reading, Section, simTime } from '../common';

/** Troubleshooting: pick a scenario, inject, observe, investigate, apply simulated responses. */
export function ScenarioPanel() {
  const id = usePlant((s) => s.scenarioId);
  const setScenario = usePlant((s) => s.setScenario);
  const flyTo = usePlant((s) => s.flyTo);
  const setBottom = usePlant((s) => s.setBottom);
  const faults = useSim((s) => s.snap?.faults);
  const sc = SCENARIOS.find((x) => x.id === id);
  if (!sc) {
    return (
      <div data-testid="scenario-list">
        <h2 className="mb-1 text-base font-semibold text-white">Troubleshooting scenarios</h2>
        <p className="mb-3 text-xs text-slate-400">Each scenario injects a fault into the SIMULATOR. Watch the alarms and trends, work out the cause, then try the simulated responses. Response principles are for discussion with your supervisor; they are not plant operating instructions.</p>
        {SCENARIOS.map((s) => (
          <button key={s.id} data-testid={`sc-${s.id}`} onClick={() => { setScenario(s.id, s.equipment); flyTo({ kind: 'equipment', tag: s.equipment[0] }); }}
            className="mb-1 flex w-full items-start gap-2 rounded bg-slate-800/70 px-2 py-1.5 text-left text-xs hover:bg-slate-700">
            <span className="mono text-fuchsia-300">{s.id}</span>
            <span className="flex-1"><span className="text-slate-100">{s.title}</span><br /><span className="text-[11px] text-slate-400">{s.summary}</span></span>
            {faults?.[s.fault].active && <span className="rounded bg-rose-700 px-1 text-[10px] text-white">ACTIVE</span>}
          </button>
        ))}
      </div>
    );
  }
  const f = faults?.[sc.fault];
  return (
    <div data-testid="scenario-panel">
      <button onClick={() => setScenario(null)} className="mb-2 text-[11px] text-cyan-300 hover:underline">← all scenarios</button>
      <div className="mono text-xs text-fuchsia-300">{sc.id} | Area {sc.area}</div>
      <h2 className="mb-1 text-base font-semibold text-white">{sc.title}</h2>
      <p className="mb-2 text-xs text-slate-300">{sc.summary}</p>
      <div className="mb-3 flex flex-wrap gap-1">
        {!f?.active
          ? <Btn tone="danger" small testid="btn-inject" onClick={() => { void send({ type: 'injectFault', id: sc.fault }); setBottom(true, 'trends'); sc.watch.slice(0, 6).forEach((w) => { if (!usePlant.getState().trendIds.includes(w)) usePlant.getState().toggleTrend(w); }); }}>Inject fault</Btn>
          : <span className="rounded bg-rose-800 px-2 py-1 text-[11px] text-white">Fault active since SIM {simTime(f.since)} | severity {(100 * f.sev).toFixed(0)} %</span>}
        <Btn small onClick={() => flyTo({ kind: 'equipment', tag: sc.equipment[0] })}>Show equipment</Btn>
        <Btn small onClick={() => void send({ type: 'reset' })}>Reset plant</Btn>
      </div>
      <Section title="Watch these (live)">{sc.watch.map((w) => <Reading key={w} id={w} />)}</Section>
      <Section title="What you should see"><List items={sc.whatYouSee} /></Section>
      <Section title="Possible root causes"><List items={sc.rootCauses} /></Section>
      <Section title="What to investigate"><List items={sc.investigate} /></Section>
      <Section title="Safe response principles (discussion, not instructions)"><List items={sc.principles} /></Section>
      <Section title="Simulated responses">
        {sc.actions.map((a) => (
          <button key={a.label} onClick={() => a.commands.forEach((c) => void send(c))} className="mb-1 w-full rounded bg-emerald-900/60 px-2 py-1 text-left text-[11px] hover:bg-emerald-800">▶ {a.label}</button>
        ))}
      </Section>
      <p className="text-[10px] text-slate-500">Affected equipment is outlined in magenta in the 3D view. Simulated actions do not represent Utkal or any site procedure.</p>
    </div>
  );
}
