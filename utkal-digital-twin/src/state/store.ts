import { create } from 'zustand';
import type { AreaId } from '../data/types';

export type CameraTarget =
  | { kind: 'overview' }
  | { kind: 'top' }
  | { kind: 'area'; id: AreaId }
  | { kind: 'equipment'; tag: string };

interface PlantState {
  selectedTag: string | null;
  hoveredTag: string | null;
  activeArea: AreaId | null;
  showLabels: boolean;
  showFlows: boolean;
  animate: boolean;
  /** Increments on every request so the same target can be requested twice. */
  camera: { target: CameraTarget; n: number };
  ready: boolean;
  select: (tag: string | null, focus?: boolean) => void;
  hover: (tag: string | null) => void;
  setArea: (id: AreaId | null, focus?: boolean) => void;
  toggleLabels: () => void;
  toggleFlows: () => void;
  toggleAnimate: () => void;
  flyTo: (target: CameraTarget) => void;
  setReady: () => void;
}

export const usePlant = create<PlantState>((set, get) => ({
  selectedTag: null,
  hoveredTag: null,
  activeArea: null,
  showLabels: true,
  showFlows: false,
  animate: true,
  camera: { target: { kind: 'overview' }, n: 0 },
  ready: false,
  select: (tag, focus = false) => {
    set({ selectedTag: tag });
    if (tag && focus) get().flyTo({ kind: 'equipment', tag });
  },
  hover: (tag) => set({ hoveredTag: tag }),
  setArea: (id, focus = true) => {
    set({ activeArea: id });
    if (id && focus) get().flyTo({ kind: 'area', id });
  },
  toggleLabels: () => set((s) => ({ showLabels: !s.showLabels })),
  toggleFlows: () => set((s) => ({ showFlows: !s.showFlows })),
  toggleAnimate: () => set((s) => ({ animate: !s.animate })),
  flyTo: (target) => set((s) => ({ camera: { target, n: s.camera.n + 1 } })),
  setReady: () => set({ ready: true }),
}));
