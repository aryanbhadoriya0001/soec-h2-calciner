import { areaById, ZONE_STYLE } from '../data/areas';
import { EQUIPMENT, equipmentByTag } from '../data/equipment';
import { kindInfo } from '../data/kindInfo';
import { SOURCES } from '../data/sources';
import type { EquipmentDef } from '../data/types';
import { usePlant } from '../state/store';
import { BasisBadge, BASIS_TEXT } from './BasisBadge';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-3">
      <h4 className="mb-1 text-[10px] font-semibold uppercase tracking-widest text-cyan-400">{title}</h4>
      <div className="text-xs leading-relaxed text-slate-300">{children}</div>
    </section>
  );
}

function List({ items }: { items: string[] }) {
  if (!items.length) return <span className="text-slate-500">None</span>;
  return <ul className="list-disc pl-4">{items.map((i) => <li key={i}>{i}</li>)}</ul>;
}

function EquipmentPanel({ e }: { e: EquipmentDef }) {
  const select = usePlant((s) => s.select);
  const area = areaById(e.area)!;
  const k = kindInfo(e.kind);
  return (
    <div data-testid="equipment-panel">
      <div className="mb-3 flex items-start gap-2">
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
      <div className="mb-3 flex items-center gap-2">
        <BasisBadge basis={e.basis} long />
      </div>
      <button data-testid="btn-focus" onClick={() => select(e.tag, true)} className="mb-3 w-full rounded bg-cyan-600 py-1.5 text-xs font-medium text-white hover:bg-cyan-500">
        Focus camera on equipment
      </button>
      {e.publicFact && (
        <Section title="Public information">
          <p className="rounded border border-emerald-700/50 bg-emerald-950/40 p-2">{e.publicFact}</p>
        </Section>
      )}
      <Section title="Function"><p>{e.function}</p></Section>
      <Section title="Working principle"><p>{k.principle}</p></Section>
      <Section title="Inlet streams"><List items={e.inlets} /></Section>
      <Section title="Outlet streams"><List items={e.outlets} /></Section>
      <Section title="Associated instruments (model tags)"><List items={e.instruments} /></Section>
      <Section title="If it fails"><p>{k.ifFails}</p></Section>
      <Section title="What each engineer watches">
        <p><b className="text-slate-100">Process:</b> {k.process}</p>
        <p><b className="text-slate-100">Mechanical:</b> {k.mechanical}</p>
        <p><b className="text-slate-100">Instrumentation:</b> {k.instrument}</p>
      </Section>
      <Section title="Sources">
        {e.sources.length ? <List items={e.sources.map((id) => `${id}: ${SOURCES[id] ?? id}`)} /> : <span className="text-slate-500">Model assumption, no plant source.</span>}
      </Section>
      <p className="mt-4 text-[10px] text-slate-500">Dimensions and tags are illustrative. Learning content is generic engineering, not site procedure.</p>
    </div>
  );
}

function AreaPanel({ id }: { id: string }) {
  const a = areaById(id)!;
  const select = usePlant((s) => s.select);
  return (
    <div data-testid="area-panel">
      <div className="mono text-xs text-cyan-400">Area {a.id}</div>
      <h2 className="mb-1 text-base font-semibold text-white">{a.name}</h2>
      <div className="mb-3 text-[11px]" style={{ color: ZONE_STYLE[a.zone].chip }}>{ZONE_STYLE[a.zone].label}</div>
      <p className="mb-3 text-xs leading-relaxed text-slate-300">{a.summary}</p>
      <Section title="Equipment in this area">
        <ul>
          {EQUIPMENT.filter((e) => e.area === a.id).map((e) => (
            <li key={e.tag}>
              <button onClick={() => select(e.tag, true)} className="mb-1 flex w-full items-center gap-2 rounded bg-slate-800/70 px-2 py-1 text-left hover:bg-slate-700">
                <BasisBadge basis={e.basis} />
                <span className="flex-1"><span className="mono text-cyan-300">{e.tag}</span> {e.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

function PlantPanel() {
  return (
    <div data-testid="plant-panel">
      <h2 className="mb-2 text-base font-semibold text-white">Refinery overview</h2>
      <p className="mb-3 text-xs leading-relaxed text-slate-300">
        A 3D Bayer refinery laid out from the Phase 1 plot plan. Model basis 2.0 Mtpa alumina [A]. Bauxite arrives
        on the 18 km overland conveyor [P], is ground and digested in caustic at low temperature [P], clarified,
        precipitated, evaporated and calcined in gas suspension calciners [P].
      </p>
      <Section title="How to use">
        <ul className="list-disc pl-4">
          <li>Left-drag to rotate, right-drag to pan, scroll to zoom.</li>
          <li>Click any equipment, area label or list item to inspect it.</li>
          <li>Process flow traces every stream through the plant.</li>
        </ul>
      </Section>
      <Section title="Data basis tags">
        {(Object.keys(BASIS_TEXT) as (keyof typeof BASIS_TEXT)[]).map((b) => (
          <div key={b} className="mb-1"><BasisBadge basis={b} long /></div>
        ))}
      </Section>
      <Section title="Not modelled yet">
        <p>Process simulation, control room, alarms, troubleshooting scenarios, cutaways and first-person mode come in Phases 5-9 (docs/06-roadmap.md).</p>
      </Section>
    </div>
  );
}

export function RightPanel() {
  const tag = usePlant((s) => s.selectedTag);
  const area = usePlant((s) => s.activeArea);
  const e = tag ? equipmentByTag(tag) : undefined;
  return (
    <aside className="panel thin-scroll pointer-events-auto absolute bottom-12 right-0 top-14 w-80 overflow-y-auto border-r-0 p-4">
      {e ? <EquipmentPanel e={e} /> : area ? <AreaPanel id={area} /> : <PlantPanel />}
    </aside>
  );
}
