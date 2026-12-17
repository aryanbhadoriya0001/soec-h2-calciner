/**
 * Learning content per process area. Generic Bayer-process engineering [L] written for a graduate
 * engineer trainee. Live calculations use the SIMULATED values (illustrative [A]); they teach the
 * method, not the real plant numbers. Not site procedures.
 */
import { tsat } from '../sim/thermo';

type V = Record<string, number>;

export interface Calc { title: string; formula: string; compute: (v: V) => string }
export interface Question { q: string; options: string[]; answer: number; explain: string }
export interface Lesson {
  id: string;
  title: string;
  areas: string[];
  equipment: string[];
  what: string;
  why: string;
  how: string;
  where: string;
  inOut: string;
  failure: string;
  watch: { process: string; mechanical: string; instrument: string };
  calcs: Calc[];
  questions: Question[];
}

const f = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '--');

export const LESSONS: Lesson[] = [
  {
    id: 'bauxite', title: 'Bauxite handling and grinding', areas: ['100', '200'], equipment: ['100-CV-02', '100-SP-01', '200-ML-01', '200-TK-01'],
    what: 'Overland conveyor, stacker-reclaimer stockpile, ball mills grinding bauxite in spent liquor, and pre-desilication (PDS) tanks.',
    why: 'Digestion needs a steady, blended, finely ground feed. Grinding opens the gibbsite to caustic. PDS removes reactive silica before it can scale the heaters.',
    how: 'Bauxite is stacked in layers (chevron) and reclaimed across the face to blend it. Mills grind it wet with liquor to a slurry. In PDS tanks held near 100 degC for several hours, kaolinite dissolves and re-precipitates as sodalite (DSP) on existing solids.',
    where: 'Red side, west of digestion. Bauxite arrives from the mine by the overland conveyor (public: about 18 km, P07).',
    inOut: 'In: bauxite, spent liquor. Out: ground, desilicated slurry to digestion.',
    failure: 'Conveyor stop: refinery lives on stockpile days. Mill trip: PDS level falls. Cold PDS: silica passes to the heaters and scales them.',
    watch: { process: 'Stockpile cover, blend quality (available alumina, reactive silica), PDS temperature and hold-up.', mechanical: 'Mill liners and grinding media, gearbox, conveyor belt and idlers.', instrument: 'Belt scales, slurry density, PDS level and temperature.' },
    calcs: [
      { title: 'Stockpile cover', formula: 'days = stockpile (t) / (mill feed (t/h) x 24)', compute: (v) => `${f(v.stockpile, 0)} / (${f(v.millFeed, 0)} x 24) = ${f(v.stockpileDays)} d` },
      { title: 'PDS hold-up time', formula: 'tau = PDS inventory / feed = level% x 6300 t / F', compute: (v) => `${f(v.pdsLevel)} % x 6300 / ${f(v.digFeedTrue, 0)} = ${f((v.pdsLevel / 100) * 6300 / v.digFeedTrue)} h` },
      { title: 'DSP soda loss', formula: 'Na2CO3 lost (t/h) = 1.03 x reactive SiO2 (1.5 % x F)', compute: (v) => `1.03 x 0.015 x ${f(v.digFeedTrue, 0)} = ${f(1.03 * 0.015 * v.digFeedTrue, 2)} t/h Na2CO3` },
    ],
    questions: [
      { q: 'Why is reactive silica removed BEFORE digestion rather than after?', options: ['It improves grinding', 'So DSP forms on bauxite solids in PDS instead of as hard scale on heater tubes', 'Silica is valuable', 'To raise A/C'], answer: 1, explain: 'Desilication product forms wherever silica becomes supersaturated. Making it happen in PDS, on solids that leave with the mud, protects heat-transfer surfaces.' },
      { q: 'The PDS level falls while indicated digestion feed is constant. Most likely:', options: ['Mill overfeeding', 'True feed is higher than indicated, or mills are short of feed', 'Digestion temperature too high', 'Evaporation too high'], answer: 1, explain: 'A level is an integrator of in minus out. If out (true feed) exceeds in (mill output), level falls. Try scenario SC-06.' },
    ],
  },
  {
    id: 'digestion', title: 'Digestion and heat recovery', areas: ['300'], equipment: ['300-HX-01', '300-DG-01', '300-FT-01'],
    what: 'Slurry heated by flash-vapour heaters then live steam, held in digesters at about 140-150 degC, then flashed down to atmospheric pressure.',
    why: 'Gibbsite dissolves in hot caustic: Al(OH)3 + NaOH -> NaAl(OH)4. Low-temperature digestion is enough for gibbsite bauxite and saves energy.',
    how: 'The digestion temperature is the saturation temperature of the boiling slurry at the vessel pressure plus the boiling-point elevation of the liquor. Flash tanks drop the pressure in stages; the vapour heats incoming slurry, recovering most of the heat.',
    where: 'Red side. Public: three low-temperature digestion circuits (P05).',
    inOut: 'In: desilicated slurry, spent liquor, live steam. Out: digested slurry (pregnant liquor + mud), condensate, flash vapour.',
    failure: 'Steam short: temperature and extraction fall. Heater scale: live steam rises. Over-pressure: IL-01 trips steam; PSVs protect the vessel.',
    watch: { process: 'Digestion temperature, A/C of pregnant liquor vs equilibrium, extraction, steam per tonne.', mechanical: 'Heater tube scale and erosion, flash-tank wear, valve trim, pressure-vessel inspection.', instrument: 'Digester PT and TT, slurry flow and density, A/C analyser or lab.' },
    calcs: [
      { title: 'Digestion temperature from pressure', formula: 'T = Tsat(P + 1.013 bar) + BPE, BPE = 0.03 x C', compute: (v) => `Tsat(${f(v.digPress, 2)} + 1.013) + 0.03 x ${f(v.caustic, 0)} = ${f(tsat(v.digPress + 1.013))} + ${f(0.03 * v.caustic)} = ${f(tsat(v.digPress + 1.013) + 0.03 * v.caustic)} degC` },
      { title: 'Alumina dissolved', formula: 'Al2O3 (t/h) = (A/Cp - A/Cs) x Q x C / 1000', compute: (v) => `(${f(v.acPreg, 3)} - ${f(v.acSpent, 3)}) x ${f(v.liquorFlow, 0)} x ${f(v.caustic, 0)} / 1000 = ${f(v.extracted, 0)} t/h` },
      { title: 'Live steam', formula: 'S = 5.96 t/h/K x (Q/3066) x (T_dig - T_after heaters) + losses', compute: (v) => `5.96 x ${f(v.liquorFlow / 3066, 2)} x (${f(v.digTempSP)} - ${f(v.preheatT)}) + 10 = ${f(v.digSteamNeed, 0)} t/h (supplied ${f(v.liveSteam, 0)})` },
    ],
    questions: [
      { q: 'You raise digester pressure from 2.4 to 3.0 bar(g). What happens first?', options: ['Yield in precipitation rises at once', 'Digestion temperature and live steam rise', 'Mud bed falls', 'Caustic falls'], answer: 1, explain: 'Pressure fixes the boiling temperature. More temperature needs more steam. Extraction improves only if A/C was limited by equilibrium.' },
      { q: 'Why is the pregnant A/C kept below equilibrium?', options: ['To save caustic', 'To avoid reversion: alumina precipitating in clarification and being lost with mud', 'To lower pressure', 'Because of the flowmeter'], answer: 1, explain: 'Close to equilibrium, cooling in flash and decanters can make gibbsite precipitate early ("autoprecipitation" / reversion).' },
    ],
  },
  {
    id: 'clarification', title: 'Clarification, washing and security filtration', areas: ['400', '420', '450'], equipment: ['400-TH-01', '400-WS-01', '420-FL-01', '450-FP-01'],
    what: 'Decanters (thickeners) separate red mud from pregnant liquor; counter-current washers recover soda from the mud; pressure filters polish the liquor; filter presses dewater the mud.',
    why: 'Every particle of mud in the liquor becomes iron in the product. Every m3 of liquor in the mud is lost caustic and alumina.',
    how: 'Flocculant binds fine mud into fast-settling flocs. The mud bed compacts and is raked to the underflow cone. Wash water flows counter-current to mud through the washer train, so the cleanest water meets the leanest mud.',
    where: 'Red side. Security filtration is the red/white boundary. Public: red-mud filtration to about 78-79 % solids and dry stacking (P15).',
    inOut: 'In: digested slurry, flocculant, wash water. Out: green (pregnant) liquor, washed mud cake, weak wash liquor.',
    failure: 'Underflow blockage: bed rises, rake torque rises, overflow turns dirty. Filter cloth tear: iron to product.',
    watch: { process: 'Overflow clarity, underflow density, soda loss in residue, filtrate solids.', mechanical: 'Rake drive torque, underflow pumps, filter cloths and plates.', instrument: 'Bed level (interface), torque, turbidity, filter dP.' },
    calcs: [
      { title: 'Mud generated', formula: 'mud = 0.40 F (inerts) + (avail - extracted) + DSP (2.6 x 1.5 % F)', compute: (v) => `0.40 x ${f(v.digFeedTrue, 0)} + ${f(v.alBalanceToMud, 0)} + ${f(0.039 * v.digFeedTrue, 0)} = ${f(v.mudRate, 0)} t/h dry` },
      { title: 'Water leaving with cake', formula: 'cake water = mud x (1 - s)/s, s = 0.785', compute: (v) => `${f(v.mudOut, 0)} x 0.274 = ${f(v.cakeWater, 0)} t/h` },
      { title: 'Iron carried to product', formula: 'Fe2O3 (%) ~ 0.008 + 0.0005 x filtrate solids (mg/L)  [illustrative]', compute: (v) => `0.008 + 0.0005 x ${f(v.filtrate, 2)} = ${f(0.008 + 0.0005 * v.filtrate, 4)} % (lagged: ${f(v.fe2o3, 4)})` },
    ],
    questions: [
      { q: 'Rake torque is rising slowly and overflow solids are normal. Best first check?', options: ['Calciner temperature', 'Underflow rate and density vs plan: is mud leaving as fast as it arrives?', 'Seed charge', 'Boiler O2'], answer: 1, explain: 'Torque follows bed inventory. A mass balance on mud (in vs underflow) shows whether the bed is growing. See SC-02.' },
      { q: 'Why counter-current washing?', options: ['It is cheaper to build', 'It recovers more soda for the same water, because cleanest water meets cleanest mud', 'To heat the mud', 'To add flocculant'], answer: 1, explain: 'Like a multistage extraction, counter-current flow maximises the concentration difference at each stage.' },
    ],
  },
  {
    id: 'precipitation', title: 'Precipitation and classification', areas: ['500', '550'], equipment: ['500-PR-01', '500-HX-06', '550-CY-01', '550-FL-01'],
    what: 'Cooled green liquor is seeded with recycled hydrate in a train of large agitated tanks. Gibbsite grows on the seed over about a day. Hydrocyclones split product from seed.',
    why: 'This is where the alumina is actually recovered: NaAl(OH)4 -> Al(OH)3 + NaOH. Yield per m3 sets the liquor flow needed for a given production.',
    how: 'Supersaturation (A/C above equilibrium) drives growth. Cooling raises supersaturation but slows kinetics; seed area speeds it. Too cold or too supersaturated: new nuclei form (fines).',
    where: 'White side. Coarse product goes to calcination; fine seed back to the train.',
    inOut: 'In: green liquor, seed, cooling water. Out: hydrate slurry, spent liquor (to evaporation and digestion).',
    failure: 'Agitator stop: solids settle and can set solid (sanding). Cooling loss: warmer fill, lower yield. Fines event: weak, dusty alumina.',
    watch: { process: 'Fill temperature, A/C profile down the train, yield, particle size (fines).', mechanical: 'Agitator gearboxes, draft tubes, scale on walls and coolers.', instrument: 'Tank temperatures, agitator current/torque, A/C analyser, PSD (laser) in lab.' },
    calcs: [
      { title: 'Yield', formula: 'Y (kg/m3) = C x (A/Cp - A/Cs)', compute: (v) => `${f(v.caustic, 0)} x (${f(v.acPreg, 3)} - ${f(v.acSpent, 3)}) = ${f(v.yield)} kg/m3` },
      { title: 'Hydrate production', formula: 'Al(OH)3 (t/h) = 1.530 x Y x Q / 1000', compute: (v) => `1.530 x ${f(v.yield)} x ${f(v.liquorFlow, 0)} / 1000 = ${f(1.53 * v.yield * v.liquorFlow / 1000, 0)} t/h (lagged ${f(v.hydrateRate, 0)})` },
      { title: 'Supersaturation', formula: 'sigma = A/Cp - A/C* (equilibrium at mean train temperature)', compute: (v) => `${f(v.acPreg, 3)} - ${f(v.precipEq, 3)} = ${f(v.supersat, 3)}` },
    ],
    questions: [
      { q: 'Lowering fill temperature from 70 to 60 degC in this model:', options: ['Always lowers yield', 'Raises yield slightly but makes the product finer', 'Has no effect', 'Stops precipitation'], answer: 1, explain: 'More supersaturation outweighs slower kinetics down to about 60 degC here; nucleation increases fines. Try it with the TIC-501 control.' },
      { q: 'An agitator has been stopped for 2 hours. Why is restarting not trivial?', options: ['Motor too hot', 'Settled solids load the agitator; above a limit it will trip on overload (sanded tank)', 'Interlock never resets', 'Liquor freezes'], answer: 1, explain: 'Hydrate settles fast. Plants act within minutes. See SC-08 and IL-04.' },
    ],
  },
  {
    id: 'evaporation', title: 'Multiple-effect evaporation and the liquor balance', areas: ['600', '850', '870'], equipment: ['600-EV-01', '600-CD-01', '870-TK-01'],
    what: 'Falling-film evaporators in series remove water from spent liquor. Steam heats effect 1; each effect\'s vapour heats the next at lower pressure.',
    why: 'Wash water, bauxite moisture and make-up add water every hour. If it is not evaporated, liquor dilutes, tanks fill and yield per m3 falls.',
    how: 'Economy (t water per t steam) rises roughly with the number of effects (about 0.85 per effect). The last effect\'s vapour is condensed with cooling water under vacuum.',
    where: 'Close to digestion. Public: GEA falling-film evaporators (P12).',
    inOut: 'In: spent liquor, live steam, cooling water. Out: strong liquor, process condensate (reused as wash water), steam condensate.',
    failure: 'Steam short or condenser vacuum loss: water piles up (tank levels rise, C falls). Caustic in condensate: boiler damage risk (IL-08).',
    watch: { process: 'Water evaporated vs water in, liquor inventory, C, economy.', mechanical: 'Tube scaling, distributor plates, vacuum system, pumps.', instrument: 'Effect pressures and temperatures, condensate conductivity, liquor density.' },
    calcs: [
      { title: 'Water evaporated', formula: 'W = steam x economy', compute: (v) => `${f(v.evapSteam, 0)} x ${f(v.economy, 2)} = ${f(v.evapWater, 0)} t/h` },
      { title: 'Liquor inventory change', formula: 'dV/dt = water in - water out', compute: (v) => `${f(v.wIn, 0)} - ${f(v.wOut, 0)} = ${f(v.wIn - v.wOut, 1)} m3/h  (${f((100 * (v.wIn - v.wOut)) / 20000, 2)} % level per h)` },
      { title: 'Evaporator steam to balance water', formula: 'S* = (water in - cake/hydrate water) / economy', compute: (v) => `(${f(v.wIn, 0)} - ${f(v.cakeWater + v.hydrateWater, 0)}) / ${f(v.economy, 2)} = ${f((v.wIn - v.cakeWater - v.hydrateWater) / v.economy, 0)} t/h` },
    ],
    questions: [
      { q: 'A boiler trips and evaporation steam is cut. What do you expect over the next day?', options: ['Liquor level falls', 'Liquor level rises and caustic concentration falls', 'Digestion temperature rises', 'Nothing'], answer: 1, explain: 'Water keeps entering but less leaves. See SC-04.' },
      { q: 'Why does a 5-effect evaporator use much less steam than a single effect?', options: ['Higher temperature', 'Each tonne of steam evaporates about 0.85 t in every effect in turn', 'It uses electricity', 'Larger tubes'], answer: 1, explain: 'Latent heat is reused: vapour from effect n heats effect n+1 at lower pressure.' },
    ],
  },
  {
    id: 'calcination', title: 'Calcination and product quality', areas: ['700', '750'], equipment: ['700-CL-01', '700-EP-01', '750-SI-01'],
    what: 'Gas suspension calciners (GSC) dry hydrate in a venturi dryer and preheat it in cyclones, calcine it in a gas-fired furnace at about 1,000 degC, then cool it in cyclones and a fluid-bed cooler.',
    why: 'Smelters need alumina, not hydrate: 2Al(OH)3 -> Al2O3 + 3H2O (strongly endothermic, about 1.8 GJ/t Al2O3 for the reaction alone).',
    how: 'Particles travel in suspension; hot gas and solids exchange heat counter-currently in cyclone stages. Temperature controls LOI (residual water), alpha-alumina and surface area.',
    where: 'White side, east. Public: FLSmidth GSC, 2 x 2,500 t/d plus a third line (P10).',
    inOut: 'In: washed hydrate (about 8 % moisture), fuel, air. Out: calcined alumina, flue gas (H2O, CO2) through ESP and stack.',
    failure: 'Flame failure or low O2: BMS trips fuel (IL-05). ID fan trip: draft lost, trip (IL-06). Hydrate builds in storage while a line is down.',
    watch: { process: 'LOI, alpha, BET, fuel per tonne, O2, stack dust.', mechanical: 'Refractory, cyclone wear, fans, ESP rappers.', instrument: 'Furnace and cyclone TTs, O2 and CO analysers, BMS flame scanners.' },
    calcs: [
      { title: 'Hydrate needed', formula: 'Al(OH)3 = 1.530 x Al2O3', compute: (v) => `1.530 x ${f(v.calcFeed, 0)} = ${f(1.53 * v.calcFeed, 0)} t/h hydrate` },
      { title: 'Reaction heat share', formula: 'theory 1.82 GJ/t / actual fuel per t', compute: (v) => `1.82 / ${f(v.fuelPerT, 2)} = ${f((100 * 1.82) / v.fuelPerT, 0)} % (the rest: drying, gas and product losses)` },
      { title: 'Water released', formula: 'bound water = 3 x 18 / 102 = 0.529 t per t Al2O3 (+ free moisture)', compute: (v) => `0.529 x ${f(v.calcFeed, 0)} = ${f(0.529 * v.calcFeed, 0)} t/h to the stack` },
    ],
    questions: [
      { q: 'LOI is high (0.95 %). Calciner temperature is at setpoint 980 degC. A sensible first move?', options: ['Cut feed to zero', 'Raise temperature a little and check product alpha and BET stay in spec', 'Lower seed charge', 'Stop the ESP'], answer: 1, explain: 'LOI falls with temperature, but alpha rises and BET falls: it is a trade-off within the product specification.' },
      { q: 'Why does the calciner run slightly below atmospheric pressure?', options: ['To save fuel', 'So hot gas and dust leak inwards, not out (ID fan draft)', 'To lower LOI', 'For the ESP'], answer: 1, explain: 'Negative pressure keeps the process gas inside. That is why an ID fan trip (IL-06) trips fuel and feed.' },
    ],
  },
  {
    id: 'utilities', title: 'Steam, power, cooling water and water balance', areas: ['810', '820', '830'], equipment: ['810-BL-01', '810-TG-01', '820-CT-01', '830-WT-01'],
    what: 'Coal-fired boilers and a back-pressure turbine (cogeneration), cooling towers, raw-water treatment and demineralisation.',
    why: 'A refinery is a heat engine: steam for digestion and evaporation is its largest energy use; cooling water removes precipitation and condenser heat.',
    how: 'High-pressure steam drives the turbine; exhaust steam at process pressure goes to users. Cooling towers reject heat by evaporating part of the circulating water.',
    where: 'Utility zone. Public: 90 MW captive power (P11).',
    inOut: 'In: coal, raw water, air. Out: process steam, power, cooling water; flue gas, ash, blowdown.',
    failure: 'Boiler trip: steam shedding by priority. CW pump trip: precipitation warms, evaporator vacuum falls.',
    watch: { process: 'Steam balance, header pressure, specific energy, water use per tonne.', mechanical: 'Boiler tubes, turbine vibration, CT fans, pumps.', instrument: 'Drum level, header PT, conductivity, CW flow and temperatures.' },
    calcs: [
      { title: 'Coal for process steam', formula: 'coal (t/h) = steam x 2.75 GJ/t / (0.85 x 16 GJ/t)', compute: (v) => `${f(v.steamSupply, 0)} x 2.75 / 13.6 = ${f(v.coal, 0)} t/h` },
      { title: 'Cooling-water capacity', formula: 'Q_cw (MW) = m3/h x 4.186 x dT / 3600', compute: (v) => `${f(v.cwFlow, 0)} x 4.186 x 9 / 3600 = ${f(v.cwCap, 0)} MW vs demand ${f(v.cwDemand, 0)} MW` },
      { title: 'Specific thermal energy', formula: '(boiler fuel + calciner fuel) / alumina', compute: (v) => `${f(v.steamFuel, 0)} + ${f(v.calcFuel, 0)} GJ/h / ${f(v.production, 0)} t/h = ${f(v.energyTotal, 2)} GJ/t` },
    ],
    questions: [
      { q: 'Steam demand exceeds supply. Which user is usually protected first?', options: ['Evaporation', 'Digestion (extraction is lost immediately; water can be evaporated later)', 'Office heating', 'None'], answer: 1, explain: 'Evaporation has an inventory buffer (tank levels); digestion temperature directly sets extraction.' },
      { q: 'Condensate conductivity rises sharply. Why divert it from the boilers?', options: ['To save water', 'Caustic in boiler feedwater causes caustic gouging / embrittlement of tubes', 'To heat liquor', 'It is a measurement error'], answer: 1, explain: 'IL-08 protects the boilers. Then find the leaking heater or evaporator tube.' },
    ],
  },
];

export function lessonForArea(area: string): Lesson | undefined {
  return LESSONS.find((l) => l.areas.includes(area));
}
