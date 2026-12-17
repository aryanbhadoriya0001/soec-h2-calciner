import { areaById, ZONE_STYLE } from '../../data/areas';
import { kindInfo } from '../../data/kindInfo';
import { SOURCES } from '../../data/sources';
import type { EquipmentDef } from '../../data/types';
import { VARIABLES } from '../../data/variables';
import { EQUIP_ITEMS } from '../../data/equipLinks';
import { lessonForArea } from '../../data/learning';
import { usePlant } from '../../state/store';
import { BasisBadge } from '../BasisBadge';
import { Btn, EquipSwitch, ILLUSTRATIVE, List, Reading, Section } from '../common';
import { hasCutaway } from '../cutaway/registry';

export function EquipmentPanel({ e }: { e: EquipmentDef }) {
  const select = usePlant((s) => s.select);
  const setMode = usePlant((s) => s.setMode);
  const toggleTrend = usePlant((s) => s.toggleTrend);
  const setBottom = usePlant((s) => s.setBottom);
  const area = areaById(e.area)!;
  const k = kindInfo(e.kind);
  const vars = VARIABLES.filter((v) => v.equip === e.tag);
  const items = EQUIP_ITEMS[e.tag] ?? [];
  const lesson = lessonForArea(e.area);
  return (
    <div data-testid="equipment-panel">
      <div className="mb-2 flex items-start gap-2">
        <div className="flex-1">
          <div className="mono text-xs text-cyan-400">{e.tag}</div>
          <h2 className="text-base font-semibold text-white">{e.name}</h2>
          <div className="mt-0.5 text-[11px] text-slate-400">
            Area {area.id} {area.name} | <span style={{ color: ZONE_STYLE[area.zone].chip }}>{ZONE_STYLE[area.zone].label}</span>
            {e.positions.length > 1 && ` | ${e.positions.length} units drawn`}
          </div>
        </div>
        <button data-testid="btn-close-panel" onClick={() => select(null)} className="rounded bg-slate-800 px-2 py-1 text-xs hover:bg-slate-700" title="Close">✕</button>
      </div>
      <div className="mb-2"><BasisBadge basis={e.basis} long /></div>
      <div className="mb-3 flex flex-wrap gap-1">
        <Btn small testid="btn-focus" onClick={() => select(e.tag, true)}>Focus camera</Btn>
        {hasCutaway(e.kind) && <Btn small testid="btn-cutaway" onClick={() => setMode('cutaway')}>Open cutaway</Btn>}
        {lesson && <Btn small testid="btn-learn" onClick={() => setMode('learning')}>Learn this area</Btn>}
      </div>
      {vars.length > 0 && (
        <Section title="Live values (simulated)" right={<span className="normal-case tracking-normal text-slate-500">click to trend</span>}>
          {vars.map((v) => <Reading key={v.id} id={v.id} onClick={() => { toggleTrend(v.id); setBottom(true, 'trends'); }} />)}
        </Section>
      )}
      {items.length > 0 && (
        <Section title="Equipment status (simulator)">
          {items.map((it) => <EquipSwitch key={it.key} k={it.key} label={it.label} />)}
        </Section>
      )}
      {e.publicFact && (
        <Section title="Public information">
          <p className="rounded border border-emerald-700/50 bg-emerald-950/40 p-2">{e.publicFact}</p>
        </Section>
      )}
      <Section title="Function"><p>{e.function}</p></Section>
      <Section title="Working principle"><p>{k.principle}</p></Section>
      <Section title="Design data (illustrative [A])">
        <p className="mono">{Object.entries(e.dims).map(([kk, v]) => `${kk} ${v} m`).join(' | ')}</p>
      </Section>
      <Section title="Inlet streams"><List items={e.inlets} /></Section>
      <Section title="Outlet streams"><List items={e.outlets} /></Section>
      <Section title="Associated instruments (model tags)"><List items={e.instruments} /></Section>
      <Section title="Common problems / if it fails"><p>{k.ifFails}</p></Section>
      <Section title="What each engineer watches">
        <p><b className="text-slate-100">Process:</b> {k.process}</p>
        <p><b className="text-slate-100">Mechanical / maintenance:</b> {k.mechanical}</p>
        <p><b className="text-slate-100">Instrumentation:</b> {k.instrument}</p>
      </Section>
      <Section title="Sources">
        {e.sources.length ? <List items={e.sources.map((id) => `${id}: ${SOURCES[id] ?? id}`)} /> : <span className="text-slate-500">Model assumption, no plant source.</span>}
      </Section>
      <p className="mt-4 text-[10px] text-slate-500">{ILLUSTRATIVE} Dimensions and tags are illustrative; learning content is generic engineering.</p>
    </div>
  );
}
