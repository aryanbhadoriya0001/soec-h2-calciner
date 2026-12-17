import { equipmentByTag } from '../data/equipment';
import { usePlant } from '../state/store';
import { EquipmentPanel } from './panels/EquipmentPanel';
import { ScenarioPanel } from './panels/ScenarioPanel';
import { LearningPanel } from './panels/LearningPanel';
import { EnergyPanel, WaterPanel } from './panels/EnergyWater';
import { TourPanel } from './panels/TourPanel';
import { AreaPanel, CutawayPicker, PlantPanel, ProcessPanel, SimOverview } from './panels/ModePanels';

/** Right-hand panel: content depends on the mode and the selection. */
export function RightPanel() {
  const tag = usePlant((s) => s.selectedTag);
  const area = usePlant((s) => s.activeArea);
  const mode = usePlant((s) => s.mode);
  const open = usePlant((s) => s.rightOpen);
  const setOpen = usePlant((s) => s.setRightOpen);
  const bottomOpen = usePlant((s) => s.bottomOpen);
  const e = tag ? equipmentByTag(tag) : undefined;
  if (mode === 'control') return null;
  let body: React.ReactNode;
  if (mode === 'troubleshoot') body = <ScenarioPanel />;
  else if (mode === 'learning') body = <LearningPanel />;
  else if (mode === 'energy') body = <EnergyPanel />;
  else if (mode === 'water') body = <WaterPanel />;
  else if (mode === 'animation') body = <TourPanel />;
  else if (mode === 'cutaway') body = <CutawayPicker />;
  else if (e) body = <EquipmentPanel e={e} />;
  else if (mode === 'process') body = <ProcessPanel />;
  else if (mode === 'simulation') body = <SimOverview />;
  else if (area) body = <AreaPanel id={area} />;
  else body = <PlantPanel />;
  const bottom = bottomOpen ? 'bottom-72' : 'bottom-9';
  if (!open) {
    return (
      <button data-testid="btn-right-open" onClick={() => setOpen(true)} className={`panel pointer-events-auto absolute right-0 top-24 rounded-l px-1 py-3 text-xs text-slate-300`} title="Show panel">◀</button>
    );
  }
  return (
    <aside className={`panel thin-scroll pointer-events-auto absolute right-0 top-20 ${bottom} w-[22rem] overflow-y-auto border-r-0 p-4`}>
      <button onClick={() => setOpen(false)} className="absolute right-1 top-1 text-[10px] text-slate-500 hover:text-slate-200" title="Hide panel" data-testid="btn-right-close">▶</button>
      {body}
    </aside>
  );
}
