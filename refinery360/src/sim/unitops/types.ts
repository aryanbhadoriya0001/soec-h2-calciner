/** Common result types returned by every unit model. */
import type { SimWarning } from "../core/errors";
import type { Stream } from "../stream/stream";

export type ModelStatus = "code-verified" | "trend-validated" | "illustrative";

export interface Kpi { label: string; value: number; unit: string; fmt?: number; lo?: number; hi?: number; note?: string }

/** Utility use of a unit. Positive = consumption, negative = production. */
export interface UtilityUse {
  firedDuty: number; // W absorbed duty from fired heaters (fuel = firedDuty / efficiency)
  firedEfficiency: number; // fraction, LHV basis
  steamHP: number; steamMP: number; steamLP: number; // kg/s
  power: number; // W electrical
  coolingDuty: number; // W rejected to cooling water / air
  bfw: number; // kg/s boiler feed water (steam generation)
}
export const noUtilities = (): UtilityUse => ({ firedDuty: 0, firedEfficiency: 0.9, steamHP: 0, steamMP: 0, steamLP: 0, power: 0, coolingDuty: 0, bfw: 0 });

export interface UnitResult {
  id: string;
  name: string;
  inlets: Record<string, Stream>;
  outlets: Record<string, Stream>;
  kpis: Record<string, Kpi>;
  utilities: UtilityUse;
  warnings: SimWarning[];
  model: { name: string; status: ModelStatus; basis: string };
  profiles?: Record<string, unknown>;
  balance?: { massRel: number; elementRel: number };
}
