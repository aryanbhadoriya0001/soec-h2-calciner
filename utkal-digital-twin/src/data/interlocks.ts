import type { InterlockId } from '../sim/types';

/** Interlock list from docs/03-equipment-register.md (illustrative logic, not site SIS/BMS design). */
export const INTERLOCKS: { id: InterlockId; initiator: string; action: string; why: string; reset: string }[] = [
  { id: 'IL-01', initiator: 'Digester pressure PIC-306 high-high (4.4 bar(g))', action: 'Close live steam to digestion', why: 'Overpressure protection ahead of the PSV', reset: 'Pressure below trip; operator reset; steam restored on reset' },
  { id: 'IL-02', initiator: 'Flash tank level LI-310 high-high (90 %)', action: 'Cut digester feed', why: 'Slurry carry-over into vapour lines (water hammer, heater damage)', reset: 'Level below trip; operator reset' },
  { id: 'IL-03', initiator: 'Decanter rake torque JI-403 high-high (85 %)', action: 'Raise rake, increase underflow, alarm', why: 'Avoid a bogged rake and gearbox damage', reset: 'Torque below trip; operator reset' },
  { id: 'IL-04', initiator: 'Precipitator agitator stopped > 10 min', action: 'Stop feed to that tank (isolate)', why: 'Solids settle and set; restart may become impossible', reset: 'Agitator running again; operator reset returns the tank to service' },
  { id: 'IL-05', initiator: 'Calciner O2 AI-707 low-low or flame failure', action: 'Trip fuel (burner management system) on line 1', why: 'Explosion prevention', reset: 'Initiator clear; then restart through purge sequence (simulated: restart fuel/feed)' },
  { id: 'IL-06', initiator: 'ID fan trip', action: 'Trip fuel and hydrate feed on line 1', why: 'Loss of draft: hot gas and dust would leak out', reset: 'Initiator clear; restart ID fan, then fuel/feed' },
  { id: 'IL-07', initiator: 'Conveyor pull-cord or belt sway', action: 'Stop the reclaim conveyor and upstream feed', why: 'Personnel safety, spillage', reset: 'Pull-cord reset locally; operator reset; restart conveyor' },
  { id: 'IL-08', initiator: 'Condensate conductivity AI-831 high-high (30 uS/cm)', action: 'Divert condensate from boiler feed to process', why: 'Caustic in boiler water damages boiler tubes', reset: 'Conductivity normal; operator reset' },
];
