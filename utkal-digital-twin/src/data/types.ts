/** Basis tags, see docs/README: P public primary, S secondary, L literature, A assumption, O open. */
export type Basis = 'P' | 'S' | 'L' | 'A' | 'O';

export type Zone = 'red' | 'white' | 'utility' | 'offsite' | 'admin';

export type AreaId =
  | '100' | '200' | '300' | '400' | '420' | '450' | '500' | '550' | '600' | '700' | '750'
  | '810' | '820' | '830' | '850' | '870' | '900' | 'RSA';

export interface AreaDef {
  id: AreaId;
  name: string;
  zone: Zone;
  /** Plot area in model metres: [xMin, xMax, zMin, zMax]; x east, z south. */
  bbox: [number, number, number, number];
  summary: string;
}

export type Kind =
  | 'tank' | 'digester' | 'thickener' | 'washer' | 'precipitator' | 'silo' | 'building'
  | 'mill' | 'stockpile' | 'conveyor' | 'transferTower' | 'stacker' | 'reclaimer'
  | 'heaterBank' | 'evaporator' | 'gsc' | 'esp' | 'stack' | 'coolingTower' | 'vesselShed'
  | 'cycloneStructure' | 'drumFilter' | 'residueStack';

export interface EquipmentDef {
  tag: string;
  name: string;
  area: AreaId;
  kind: Kind;
  /** Plan positions [x, z] (m) of each identical unit drawn. */
  positions: [number, number][];
  /** Illustrative dimensions in metres (keys depend on kind). Always basis [A] unless noted. */
  dims: Record<string, number>;
  rotY?: number;
  /** For conveyors: polyline [x, y, z] in metres. */
  path?: [number, number, number][];
  color?: string;
  basis: Basis;
  sources: string[];
  publicFact?: string;
  function: string;
  inlets: string[];
  outlets: string[];
  instruments: string[];
  /** Animated parts (rakes, agitators, fans...) */
  animated?: boolean;
}

export type StreamType =
  | 'bauxite' | 'slurry' | 'spentLiquor' | 'greenLiquor' | 'mud' | 'hydrate'
  | 'steam' | 'condensate' | 'alumina' | 'coolingWater';

export interface FlowPath {
  id: string;
  type: StreamType;
  label: string;
  points: [number, number, number][];
}
