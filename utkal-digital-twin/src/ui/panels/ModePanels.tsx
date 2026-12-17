import { AREAS, areaById, ZONE_STYLE } from '../../data/areas';
import { EQUIPMENT } from '../../data/equipment';
import { STREAM_STYLE } from '../../data/streams';
import type { StreamType } from '../../data/types';
import { usePlant } from '../../state/store';
import { BasisBadge, BASIS_TEXT } from '../BasisBadge';
import { ILLUSTRATIVE, Reading, Section } from '../common';
import { hasCutaway } from '../cutaway/registry';

export function ProcessPanel() {
  const filter = usePlant((s) => s.streamFilter);
  const all = Object.keys(STREAM_STYLE) as StreamType[];
  const shown = filter ?? all;
  const toggle = (t: StreamType) => {
    const next = shown.includes(t) ? shown.filter((x) => x !== t) : [...shown, t];
    usePlant.setState({ streamFilter: next.length === all.length ? null : next, showFlows: true });
  };
  return (
    <div data-testid="process-panel">
      <h2 className="mb-1 text-base font-semibold text-white">Process flow</h2>
      <p className="mb-2 text-xs text-slate-300">Particles move along each stream; their speed follows the simulated flow (a stopped pump stops its stream). Toggle stream types:</p>
      {all.map((t) => (
        <label key={t} className="flex cursor-pointer items-center gap-2 py-0.5 text-xs">
          <input type="checkbox" checked={shown.includes(t)} onChange={() => toggle(t)} data-testid={`stream-${t}`} />
          <span className="h-3 w-3 rounded-full" style={{ background: STREAM_STYLE[t].color }} />
          <span className="text-slate-200">{STREAM_STYLE[t].label}</span>
        </label>
      ))}
      <Section title="Main streams (live, simulated)">
        <Reading id="millFeed" label="Bauxite to mills" />
        <Reading id="liquorFlow" label="Liquor to digestion" />
        <Reading id="liveSteam" label="Live steam" />
        <Reading id="mudRate" label="Red mud (dry)" />
        <Reading id="hydrateRate" label="Hydrate" />
        <Reading id="evapWater" label="Water evaporated" />
        <Reading id="production" label="Alumina" />
      </Section>
      <Section title="The Bayer cycle in one line">
        <p>Bauxite + hot caustic dissolves alumina (digestion) → mud removed (clarification) → liquor cooled and seeded so hydrate grows (precipitation) → spent caustic concentrated (evaporation) and returned → hydrate calcined to alumina. Full PFD: docs/02-process-flow.md.</p>
      </Section>
    </div>
  );
}

export function CutawayPicker() {
  const select = usePlant((s) => s.select);
  const sel = usePlant((s) => s.selectedTag);
  const list = EQUIPMENT.filter((e) => hasCutaway(e.kind));
  return (
    <div data-testid="cutaway-picker">
      <h2 className="mb-1 text-base font-semibold text-white">Cutaway views</h2>
      <p className="mb-2 text-xs text-slate-300">Animated sections of the main equipment. Levels, speeds and flames follow the simulator. Pick one:</p>
      {list.map((e) => (
        <button key={e.tag} data-testid={`cut-${e.tag}`} onClick={() => select(e.tag)}
          className={`mb-1 flex w-full gap-2 rounded px-2 py-1 text-left text-xs ${sel === e.tag ? 'bg-cyan-700/50 text-white' : 'bg-slate-800/70 hover:bg-slate-700'}`}>
          <span className="mono text-cyan-300">{e.tag}</span><span className="flex-1">{e.name}</span>
        </button>
      ))}
    </div>
  );
}

export function SimOverview() {
  return (
    <div data-testid="sim-overview">
      <h2 className="mb-1 text-base font-semibold text-white">Plant at a glance</h2>
      <p className="mb-2 text-[11px] text-slate-400">Use the controls below. Speed up time (x600) to see slow effects such as heater fouling or liquor build-up.</p>
      <Section title="Production"><Reading id="production" /><Reading id="hydrateRate" /><Reading id="yield" /><Reading id="extraction" /></Section>
      <Section title="Digestion"><Reading id="digTemp" /><Reading id="digPress" /><Reading id="liveSteam" /><Reading id="acPreg" /><Reading id="fouling" /></Section>
      <Section title="Clarification"><Reading id="bedLevel" /><Reading id="ofSolids" /><Reading id="filtrate" /></Section>
      <Section title="Precipitation"><Reading id="fillTemp" /><Reading id="acSpent" /><Reading id="fines" /><Reading id="agitators" /></Section>
      <Section title="Liquor and evaporation"><Reading id="liquorLevel" /><Reading id="caustic" /><Reading id="evapWater" /><Reading id="naoh" /></Section>
      <Section title="Calcination"><Reading id="calcTemp" /><Reading id="loi" /><Reading id="alpha" /><Reading id="bet" /><Reading id="fe2o3" /></Section>
      <Section title="Utilities"><Reading id="steamSupply" /><Reading id="headerP" /><Reading id="cwFlow" /><Reading id="cwReturn" /><Reading id="powerNet" /></Section>
      <p className="text-[10px] text-slate-500">{ILLUSTRATIVE}</p>
    </div>
  );
}

export function AreaPanel({ id }: { id: string }) {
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

export function PlantPanel() {
  return (
    <div data-testid="plant-panel">
      <h2 className="mb-2 text-base font-semibold text-white">Refinery overview</h2>
      <p className="mb-3 text-xs leading-relaxed text-slate-300">
        A 3D Bayer refinery with a live process simulator. Model basis 2.0 Mtpa alumina [A]. Bauxite arrives on the
        overland conveyor [P], is ground and digested at low temperature [P], clarified, precipitated, evaporated and
        calcined in gas suspension calciners [P]. {AREAS.length} process and utility areas.
      </p>
      <Section title="How to use">
        <ul className="list-disc pl-4">
          <li>Left-drag rotate, right-drag pan, scroll zoom. Walk = first person.</li>
          <li>Click equipment for its engineering panel with live values.</li>
          <li>Modes (tabs above): process flow, cutaways, tour, simulation, troubleshooting, control room, learning, energy, water.</li>
          <li>Bottom panel: the ten operating controls, trends, alarms and the event journal.</li>
        </ul>
      </Section>
      <Section title="Data basis tags">
        {(Object.keys(BASIS_TEXT) as (keyof typeof BASIS_TEXT)[]).map((b) => (
          <div key={b} className="mb-1"><BasisBadge basis={b} long /></div>
        ))}
      </Section>
      <p className="text-[10px] text-slate-500">{ILLUSTRATIVE}</p>
    </div>
  );
}
