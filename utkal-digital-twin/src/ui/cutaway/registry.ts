import type { Kind } from '../../data/types';

/** Equipment kinds that have an animated cutaway model. */
export const CUTAWAY_KINDS: Kind[] = [
  'digester', 'precipitator', 'thickener', 'washer', 'tank', 'evaporator', 'heaterBank', 'mill', 'gsc', 'coolingTower', 'drumFilter',
];

export const hasCutaway = (k: Kind) => CUTAWAY_KINDS.includes(k);
