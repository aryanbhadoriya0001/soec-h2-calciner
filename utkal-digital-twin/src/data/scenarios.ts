import type { FaultId, SimCommand } from '../sim/types';
import type { AreaId } from './types';

/**
 * Troubleshooting scenarios for training. They show cause and effect in a SIMULATED plant.
 * The "response principles" are generic engineering principles for discussion with a supervisor.
 * They are NOT operating instructions for Utkal or any real plant: real responses follow the
 * site's approved SOPs, permits and the shift in-charge.
 */
export interface Scenario {
  id: string;
  title: string;
  fault: FaultId;
  area: AreaId;
  /** 3D equipment tags to highlight. */
  equipment: string[];
  summary: string;
  /** Variables to watch (ids from variables.ts). */
  watch: string[];
  /** Alarm ids expected within `expectWithinH` sim hours (used by tests). */
  expectAlarm: string;
  expectWithinH: number;
  whatYouSee: string[];
  rootCauses: string[];
  investigate: string[];
  principles: string[];
  /** Simulated recovery actions; each runs commands in the simulator. */
  actions: { label: string; commands: SimCommand[]; note?: string }[];
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'SC-01', title: 'Digestion feed pump failure', fault: 'pumpTrip', area: '300',
    equipment: ['300-HX-01', '300-DG-01', '200-TK-01'],
    summary: 'The motor of slurry pump 300-PU-01A trips. One of three digestion circuits loses feed.',
    watch: ['digFeed', 'liquorFlow', 'pdsLevel', 'production', 'liveSteam', 'hydInv'],
    expectAlarm: 'production.L', expectWithinH: 8,
    whatYouSee: [
      'Indicated digestion feed falls to about 2/3 because the remaining circuits are at their hydraulic limit.',
      'Spent liquor flow falls with it (ratio control).',
      'PDS level rises because the mills keep grinding until the level controller cuts them back.',
      'Hydrate and alumina production fall a few hours later (precipitation hold-up delays it).',
    ],
    rootCauses: ['Motor overload or winding fault', 'Pump seal failure or high vibration trip', 'Suction blockage (scale, tramp material) giving low flow trip', 'Electrical supply or MCC fault'],
    investigate: ['Check the trip reason on the MCC / DCS motor faceplate', 'Discharge pressure and motor current trend before the trip', 'Suction strainer and line condition', 'Vibration and bearing temperature history'],
    principles: ['Make the area safe before anyone approaches a hot slurry pump (isolation, permit)', 'Start the installed standby only through the approved line-up', 'Reduce feed to what the remaining circuits can take rather than overloading them', 'Record the event and agree the repair with maintenance'],
    actions: [
      { label: 'Start installed standby pump 300-PU-01S', commands: [{ type: 'setEquip', key: '300-PU-01S', on: true }] },
      { label: 'Simulated repair: clear motor fault', commands: [{ type: 'clearFault', id: 'pumpTrip' }] },
      { label: 'Restart 300-PU-01A, then stop standby', commands: [{ type: 'setEquip', key: '300-PU-01A', on: true }, { type: 'setEquip', key: '300-PU-01S', on: false }] },
    ],
  },
  {
    id: 'SC-02', title: 'Blocked pipeline: decanter underflow', fault: 'udBlock', area: '400',
    equipment: ['400-TH-01', '400-WS-01'],
    summary: 'Scale builds up in the decanter underflow line. Mud cannot leave as fast as it arrives.',
    watch: ['bedLevel', 'rakeTorque', 'ofSolids', 'filtrate', 'mudRate'],
    expectAlarm: 'bedLevel.H', expectWithinH: 12,
    whatYouSee: ['Mud bed level rises steadily', 'Rake torque follows the bed', 'Overflow solids rise once the bed approaches the feedwell', 'At HH torque IL-03 raises the rake and boosts underflow'],
    rootCauses: ['Scale (DSP, calcium compounds) in the underflow line', 'Underflow pump wear, lower capacity', 'Over-thick underflow (flocculant overdose)', 'Valve partly closed or failed'],
    investigate: ['Underflow density and flow trends', 'Pump discharge pressure vs speed', 'Line dP or a gamma scan of the line for scale', 'Flocculant dose history'],
    principles: ['Never let a bed bog the rake: act on rising torque early', 'Change over to the standby underflow line / pump if installed', 'Flushing and descaling under permit with the line isolated', 'Reduce feed if the bed cannot be held'],
    actions: [
      { label: 'Reduce bauxite feed to 600 t/h', commands: [{ type: 'setInput', id: 'feedRate', value: 600 }] },
      { label: 'Simulated repair: line descaled', commands: [{ type: 'clearFault', id: 'udBlock' }] },
      { label: 'Reset IL-03 (if tripped and torque normal)', commands: [{ type: 'resetInterlock', id: 'IL-03' }] },
    ],
  },
  {
    id: 'SC-03', title: 'Heat exchanger fouling (digestion heaters)', fault: 'hxFoul', area: '300',
    equipment: ['300-HX-01', '200-TK-01'],
    summary: 'DSP scale grows on heater tubes. Less flash-vapour heat is recovered, so live steam must make it up.',
    watch: ['fouling', 'preheatT', 'liveSteam', 'evapSteam', 'liquorLevel', 'energyTotal'],
    expectAlarm: 'fouling.H', expectWithinH: 8,
    whatYouSee: ['Slurry temperature after the heaters falls', 'Live steam to digestion rises', 'Less steam is left for evaporation, so liquor level starts to rise', 'Specific energy (GJ/t) rises'],
    rootCauses: ['Poor pre-desilication (low PDS temperature or hold-up)', 'High reactive silica bauxite', 'Long time since the last descale', 'Low velocity in tubes'],
    investigate: ['Heater outlet temperatures per set (find the worst)', 'PDS temperature and residence time', 'Bauxite reactive silica assays', 'Heat-transfer coefficient trend'],
    principles: ['Descaling is planned, one heater set at a time, with the set isolated and drained', 'Fix the cause (desilication) not only the symptom', 'Watch the site steam balance when digestion takes more steam'],
    actions: [
      { label: 'Raise PDS temperature to 102 degC', commands: [{ type: 'setInput', id: 'slurryTemp', value: 102 }] },
      { label: 'Start heater descaling (simulated 6 h)', commands: [{ type: 'descale' }] },
    ],
  },
  {
    id: 'SC-04', title: 'Low steam supply (boiler trip)', fault: 'boilerTrip', area: '810',
    equipment: ['810-BL-01', '810-TG-01', '600-EV-01', '300-HX-01'],
    summary: 'One of three boilers trips. Steam demand is now larger than supply.',
    watch: ['steamSupply', 'headerP', 'liveSteam', 'evapSteam', 'liquorLevel', 'caustic', 'powerNet'],
    expectAlarm: 'headerP.L', expectWithinH: 1,
    whatYouSee: ['Header pressure sags', 'Digestion keeps its steam (priority); evaporation gets what is left', 'Liquor level rises and caustic concentration falls over hours', 'Power generation falls'],
    rootCauses: ['Flame failure / fuel feed problem', 'Drum level trip', 'ID/FD fan trip', 'Feedwater pump failure'],
    investigate: ['Boiler first-out alarm', 'Drum level and feedwater trends', 'Coal feeder and mill status', 'Fan currents'],
    principles: ['Shed steam users by an agreed priority list', 'Protect digestion temperature (extraction) before evaporation', 'Do not rush a boiler restart; follow the purge sequence', 'Plan the water balance: evaporation lost now must be recovered later'],
    actions: [
      { label: 'Cut evaporator steam SP to 50 t/h (match supply)', commands: [{ type: 'setInput', id: 'evapSteam', value: 50 }] },
      { label: 'Simulated repair: boiler ready', commands: [{ type: 'clearFault', id: 'boilerTrip' }] },
      { label: 'Restart boiler 810-BL-01B and restore evap steam', commands: [{ type: 'setEquip', key: '810-BL-01B', on: true }, { type: 'setInput', id: 'evapSteam', value: 137 }] },
    ],
  },
  {
    id: 'SC-05', title: 'High tank level (water balance upset)', fault: 'washValve', area: '600',
    equipment: ['600-CD-01', '400-WS-01', '600-EV-01'],
    summary: 'The wash-water valve fails open. Extra water enters the liquor circuit.',
    watch: ['liquorLevel', 'caustic', 'evapSteam', 'naoh', 'yield'],
    expectAlarm: 'liquorLevel.H', expectWithinH: 24,
    whatYouSee: ['Liquor storage level rises', 'Caustic concentration falls (dilution)', 'Make-up controller adds caustic to hold C', 'Lower C lowers yield per m3'],
    rootCauses: ['Control valve failed open (positioner, air supply)', 'Rain water entering the circuit', 'Too little evaporation for the water entering', 'Steam leaks / hoses left running'],
    investigate: ['Wash-water flow vs valve output', 'Evaporation rate vs plan', 'Site rainfall and sump pumping', 'Liquor inventory tank by tank'],
    principles: ['Find and stop the water source first', 'Increase evaporation within steam limits', 'Do not overfill tanks: they hold hot caustic', 'Review the plant water balance daily'],
    actions: [
      { label: 'Put evaporation in AUTO on liquor level', commands: [{ type: 'setMode', loop: 'evap', mode: 'AUTO' }] },
      { label: 'Simulated repair: valve fixed', commands: [{ type: 'clearFault', id: 'washValve' }] },
    ],
  },
  {
    id: 'SC-06', title: 'Flowmeter malfunction (reads low)', fault: 'ftBias', area: '300',
    equipment: ['300-HX-01', '300-DG-01', '400-TH-01'],
    summary: 'The digestion slurry flowmeter drifts 18 % low. The controller "corrects" by feeding more bauxite than shown.',
    watch: ['digFeed', 'digFeedTrue', 'reconErr', 'extraction', 'pdsLevel', 'mudRate', 'bedLevel'],
    expectAlarm: 'reconErr.H', expectWithinH: 1,
    whatYouSee: ['Indicated feed stays at setpoint', 'PDS level falls and mill feed rises: more bauxite is leaving than shown', 'Extraction efficiency falls because liquor is now short for the real feed', 'Mud rate and decanter bed rise'],
    rootCauses: ['Magnetic flowmeter electrode scaling', 'Density meter drift (mass flow = volume x density)', 'Wrong calibration factor after maintenance', 'Air or vapour in the meter'],
    investigate: ['Compare with an independent balance (PDS level change, mill feed weighers, mud production)', 'Check calibration records', 'Inspect electrodes when the line is available', 'Cross-check density with a manual sample'],
    principles: ['Trust balances over single instruments', 'If a meter is suspect, control on an alternative measurement', 'Raise a maintenance notification; do not just bias the reading', 'Watch extraction losses: they are money in the mud'],
    actions: [
      { label: 'Reduce feed SP to 600 t/h until verified', commands: [{ type: 'setInput', id: 'feedRate', value: 600 }] },
      { label: 'Simulated repair: meter recalibrated', commands: [{ type: 'clearFault', id: 'ftBias' }] },
    ],
  },
  {
    id: 'SC-07', title: 'Cooling-water failure (pump trip)', fault: 'cwPumpTrip', area: '820',
    equipment: ['820-CT-01', '500-HX-06', '600-EV-01'],
    summary: 'One of three cooling-water pumps trips. The remaining flow cannot carry the full heat load.',
    watch: ['cwFlow', 'cwReturn', 'fillTemp', 'yield', 'economy', 'evapWater'],
    expectAlarm: 'cwFlow.L', expectWithinH: 0.5,
    whatYouSee: ['CW flow falls', 'Return temperature rises', 'Fill temperature climbs, yield falls', 'Evaporator condensers lose vacuum: steam economy falls'],
    rootCauses: ['Pump motor trip', 'Low basin level (make-up failure)', 'Strainer blockage', 'Cooling-tower fan trip (high supply temperature)'],
    investigate: ['Pump trip cause', 'Basin level and make-up', 'Supply / return temperatures by user', 'Fan status'],
    principles: ['Start standby pumps first', 'Reduce heat load where it does least harm', 'Watch precipitation temperature: product quality changes', 'Keep condensers under vacuum to protect evaporation'],
    actions: [
      { label: 'Reduce evaporation steam to 100 t/h', commands: [{ type: 'setInput', id: 'evapSteam', value: 100 }] },
      { label: 'Simulated repair: pump ready', commands: [{ type: 'clearFault', id: 'cwPumpTrip' }] },
      { label: 'Restart 820-PU-01B', commands: [{ type: 'setEquip', key: '820-PU-01B', on: true }, { type: 'setInput', id: 'evapSteam', value: 137 }] },
    ],
  },
  {
    id: 'SC-08', title: 'Precipitator agitator failure', fault: 'agitTrip', area: '500',
    equipment: ['500-PR-01'],
    summary: 'The agitator gearbox of precipitator 7 trips. Solids start to settle.',
    watch: ['agitators', 'maxSettled', 'yield', 'acSpent'],
    expectAlarm: 'agitators.L', expectWithinH: 0.2,
    whatYouSee: ['Agitators running drops to 11', 'Settled solids rise in tank 7', 'After 10 min IL-04 stops feed to tank 7', 'If solids settle above about 40 % the agitator cannot be restarted (sanded tank)'],
    rootCauses: ['Gearbox or bearing failure', 'Motor or power-supply trip', 'High torque from scale lumps on the floor', 'Lubrication failure'],
    investigate: ['Trip cause and motor current before trip', 'Gearbox oil and vibration records', 'How long the agitator has been stopped', 'Tank solids profile'],
    principles: ['Time matters: restart quickly or empty the tank before solids set', 'Isolate feed to the tank (IL-04 does this)', 'Never enter or open a tank without the permit and isolation', 'Plan recovery with maintenance: lancing or draining a sanded tank is a major job'],
    actions: [
      { label: 'Simulated repair: gearbox reset', commands: [{ type: 'clearFault', id: 'agitTrip' }] },
      { label: 'Restart agitator 500-AG-07', commands: [{ type: 'setEquip', key: '500-AG-07', on: true }] },
      { label: 'Reset IL-04 (returns tank 7 to service)', commands: [{ type: 'resetInterlock', id: 'IL-04' }] },
    ],
  },
  {
    id: 'SC-09', title: 'Security filter deterioration', fault: 'filterTear', area: '420',
    equipment: ['420-FL-01', '700-CL-01'],
    summary: 'The cloth of security filter A tears. Fine red mud passes into the green liquor.',
    watch: ['filtrate', 'filterDP', 'fe2o3'],
    expectAlarm: 'filtrate.H', expectWithinH: 2,
    whatYouSee: ['Filter A dP falls (less resistance through the tear)', 'Filtrate solids rise', 'Fe2O3 in the product rises a few hours later'],
    rootCauses: ['Cloth worn out (age, acid-cleaning cycles)', 'Cloth damaged at installation', 'Pressure surges', 'Filter aid (lime / TCA) dosing problem'],
    investigate: ['Filtrate turbidity per filter (find which one)', 'dP per filter at the same flow', 'Cloth change history', 'Filter aid dosing'],
    principles: ['Isolate the suspect filter and use the standby', 'Contaminated liquor already downstream cannot be recovered: act fast', 'Cloth change under permit with the filter drained', 'Report product quality risk to the shift in-charge'],
    actions: [
      { label: 'Start standby filter 420-FL-01D', commands: [{ type: 'setEquip', key: '420-FL-01D', on: true }] },
      { label: 'Stop filter 420-FL-01A', commands: [{ type: 'setEquip', key: '420-FL-01A', on: false }] },
      { label: 'Simulated repair: cloth replaced', commands: [{ type: 'clearFault', id: 'filterTear' }] },
    ],
  },
];
