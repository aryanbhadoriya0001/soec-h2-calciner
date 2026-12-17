import { create } from 'zustand';
import type { AreaId, StreamType } from '../data/types';

export type CameraTarget =
  | { kind: 'overview' }
  | { kind: 'top' }
  | { kind: 'area'; id: AreaId }
  | { kind: 'equipment'; tag: string }
  | { kind: 'pose'; pos: [number, number, number]; look: [number, number, number] };

export type Mode =
  | 'process' | 'equipment' | 'cutaway' | 'animation' | 'simulation'
  | 'troubleshoot' | 'control' | 'learning' | 'energy' | 'water';

export type BottomTab = 'controls' | 'trends' | 'alarms' | 'events';

export const MODE_INFO: Record<Mode, { label: string; hint: string }> = {
  process: { label: 'Process flow', hint: 'Animated streams through the whole plant, colour-coded by stream type.' },
  equipment: { label: 'Equipment', hint: 'Click any equipment for its engineering panel with live values.' },
  cutaway: { label: 'Cutaway', hint: 'Open an animated cutaway of the selected equipment, driven by the simulator.' },
  animation: { label: 'Animation tour', hint: 'Guided camera tour following alumina from mine to silo.' },
  simulation: { label: 'Simulation', hint: 'Adjust the ten operating controls and watch the plant respond.' },
  troubleshoot: { label: 'Troubleshooting', hint: 'Inject a fault, watch its effects, investigate and recover (simulated).' },
  control: { label: 'Control room', hint: 'DCS operator screens: overview, P&IDs, faceplates, alarms, trends, interlocks.' },
  learning: { label: 'Learning', hint: 'Lessons, live calculations and questions for each area.' },
  energy: { label: 'Energy', hint: 'Steam, fuel and power balance with live specific energy.' },
  water: { label: 'Water balance', hint: 'Water in, out and recycled; liquor inventory and caustic.' },
};

interface PlantState {
  selectedTag: string | null;
  hoveredTag: string | null;
  activeArea: AreaId | null;
  showLabels: boolean;
  showFlows: boolean;
  animate: boolean;
  mode: Mode;
  walk: boolean;
  bottomOpen: boolean;
  bottomTab: BottomTab;
  leftOpen: boolean;
  rightOpen: boolean;
  /** Stream types shown when flows are on (null = all). */
  streamFilter: StreamType[] | null;
  /** Equipment tags highlighted by the active scenario. */
  highlight: string[];
  scenarioId: string | null;
  cutawayTag: string | null;
  trendIds: string[];
  /** Increments on every request so the same target can be requested twice. */
  camera: { target: CameraTarget; n: number };
  ready: boolean;
  select: (tag: string | null, focus?: boolean) => void;
  hover: (tag: string | null) => void;
  setArea: (id: AreaId | null, focus?: boolean) => void;
  toggleLabels: () => void;
  toggleFlows: () => void;
  toggleAnimate: () => void;
  setMode: (m: Mode) => void;
  setWalk: (on: boolean) => void;
  setBottom: (open: boolean, tab?: BottomTab) => void;
  setLeftOpen: (open: boolean) => void;
  setRightOpen: (open: boolean) => void;
  setScenario: (id: string | null, highlight?: string[]) => void;
  setCutaway: (tag: string | null) => void;
  toggleTrend: (id: string) => void;
  flyTo: (target: CameraTarget) => void;
  setReady: () => void;
}

const ENERGY_STREAMS: StreamType[] = ['steam', 'condensate', 'coolingWater'];
const WATER_STREAMS: StreamType[] = ['condensate', 'coolingWater', 'spentLiquor', 'steam'];

export const usePlant = create<PlantState>((set, get) => ({
  selectedTag: null,
  hoveredTag: null,
  activeArea: null,
  showLabels: true,
  showFlows: false,
  animate: true,
  mode: 'equipment',
  walk: false,
  bottomOpen: true,
  bottomTab: 'controls',
  leftOpen: true,
  rightOpen: true,
  streamFilter: null,
  highlight: [],
  scenarioId: null,
  cutawayTag: null,
  trendIds: ['production', 'digTemp', 'yield', 'liquorLevel'],
  camera: { target: { kind: 'overview' }, n: 0 },
  ready: false,
  select: (tag, focus = false) => {
    set({ selectedTag: tag });
    if (tag) set({ rightOpen: true });
    if (tag && focus) get().flyTo({ kind: 'equipment', tag });
  },
  hover: (tag) => set({ hoveredTag: tag }),
  setArea: (id, focus = true) => {
    set({ activeArea: id });
    if (id && focus) get().flyTo({ kind: 'area', id });
  },
  toggleLabels: () => set((s) => ({ showLabels: !s.showLabels })),
  toggleFlows: () => set((s) => ({ showFlows: !s.showFlows, streamFilter: s.showFlows ? s.streamFilter : null })),
  toggleAnimate: () => set((s) => ({ animate: !s.animate })),
  setMode: (m) => {
    const patch: Partial<PlantState> = { mode: m, rightOpen: true };
    if (m === 'process') Object.assign(patch, { showFlows: true, streamFilter: null });
    if (m === 'energy') Object.assign(patch, { showFlows: true, streamFilter: ENERGY_STREAMS });
    if (m === 'water') Object.assign(patch, { showFlows: true, streamFilter: WATER_STREAMS });
    if (m === 'equipment') Object.assign(patch, { showFlows: false, streamFilter: null });
    if (m === 'simulation') Object.assign(patch, { bottomOpen: true, bottomTab: 'controls' as BottomTab });
    if (m !== 'troubleshoot') Object.assign(patch, { highlight: [] });
    if (m === 'cutaway' && !get().selectedTag) Object.assign(patch, { selectedTag: '300-DG-01' });
    set(patch);
  },
  setWalk: (on) => set({ walk: on }),
  setBottom: (open, tab) => set((s) => ({ bottomOpen: open, bottomTab: tab ?? s.bottomTab })),
  setLeftOpen: (open) => set({ leftOpen: open }),
  setRightOpen: (open) => set({ rightOpen: open }),
  setScenario: (id, highlight = []) => set({ scenarioId: id, highlight }),
  setCutaway: (tag) => set({ cutawayTag: tag }),
  toggleTrend: (id) => set((s) => ({
    trendIds: s.trendIds.includes(id) ? s.trendIds.filter((x) => x !== id) : [...s.trendIds, id].slice(-6),
  })),
  flyTo: (target) => set((s) => ({ camera: { target, n: s.camera.n + 1 } })),
  setReady: () => set({ ready: true }),
}));
