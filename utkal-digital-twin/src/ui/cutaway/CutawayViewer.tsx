import { Component, useState, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { equipmentByTag } from '../../data/equipment';
import { usePlant } from '../../state/store';
import { useSim } from '../../sim/bridge';
import { Btn } from '../common';
import { hasCutaway } from './registry';
import { LabelLayer } from './labels';
import {
  CoolingTowerCut, DigesterCut, DrumFilterCut, EvaporatorCut, GSCCut, HeaterCut, MillCut, PrecipitatorCut, TankCut, ThickenerCut, evapEffects,
} from './models';

const EXPLAIN: Record<string, string> = {
  digester: 'Slurry rises through the digester while live steam (white) is injected or condensed in heaters upstream. Bauxite particles shrink as gibbsite dissolves into the caustic. Pressure sets the boiling point, so temperature.',
  precipitator: 'The agitator pumps slurry up the central draft tube and it returns down the annulus, keeping hydrate suspended while it grows on seed. Stop the agitator (Equipment status) and watch the solids settle: above about 40 % it cannot restart.',
  thickener: 'Flocculated mud settles from the feedwell; clear liquor overflows to the launder. The rake moves the mud bed to the underflow cone. Bed height follows the simulated mud inventory.',
  washer: 'Same principle as a decanter. In counter-current washing, wash water flows the opposite way to mud so the cleanest water meets the leanest mud.',
  tank: 'Storage or reaction tank. Level follows the simulated inventory where one is modelled.',
  evaporator: 'Falling-film effects in series. Live steam heats effect 1; each effect\'s vapour (white) heats the next at a lower pressure and temperature. Liquor (purple) falls as a thin film inside the tubes. Click an effect for its conditions.',
  heaterBank: 'Shell-and-tube heater: flash vapour condenses on the shell side and heats slurry in the tubes. The grey ring is scale; as it thickens, heat transfer and outlet temperature fall.',
  mill: 'Steel balls are lifted by the rotating shell and cascade down, crushing and grinding the bauxite in liquor.',
  gsc: 'Gas suspension calciner: hydrate is dried and preheated in cyclones, calcined in the furnace (flame) at about 1,000 degC, then cooled in cyclones that preheat the combustion air.',
  coolingTower: 'Hot water is sprayed over fill; the fan draws air up. A small part of the water evaporates and carries the heat away.',
  drumFilter: 'A rotating drum under vacuum picks up a hydrate cake from the trough, washes and dewaters it, and discharges it.',
};

class CutBoundary extends Component<{ children: ReactNode }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: Error) { return { err: e.message }; }
  render() { return this.state.err ? <div className="p-4 text-xs text-rose-300">Cutaway failed: {this.state.err}</div> : this.props.children; }
}

function EffectTable({ picked }: { picked: number }) {
  const vals = useSim((s) => s.snap?.values);
  const eff = evapEffects(vals);
  return (
    <table className="mono w-full text-[10px]">
      <thead className="text-slate-400"><tr><th className="text-left">Effect</th><th>Shell</th><th>Liquor</th><th>P abs</th><th>Evap</th></tr></thead>
      <tbody>
        {eff.map((e) => (
          <tr key={e.n} className={e.n === picked ? 'bg-cyan-900/60 text-white' : 'text-slate-300'}>
            <td>E{e.n}</td><td className="text-right">{e.tShell.toFixed(0)} C</td><td className="text-right">{e.tLiquor.toFixed(0)} C</td>
            <td className="text-right">{e.pAbs.toFixed(2)} bar</td><td className="text-right">{e.evap.toFixed(0)} t/h</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Overlay with an independent 3D canvas showing an animated section of the selected equipment. */
export function CutawayViewer() {
  const mode = usePlant((s) => s.mode);
  const tag = usePlant((s) => s.selectedTag);
  const setMode = usePlant((s) => s.setMode);
  const bottomOpen = usePlant((s) => s.bottomOpen);
  const [effect, setEffect] = useState(1);
  const [tank, setTank] = useState(0);
  const [line, setLine] = useState(0);
  const [mill, setMill] = useState('A');
  const e = tag ? equipmentByTag(tag) : undefined;
  if (mode !== 'cutaway' || !e || !hasCutaway(e.kind)) {
    if (mode === 'cutaway') {
      return <div className="panel pointer-events-auto absolute left-1/2 top-28 -translate-x-1/2 rounded px-4 py-2 text-xs text-slate-300">Select equipment with a cutaway from the list on the right.</div>;
    }
    return null;
  }
  let model: ReactNode;
  switch (e.kind) {
    case 'digester': model = <DigesterCut />; break;
    case 'precipitator': model = <PrecipitatorCut tank={tank} />; break;
    case 'thickener': model = <ThickenerCut water={e.area === '830'} />; break;
    case 'washer': model = <ThickenerCut />; break;
    case 'evaporator': model = <EvaporatorCut onPick={setEffect} picked={effect} />; break;
    case 'heaterBank': model = <HeaterCut />; break;
    case 'mill': model = <MillCut which={mill} />; break;
    case 'gsc': model = <GSCCut line={line} />; break;
    case 'coolingTower': model = <CoolingTowerCut />; break;
    case 'drumFilter': model = <DrumFilterCut />; break;
    default: {
      const lv: Record<string, string> = { '200-TK-01': 'pdsLevel', '550-TK-01': 'hydInv', '600-CD-01': 'liquorLevel', '300-FT-01': 'flashLevel' };
      model = <TankCut levelVar={lv[e.tag]} color={e.area === '600' || e.area === '850' || e.area === '870' ? '#8b5cf6' : e.area === '550' ? '#f3e5ab' : '#8b3a1e'} agitated={!!e.dims.agitator || e.tag === '200-TK-01'} label={e.name} />;
    }
  }
  return (
    <div className={`panel pointer-events-auto absolute left-60 right-[22rem] top-20 ${bottomOpen ? 'bottom-72' : 'bottom-9'} flex flex-col`} data-testid="cutaway-viewer">
      <div className="flex items-center gap-2 border-b border-slate-800 px-3 py-1.5 text-xs">
        <span className="mono text-cyan-400">{e.tag}</span>
        <span className="font-semibold text-white">{e.name}: cutaway</span>
        {e.kind === 'precipitator' && (
          <select value={tank} onChange={(ev) => setTank(Number(ev.target.value))} className="rounded bg-slate-800 px-1">
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i}>Tank P{i + 1}</option>)}
          </select>
        )}
        {e.kind === 'gsc' && [0, 1, 2].map((i) => <Btn small key={i} on={line === i} onClick={() => setLine(i)}>Line {i + 1}</Btn>)}
        {e.kind === 'mill' && ['A', 'B'].map((m) => <Btn small key={m} on={mill === m} onClick={() => setMill(m)}>Mill {m}</Btn>)}
        <span className="ml-auto text-[10px] text-slate-500">drag to rotate | schematic, not to scale</span>
        <Btn small testid="btn-cutaway-close" onClick={() => setMode('equipment')}>Close</Btn>
      </div>
      <div className="relative min-h-0 flex-1">
        <CutBoundary>
          <Canvas key={e.tag} camera={{ position: [10, 6, 18], fov: 40 }} dpr={[1, 2]}>
            <color attach="background" args={['#0b1220']} />
            <hemisphereLight args={['#dbeafe', '#1e293b', 1.1]} />
            <directionalLight position={[8, 12, 10]} intensity={2} />
            <pointLight position={[-6, 4, 8]} intensity={40} color="#93c5fd" />
            {model}
            <gridHelper args={[40, 40, '#1e293b', '#111827']} position={[0, -6, 0]} />
            <OrbitControls makeDefault enableDamping target={[0, 0, 0]} />
          </Canvas>
        </CutBoundary>
        <LabelLayer />
        <div className="pointer-events-none absolute bottom-2 left-2 max-w-md rounded bg-slate-950/80 p-2 text-[11px] leading-relaxed text-slate-200">{EXPLAIN[e.kind]}</div>
        {e.kind === 'evaporator' && (
          <div className="absolute right-2 top-2 w-64 rounded bg-slate-950/85 p-2">
            <div className="mb-1 text-[11px] font-semibold text-cyan-300">Effect E{effect}: conditions (illustrative)</div>
            <EffectTable picked={effect} />
            <p className="mt-1 text-[10px] text-slate-400">Each effect runs cooler and at lower pressure than the one before, so its vapour can boil the next. Economy is about 0.85 x number of effects.</p>
          </div>
        )}
      </div>
    </div>
  );
}
