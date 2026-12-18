import { create } from "zustand";
export interface NavState { page: string; area: string; tour: number | null; go: (page: string, area?: string) => void; setTour: (n: number | null) => void }
export const useNav = create<NavState>((set) => ({
  page: "overview", area: "CDU", tour: null,
  go: (page, area) => set((s) => ({ page, area: area ?? s.area })),
  setTour: (n) => set({ tour: n }),
}));
export const NAV: { key: string; n?: number; label: string; group: string }[] = [
  { key: "overview", n: 1, label: "Plant overview", group: "Plant" },
  { key: "plant3d", label: "3D plant", group: "Plant" },
  { key: "site", label: "Jamnagar public-data case", group: "Plant" },
  { key: "crude", n: 2, label: "Crude handling", group: "Process units" },
  { key: "cdu", n: 3, label: "Crude distillation (CDU)", group: "Process units" },
  { key: "vdu", n: 4, label: "Vacuum distillation (VDU)", group: "Process units" },
  { key: "fcc", n: 5, label: "Fluid catalytic cracking", group: "Process units" },
  { key: "hcu", n: 6, label: "Hydrocracker", group: "Process units" },
  { key: "hdt", n: 7, label: "Hydrotreaters", group: "Process units" },
  { key: "ccr", n: 8, label: "Catalytic reforming", group: "Process units" },
  { key: "h2s", n: 9, label: "Hydrogen & sulphur", group: "Process units" },
  { key: "cracker", n: 10, label: "Steam cracker", group: "Petrochemicals" },
  { key: "aro", n: 11, label: "Aromatics", group: "Petrochemicals" },
  { key: "poly", n: 12, label: "Polymerisation", group: "Petrochemicals" },
  { key: "utilities", n: 13, label: "Utilities", group: "Petrochemicals" },
  { key: "control", n: 14, label: "Control room (DCS)", group: "Operate & improve" },
  { key: "optimise", n: 15, label: "Optimisation centre", group: "Operate & improve" },
  { key: "trouble", n: 16, label: "Troubleshooting", group: "Operate & improve" },
  { key: "safety", label: "Safety & environment", group: "Operate & improve" },
  { key: "learn", n: 17, label: "Learning centre", group: "Learn" },
  { key: "model", label: "Models & validation", group: "Learn" },
];
