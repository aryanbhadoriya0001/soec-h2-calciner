import type { AreaId } from './types';

/**
 * Process variables shown in the DCS, trends and panels. Ranges and alarm limits are ILLUSTRATIVE
 * teaching values [A] for a generic low-temperature Bayer refinery. They are not Utkal setpoints.
 */
export interface VarDef {
  id: string;
  /** Instrument tag (ISA-style, illustrative). */
  tag: string;
  label: string;
  unit: string;
  area: AreaId;
  /** 3D equipment tag the variable belongs to (for alarm beacons and panels). */
  equip: string;
  dec: number;
  range: [number, number];
  limits?: { LL?: number; L?: number; H?: number; HH?: number };
  /** Plain-language explanation of what the reading means. */
  desc: string;
  /** Recorded in the historian (trend-able). */
  trend?: boolean;
}

export const VARIABLES: VarDef[] = [
  // ---- 100 / 200 ----
  { id: 'stockpileDays', tag: 'WI-101', label: 'Bauxite stockpile cover', unit: 'd', area: '100', equip: '100-SP-01', dec: 1, range: [0, 20], limits: { L: 5, LL: 2 }, trend: true,
    desc: 'Days of mill feed held on the stockpile. It is a buffer against mine, conveyor or rain outages.' },
  { id: 'millFeed', tag: 'FI-201', label: 'Mill bauxite feed', unit: 't/h', area: '200', equip: '200-ML-01', dec: 0, range: [0, 900], trend: true,
    desc: 'Bauxite ground in the ball mills. The PDS level controller trims it to match digestion feed.' },
  { id: 'pdsLevel', tag: 'LIC-201', label: 'PDS tank level', unit: '%', area: '200', equip: '200-TK-01', dec: 1, range: [0, 100], limits: { LL: 10, L: 20, H: 85, HH: 92 }, trend: true,
    desc: 'Inventory in the pre-desilication tanks. Low: digestion pumps may lose suction. High: overflow and mill feed must be cut.' },
  { id: 'pdsTemp', tag: 'TIC-202', label: 'PDS slurry temperature', unit: 'degC', area: '200', equip: '200-TK-01', dec: 1, range: [80, 110], limits: { L: 92 }, trend: true,
    desc: 'Hotter slurry converts more reactive silica to DSP before digestion, so less scale forms in the heaters.' },
  { id: 'desil', tag: 'AI-203', label: 'Desilication (calc.)', unit: '%', area: '200', equip: '200-TK-01', dec: 1, range: [50, 100], limits: { L: 90 }, trend: true,
    desc: 'Calculated fraction of reactive silica converted in PDS. Lab-confirmed in a real plant.' },
  // ---- 300 ----
  { id: 'digFeed', tag: 'FIC-301', label: 'Digestion feed (indicated)', unit: 't/h', area: '300', equip: '300-HX-01', dec: 0, range: [0, 900], trend: true,
    desc: 'Bauxite feed as indicated by the slurry flowmeter and density meter. The liquor ratio controller uses this value.' },
  { id: 'digFeedTrue', tag: '(true)', label: 'Digestion feed (true, sim only)', unit: 't/h', area: '300', equip: '300-HX-01', dec: 0, range: [0, 900], trend: true,
    desc: 'The real feed inside the simulator. A real operator cannot see this directly; it is shown for teaching.' },
  { id: 'reconErr', tag: 'KI-301', label: 'Feed reconciliation error', unit: '%', area: '300', equip: '300-HX-01', dec: 1, range: [-30, 30], limits: { H: 5, L: -5 }, trend: true,
    desc: 'Difference between feed inferred from the alumina and mud balance and the meter reading. A persistent offset points to a meter fault.' },
  { id: 'liquorFlow', tag: 'FFIC-302', label: 'Spent liquor to digestion', unit: 'm3/h', area: '300', equip: '300-HX-01', dec: 0, range: [0, 4000], trend: true,
    desc: 'Ratio-controlled to the indicated bauxite feed (m3 liquor per t bauxite).' },
  { id: 'preheatT', tag: 'TI-303', label: 'Slurry after flash heaters', unit: 'degC', area: '300', equip: '300-HX-01', dec: 1, range: [70, 120], limits: { L: 100 }, trend: true,
    desc: 'Heat recovered from flash vapour. Falls as heater tubes scale.' },
  { id: 'fouling', tag: 'KI-304', label: 'Heater fouling index', unit: '%', area: '300', equip: '300-HX-01', dec: 0, range: [0, 100], limits: { H: 30, HH: 50 }, trend: true,
    desc: 'Loss of heater heat transfer relative to clean tubes. Above about 30 % descaling should be planned.' },
  { id: 'digTemp', tag: 'TI-305', label: 'Digestion temperature', unit: 'degC', area: '300', equip: '300-DG-01', dec: 1, range: [120, 170], limits: { L: 140, H: 152 }, trend: true,
    desc: 'Set by saturated live-steam pressure plus boiling-point elevation. Gibbsite dissolves fast at about 140-150 degC.' },
  { id: 'digPress', tag: 'PIC-306', label: 'Digester pressure', unit: 'bar(g)', area: '300', equip: '300-DG-01', dec: 2, range: [0, 5], limits: { L: 1.8, H: 4.0, HH: 4.4 }, trend: true,
    desc: 'Vapour pressure of the boiling slurry. HH trips the live steam (IL-01) before the PSV lifts.' },
  { id: 'liveSteam', tag: 'FI-307', label: 'Live steam to digestion', unit: 't/h', area: '300', equip: '300-HX-01', dec: 0, range: [0, 350], trend: true,
    desc: 'Steam for the last temperature rise after heat recovery. Rises when heaters foul.' },
  { id: 'acPreg', tag: 'AI-308', label: 'Pregnant liquor A/C', unit: '-', area: '300', equip: '300-DG-01', dec: 3, range: [0.3, 0.8], limits: { L: 0.66, H: 0.72 }, trend: true,
    desc: 'Alumina to caustic ratio after digestion. Higher means more product per m3, but too close to equilibrium risks reversion (loss) in clarification.' },
  { id: 'extraction', tag: 'KI-309', label: 'Extraction efficiency', unit: '%', area: '300', equip: '300-DG-01', dec: 1, range: [50, 100], limits: { L: 90 }, trend: true,
    desc: 'Fraction of available alumina dissolved. Unextracted alumina is lost with the red mud.' },
  { id: 'flashLevel', tag: 'LI-310', label: 'Flash tank level', unit: '%', area: '300', equip: '300-FT-01', dec: 0, range: [0, 100], limits: { H: 80, HH: 90 }, trend: true,
    desc: 'HH cuts digester feed (IL-02) to stop slurry carry-over into vapour lines.' },
  // ---- 400 / 420 / 450 ----
  { id: 'mudRate', tag: 'WI-401', label: 'Mud generated (dry)', unit: 't/h', area: '400', equip: '400-TH-01', dec: 0, range: [0, 500], trend: true,
    desc: 'Inert residue + DSP + unextracted alumina.' },
  { id: 'bedLevel', tag: 'LI-402', label: 'Decanter mud bed level', unit: '%', area: '400', equip: '400-TH-01', dec: 0, range: [0, 100], limits: { H: 75, HH: 90 }, trend: true,
    desc: 'Mud inventory in the decanters. A rising bed means underflow cannot keep up.' },
  { id: 'rakeTorque', tag: 'JI-403', label: 'Decanter rake torque', unit: '%', area: '400', equip: '400-TH-01', dec: 0, range: [0, 100], limits: { H: 70, HH: 85 }, trend: true,
    desc: 'HH raises the rake and increases underflow (IL-03) to protect the drive.' },
  { id: 'ofSolids', tag: 'AI-404', label: 'Decanter overflow solids', unit: 'mg/L', area: '400', equip: '400-TH-01', dec: 0, range: [0, 400], limits: { H: 150 }, trend: true,
    desc: 'Fine mud escaping with green liquor. Loads the security filters.' },
  { id: 'filtrate', tag: 'AI-421', label: 'Security filtrate solids', unit: 'mg/L', area: '420', equip: '420-FL-01', dec: 2, range: [0, 40], limits: { H: 5, HH: 15 }, trend: true,
    desc: 'Solids passing to precipitation. Every mg/L ends up as iron in the product.' },
  { id: 'filterDP', tag: 'PDI-422', label: 'Security filter dP', unit: 'kPa', area: '420', equip: '420-FL-01', dec: 0, range: [0, 300], limits: { L: 70, H: 220 }, trend: true,
    desc: 'High: cloth blinding. Low at normal flow: torn cloth or bypass.' },
  // ---- 500 / 550 ----
  { id: 'fillTemp', tag: 'TIC-501', label: 'Precipitation fill temperature', unit: 'degC', area: '500', equip: '500-PR-01', dec: 1, range: [50, 90], limits: { H: 74, HH: 78 }, trend: true,
    desc: 'Cooler liquor = more supersaturation (more yield) but slower kinetics and finer product.' },
  { id: 'acSpent', tag: 'AI-503', label: 'Spent liquor A/C', unit: '-', area: '500', equip: '500-PR-01', dec: 3, range: [0.25, 0.6], limits: { H: 0.4 }, trend: true,
    desc: 'A/C leaving precipitation. Lower = more alumina recovered.' },
  { id: 'yield', tag: 'KI-504', label: 'Precipitation yield', unit: 'kg/m3', area: '500', equip: '500-PR-01', dec: 1, range: [40, 95], limits: { L: 72, LL: 65 }, trend: true,
    desc: 'Al2O3 precipitated per m3 of pregnant liquor = C x (A/Cp - A/Cs).' },
  { id: 'agitators', tag: 'YI-505', label: 'Agitators running', unit: 'of 12', area: '500', equip: '500-PR-01', dec: 0, range: [0, 12], limits: { L: 11.5 }, trend: true,
    desc: 'Precipitators with agitators running and in service.' },
  { id: 'maxSettled', tag: 'KI-506', label: 'Worst-tank settled solids', unit: '%', area: '500', equip: '500-PR-01', dec: 0, range: [0, 100], limits: { H: 20, HH: 40 }, trend: true,
    desc: 'Solids settled in a tank whose agitator is stopped. Above about 40 % the agitator may not restart (sanding).' },
  { id: 'fines', tag: 'AI-551', label: 'Product fines (< 45 um)', unit: '%', area: '550', equip: '550-CY-01', dec: 1, range: [0, 30], limits: { H: 12 }, trend: true,
    desc: 'Fine hydrate gives dusty, weak alumina. Rises with low fill temperature (nucleation).' },
  { id: 'hydrateRate', tag: 'WI-552', label: 'Product hydrate', unit: 't/h', area: '550', equip: '550-FL-01', dec: 0, range: [0, 500], trend: true,
    desc: 'Al(OH)3 to calcination = 1.530 x Al2O3 equivalent.' },
  { id: 'hydInv', tag: 'LI-553', label: 'Hydrate storage level', unit: '%', area: '550', equip: '550-TK-01', dec: 0, range: [0, 100], limits: { L: 15, H: 85, HH: 95 }, trend: true,
    desc: 'Buffer between precipitation and calcination. Rises when a calciner line is down.' },
  // ---- 700 / 750 ----
  { id: 'calcFeed', tag: 'FI-701', label: 'Calciner output (Al2O3)', unit: 't/h', area: '700', equip: '700-CL-01', dec: 0, range: [0, 330], trend: true,
    desc: 'Calcined alumina produced by all running GSC lines.' },
  { id: 'calcTemp', tag: 'TIC-702', label: 'Calciner temperature', unit: 'degC', area: '700', equip: '700-CL-01', dec: 0, range: [200, 1200], limits: { L: 950, H: 1080 }, trend: true,
    desc: 'Controls LOI, alpha-alumina and surface area. Hotter = more fuel, less LOI, lower BET.' },
  { id: 'loi', tag: 'AI-703', label: 'Alumina LOI', unit: '%', area: '700', equip: '700-CL-01', dec: 2, range: [0, 3], limits: { H: 0.9 }, trend: true,
    desc: 'Loss on ignition (300-1000 degC): water still bound in the alumina.' },
  { id: 'alpha', tag: 'AI-704', label: 'Alpha-alumina', unit: '%', area: '700', equip: '700-CL-01', dec: 1, range: [0, 40], limits: { H: 12 }, trend: true,
    desc: 'Over-calcined fraction. Smelters want little: it dissolves slowly in the bath.' },
  { id: 'bet', tag: 'AI-705', label: 'Specific surface (BET)', unit: 'm2/g', area: '700', equip: '700-CL-01', dec: 0, range: [40, 100], limits: { L: 60 }, trend: true,
    desc: 'Smelter-grade alumina needs enough surface for HF dry scrubbing.' },
  { id: 'fe2o3', tag: 'AI-706', label: 'Product Fe2O3', unit: '%', area: '700', equip: '700-CL-01', dec: 4, range: [0, 0.04], limits: { H: 0.015 }, trend: true,
    desc: 'Iron impurity, mostly from mud that passed the security filters.' },
  { id: 'o2', tag: 'AI-707', label: 'Calciner flue O2', unit: '%', area: '700', equip: '700-CL-01', dec: 1, range: [0, 21], limits: { LL: 0.5, L: 1.2 }, trend: true,
    desc: 'LL trips fuel via the burner management system (IL-05).' },
  { id: 'fuelPerT', tag: 'KI-708', label: 'Calciner fuel', unit: 'GJ/t', area: '700', equip: '700-CL-01', dec: 2, range: [2, 4], trend: true,
    desc: 'Fuel energy per tonne alumina (LHV basis, illustrative).' },
  { id: 'siloLevel', tag: 'LI-751', label: 'Alumina silo level', unit: '%', area: '750', equip: '750-SI-01', dec: 0, range: [0, 100], limits: { L: 10, H: 90 }, trend: true,
    desc: 'Product storage before rail dispatch.' },
  // ---- 600 ----
  { id: 'evapSteam', tag: 'FIC-601', label: 'Live steam to evaporation', unit: 't/h', area: '600', equip: '600-EV-01', dec: 0, range: [0, 240], trend: true,
    desc: 'Steam to the first effect of the falling-film trains.' },
  { id: 'economy', tag: 'KI-602', label: 'Steam economy', unit: 't/t', area: '600', equip: '600-EV-01', dec: 2, range: [0, 5], limits: { L: 3.6 }, trend: true,
    desc: 'Water evaporated per tonne of live steam. Falls if the condenser loses vacuum.' },
  { id: 'evapWater', tag: 'FI-603', label: 'Water evaporated', unit: 't/h', area: '600', equip: '600-EV-01', dec: 0, range: [0, 1000], trend: true,
    desc: 'Water removed from spent liquor. Must equal wash water etc. coming in, or liquor inventory drifts.' },
  { id: 'liquorLevel', tag: 'LIC-610', label: 'Spent liquor storage level', unit: '%', area: '600', equip: '600-CD-01', dec: 1, range: [0, 100], limits: { LL: 15, L: 25, H: 80, HH: 90 }, trend: true,
    desc: 'Shows the plant water balance. Rising = more water in than evaporated.' },
  { id: 'caustic', tag: 'AIC-611', label: 'Caustic concentration C', unit: 'g/L', area: '600', equip: '600-CD-01', dec: 1, range: [180, 280], limits: { L: 215, H: 245 }, trend: true,
    desc: 'Caustic as Na2CO3 equivalent. Diluted by excess water, restored by evaporation and make-up.' },
  { id: 'naoh', tag: 'FIC-612', label: 'Caustic make-up (NaOH)', unit: 't/h', area: '870', equip: '870-TK-01', dec: 2, range: [0, 35], limits: { H: 20 }, trend: true,
    desc: 'Make-up replaces soda lost with DSP and residue. Equivalent 100 % NaOH.' },
  // ---- 810 / 820 / 830 ----
  { id: 'steamSupply', tag: 'FI-801', label: 'Steam generation', unit: 't/h', area: '810', equip: '810-BL-01', dec: 0, range: [0, 500], trend: true,
    desc: 'Total boiler steam (three boilers in the model).' },
  { id: 'headerP', tag: 'PI-802', label: 'Process steam header', unit: 'bar(g)', area: '810', equip: '810-BL-01', dec: 2, range: [0, 12], limits: { LL: 8, L: 9 }, trend: true,
    desc: 'Sags when users ask for more steam than the boilers make.' },
  { id: 'powerNet', tag: 'JI-803', label: 'Net power (gen - load)', unit: 'MW', area: '810', equip: '810-TG-01', dec: 1, range: [-60, 60], limits: { L: -5 }, trend: true,
    desc: 'Positive = export; negative = import from the grid.' },
  { id: 'cwFlow', tag: 'FIC-821', label: 'Cooling-water flow', unit: 'm3/h', area: '820', equip: '820-CT-01', dec: 0, range: [0, 16000], limits: { L: 9500 }, trend: true,
    desc: 'Pumped from the cooling-tower basins to precipitation coolers and evaporator condensers.' },
  { id: 'cwReturn', tag: 'TI-822', label: 'Cooling-water return', unit: 'degC', area: '820', equip: '820-CT-01', dec: 1, range: [30, 60], limits: { H: 44 }, trend: true,
    desc: 'High return temperature means the duty is beyond the water flow.' },
  { id: 'condCond', tag: 'AI-831', label: 'Condensate conductivity', unit: 'uS/cm', area: '810', equip: '810-BL-01', dec: 0, range: [0, 80], limits: { H: 15, HH: 30 }, trend: true,
    desc: 'Caustic leak into condensate. HH diverts condensate from the boilers (IL-08).' },
  // ---- plant KPIs ----
  { id: 'production', tag: 'KPI-01', label: 'Alumina production', unit: 't/h', area: '700', equip: '700-CL-01', dec: 0, range: [0, 330], limits: { L: 220 }, trend: true,
    desc: 'Smelter-grade alumina from calcination.' },
  { id: 'energyTotal', tag: 'KPI-02', label: 'Specific thermal energy', unit: 'GJ/t', area: '810', equip: '810-BL-01', dec: 2, range: [5, 14], trend: true,
    desc: 'Boiler fuel for steam + calciner fuel per t alumina (illustrative).' },
  { id: 'causticUse', tag: 'KPI-03', label: 'Caustic consumption', unit: 'kg NaOH/t', area: '870', equip: '870-TK-01', dec: 1, range: [0, 120], trend: true,
    desc: 'Soda lost per t alumina, expressed as 100 % NaOH.' },
  { id: 'waterPerT', tag: 'KPI-04', label: 'Fresh water use', unit: 'm3/t', area: '830', equip: '830-WT-01', dec: 2, range: [0, 5], trend: true,
    desc: 'Raw water drawn per t alumina (process + cooling tower + boiler make-up).' },
];

export const VAR_BY_ID: Record<string, VarDef> = Object.fromEntries(VARIABLES.map((v) => [v.id, v]));

export function fmt(id: string, value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '--';
  const d = VAR_BY_ID[id]?.dec ?? 1;
  return value.toFixed(d);
}

/** Operator controls (setpoints). Every range is illustrative [A]. */
export interface ControlDef {
  id: 'feedRate' | 'slurryTemp' | 'digPressure' | 'causticSP' | 'evapSteam' | 'fillTemp' | 'seed' | 'calcTemp' | 'cwFlow' | 'levelSP';
  tag: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  /** Variable that shows the controlled result. */
  pv: string;
  area: AreaId;
  explain: string;
  downstream: string[];
}

export const CONTROLS: ControlDef[] = [
  { id: 'feedRate', tag: 'FIC-301', label: 'Bauxite feed to digestion', unit: 't/h', min: 400, max: 900, step: 10, pv: 'digFeed', area: '300',
    explain: 'Sets throughput. Spent liquor follows by ratio control, so alumina extracted and mud made both scale with it.',
    downstream: ['Mill feed and PDS level', 'Live steam (more slurry to heat)', 'Mud load on decanters and filters', 'Hydrate and alumina production', 'Caustic make-up (more DSP)'] },
  { id: 'slurryTemp', tag: 'TIC-202', label: 'PDS slurry temperature', unit: 'degC', min: 85, max: 105, step: 0.5, pv: 'pdsTemp', area: '200',
    explain: 'Pre-desilication converts reactive silica to sodalite (DSP) before the heaters. Too cool: silica scales the heater tubes.',
    downstream: ['Desilication %', 'Heater fouling (hours to days)', 'Slurry temperature after flash heaters', 'Live steam demand'] },
  { id: 'digPressure', tag: 'PIC-306', label: 'Digester pressure', unit: 'bar(g)', min: 1.5, max: 4.6, step: 0.05, pv: 'digPress', area: '300',
    explain: 'Pressure sets the boiling temperature, hence digestion temperature (Tsat + BPE). Above 4.4 bar(g) IL-01 trips the live steam.',
    downstream: ['Digestion temperature', 'Equilibrium A/C and extraction', 'Live steam', 'Steam left for evaporation'] },
  { id: 'causticSP', tag: 'AIC-611', label: 'Caustic concentration SP', unit: 'g/L', min: 200, max: 260, step: 1, pv: 'caustic', area: '600',
    explain: 'Make-up controller adds caustic to hold C. C also changes when water is added or evaporated.',
    downstream: ['Caustic make-up rate', 'Precipitation yield (kg/m3 = C x dA/C)', 'Boiling-point elevation'] },
  { id: 'evapSteam', tag: 'FIC-601', label: 'Evaporator live steam', unit: 't/h', min: 0, max: 225, step: 1, pv: 'evapSteam', area: '600',
    explain: 'Removes water that enters with wash water and bauxite. Too little: liquor level rises and C falls. Limited by steam left after digestion.',
    downstream: ['Water evaporated', 'Liquor storage level', 'Caustic concentration', 'Condenser cooling duty', 'Boiler load'] },
  { id: 'fillTemp', tag: 'TIC-501', label: 'Precipitation fill temperature', unit: 'degC', min: 55, max: 85, step: 0.5, pv: 'fillTemp', area: '500',
    explain: 'Lower temperature = higher supersaturation but slower growth and more nucleation (fines). The model has a yield optimum near 60 degC.',
    downstream: ['Spent A/C and yield', 'Product fines', 'Cooling-water duty', 'Hydrate production'] },
  { id: 'seed', tag: 'FIC-502', label: 'Seed charge', unit: 'g/L', min: 200, max: 650, step: 10, pv: 'yield', area: '500',
    explain: 'Seed surface is where alumina grows. More seed = faster precipitation, but a larger seed recycle loop.',
    downstream: ['Yield', 'Fines', 'Spent A/C'] },
  { id: 'calcTemp', tag: 'TIC-702', label: 'Calciner temperature', unit: 'degC', min: 900, max: 1150, step: 5, pv: 'calcTemp', area: '700',
    explain: 'Drives off bound water (2Al(OH)3 -> Al2O3 + 3H2O). Hotter lowers LOI but raises alpha-alumina and fuel.',
    downstream: ['LOI', 'Alpha-alumina', 'BET surface', 'Fuel per tonne'] },
  { id: 'cwFlow', tag: 'FIC-821', label: 'Cooling-water flow', unit: 'm3/h', min: 4000, max: 15000, step: 100, pv: 'cwFlow', area: '820',
    explain: 'Removes heat from precipitation coolers and evaporator condensers. Too little: fill temperature rises and condensers lose vacuum.',
    downstream: ['Fill temperature', 'Yield', 'Evaporator economy', 'CW return temperature'] },
  { id: 'levelSP', tag: 'LIC-610', label: 'Liquor level SP (evap AUTO)', unit: '%', min: 30, max: 70, step: 1, pv: 'liquorLevel', area: '600',
    explain: 'Only used when evaporation is in AUTO: steam is adjusted to hold liquor inventory.',
    downstream: ['Evaporator steam', 'Caustic concentration'] },
];
