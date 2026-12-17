/** Operator-adjustable inputs (setpoints). All defaults are illustrative [A]. */
export interface Inputs {
  feedRate: number; // t/h bauxite to digestion (FIC-301 SP)
  slurryTemp: number; // degC pre-desilication temperature (TIC-202 SP)
  digPressure: number; // bar(g) digester pressure (PIC-306 SP)
  causticSP: number; // g/L Na2CO3-eq (AIC-611 SP)
  evapSteam: number; // t/h live steam to evaporation (FIC-601 SP, MAN mode)
  fillTemp: number; // degC precipitation fill temperature (TIC-501 SP)
  seed: number; // g/L seed charge (FIC-502 SP)
  calcTemp: number; // degC calciner temperature (TIC-701 SP)
  cwFlow: number; // m3/h cooling-water flow (FIC-821 SP)
  levelSP: number; // % spent-liquor storage level SP used when evaporation is in AUTO
}
export type InputId = keyof Inputs;

export const DEFAULT_INPUTS: Inputs = {
  feedRate: 700,
  slurryTemp: 98,
  digPressure: 2.4,
  causticSP: 230,
  evapSteam: 137,
  fillTemp: 70,
  seed: 400,
  calcTemp: 1000,
  cwFlow: 12000,
  levelSP: 50,
};

export type LoopMode = 'AUTO' | 'MAN';

/** Equipment items that can be started and stopped. Key = item tag. */
export const EQUIP_KEYS = [
  '100-CV-02', '100-CV-04',
  '200-ML-01A', '200-ML-01B',
  '300-PU-01A', '300-PU-01B', '300-PU-01C', '300-PU-01S',
  '420-FL-01A', '420-FL-01B', '420-FL-01C', '420-FL-01D',
  ...Array.from({ length: 12 }, (_, i) => `500-AG-${String(i + 1).padStart(2, '0')}`),
  '600-EV-01A', '600-EV-01B', '600-EV-01C',
  '700-CL-01A', '700-CL-01B', '700-CL-01C',
  '700-FN-01A', '700-FN-01B', '700-FN-01C',
  '810-BL-01A', '810-BL-01B', '810-BL-01C',
  '820-PU-01A', '820-PU-01B', '820-PU-01C',
] as const;
export type EquipKey = (typeof EQUIP_KEYS)[number];

export interface EquipState {
  /** Operator command (true = start). */
  cmd: boolean;
  /** True while a fault prevents running; a start command then fails. */
  failed: boolean;
  /** Running = cmd && !failed && not stopped by an interlock. Computed every step. */
  run: boolean;
  /** Last reason for a stop, for the faceplate. */
  note?: string;
}

export type FaultId =
  | 'pumpTrip' | 'udBlock' | 'hxFoul' | 'boilerTrip' | 'washValve'
  | 'ftBias' | 'cwPumpTrip' | 'agitTrip' | 'filterTear';

export interface FaultState {
  active: boolean;
  /** 0..1, ramps up after injection. */
  sev: number;
  /** Sim seconds for sev to go 0 -> 1. */
  ramp: number;
  since: number;
}

export type InterlockId = 'IL-01' | 'IL-02' | 'IL-03' | 'IL-04' | 'IL-05' | 'IL-06' | 'IL-07' | 'IL-08';

export interface InterlockState {
  /** Latched trip. */
  tripped: boolean;
  /** Initiating condition is present right now. */
  cause: boolean;
  /** Demo: force the initiating signal until this sim time. */
  testUntil: number;
  at: number;
  detail: string;
}

/** Dynamic (integrated) states. */
export interface DynState {
  stockpile: number; // t
  pdsInv: number; // t bauxite eq
  pdsT: number; // degC
  fTrue: number; // t/h bauxite actually fed
  foul: number; // 0..1 heater fouling
  tDig: number; // degC
  acPreg: number;
  acSpent: number;
  flashLevel: number; // %
  mudInv: number; // t
  fe: number; // % Fe2O3 in product (lagged)
  tFill: number; // degC
  settled: number[]; // % per precipitator
  stoppedFor: number[]; // s since agitator stopped
  isolated: boolean[]; // tank feed stopped by IL-04
  pH: number; // t/h Al2O3 hydrate production (lagged)
  fines: number; // %
  hydInv: number; // t hydrate
  tCalc: number; // degC
  silo: number; // t
  V: number; // m3 liquor
  Ms: number; // t Na2CO3 in liquor
  makeupI: number; // PI integral (t/h)
  evapI: number; // PI integral (t/h)
  descaleLeft: number; // h of heater descaling remaining
  residueTotal: number; // t dry residue since start
}

export interface Snapshot {
  t: number; // sim seconds
  speed: number;
  paused: boolean;
  values: Record<string, number>;
  inputs: Inputs;
  modes: { evap: LoopMode; makeup: LoopMode };
  makeupOut: number; // MAN output t/h when makeup in MAN
  equip: Record<string, EquipState>;
  faults: Record<FaultId, FaultState>;
  interlocks: Record<InterlockId, InterlockState>;
  alarms: AlarmRecord[];
  events: EventRecord[];
  settled: number[];
  isolated: boolean[];
}

export type AlarmLimit = 'LL' | 'L' | 'H' | 'HH';
export type AlarmStateName = 'UNACK' | 'ACKED' | 'RTN_UNACK';

export interface AlarmRecord {
  id: string; // `${varId}.${limit}`
  varId: string;
  limit: AlarmLimit;
  priority: 1 | 2 | 3;
  state: AlarmStateName;
  shelved: boolean;
  raisedAt: number;
  value: number;
  setpoint: number;
  message: string;
}

export interface EventRecord {
  t: number;
  kind: 'alarm' | 'rtn' | 'ack' | 'op' | 'trip' | 'fault' | 'reset' | 'info';
  text: string;
}

export type SimCommand =
  | { type: 'setInput'; id: InputId; value: number }
  | { type: 'setEquip'; key: string; on: boolean }
  | { type: 'setMode'; loop: 'evap' | 'makeup'; mode: LoopMode }
  | { type: 'setMakeupOut'; value: number }
  | { type: 'injectFault'; id: FaultId }
  | { type: 'clearFault'; id: FaultId }
  | { type: 'ack'; id: string }
  | { type: 'ackAll' }
  | { type: 'shelve'; id: string; on: boolean }
  | { type: 'testInterlock'; id: InterlockId }
  | { type: 'resetInterlock'; id: InterlockId }
  | { type: 'descale' }
  | { type: 'setSpeed'; speed: number }
  | { type: 'pause'; on: boolean }
  | { type: 'reset' };
