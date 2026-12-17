import type { EquipmentDef } from './types';

/**
 * Equipment register for the 3D model (docs/03-equipment-register.md).
 * Tags, positions and dimensions are ILLUSTRATIVE [A] model values, not Utkal tags or sizes.
 * Where a public fact exists it is quoted in `publicFact` with its source ids.
 */

const row = (xs: number[], z: number): [number, number][] => xs.map((x) => [x, z]);
const grid = (xs: number[], zs: number[]): [number, number][] => zs.flatMap((z) => row(xs, z));

export const EQUIPMENT: EquipmentDef[] = [
  // ---------------- 100 Bauxite handling ----------------
  {
    tag: '100-CV-02', name: 'Overland conveyor (last 650 m drawn)', area: '100', kind: 'conveyor',
    positions: [[-1125, -260]], dims: { width: 1.8, height: 7 },
    path: [[-1450, 7, -260], [-800, 7, -260]], animated: true,
    basis: 'P', sources: ['P10', 'P01', 'P03'],
    publicFact: 'About 18 km long in two single-flight conveyors of 14.5 km and 3.6 km; 2,850 t/h design, 1,500 t/h demonstrated; steel-cord belting; horizontal curve radii 2,500 m (one zone 1,800 m).',
    function: 'Brings primary-crushed bauxite from the captive Baphlimali mine to the refinery stockyard.',
    inlets: ['Crushed bauxite from mine crusher'], outlets: ['Bauxite to transfer tower 100-TT-01'],
    instruments: ['WIT-101 belt scale', 'SIT-101 belt speed', 'Pull-cord and belt-sway switches', 'Fire detection in galleries'],
  },
  {
    tag: '100-TT-01', name: 'Terminal transfer tower', area: '100', kind: 'transferTower',
    positions: [[-792, -260]], dims: { w: 12, l: 12, h: 26 },
    basis: 'A', sources: [],
    function: 'Transfers bauxite from the overland conveyor onto the yard conveyor through a chute; houses the head drive.',
    inlets: ['100-CV-02'], outlets: ['100-CV-03 yard conveyor'],
    instruments: ['LSH-102 chute blockage switch', 'Dust extraction fan status'],
  },
  {
    tag: '100-CV-03', name: 'Yard conveyor (stacker feed)', area: '100', kind: 'conveyor',
    positions: [[-630, -260]], dims: { width: 1.6, height: 4 },
    path: [[-786, 4, -260], [-470, 4, -260]], animated: true,
    basis: 'A', sources: [],
    function: 'Runs between the two stockpiles and feeds the travelling stacker through a tripper.',
    inlets: ['100-TT-01'], outlets: ['100-SR-01 stacker'], instruments: ['WIT-103 belt scale'],
  },
  {
    tag: '100-SP-01', name: 'Bauxite blending stockpiles A and B', area: '100', kind: 'stockpile',
    positions: [[-630, -320], [-630, -200]], dims: { l: 280, w: 50, h: 18 }, color: '#9a5a2e',
    basis: 'A', sources: [],
    function: 'Chevron-stacked piles average out grade variation from the mine and buffer conveyor outages (about 11 days at 700 t/h in this model).',
    inlets: ['Stacker 100-SR-01'], outlets: ['Bridge reclaimer 100-SR-02'],
    instruments: ['Pile survey (drone or laser)', 'Sampling for Al2O3 and SiO2'],
  },
  {
    tag: '100-SR-01', name: 'Travelling stacker', area: '100', kind: 'stacker',
    positions: [[-660, -260]], dims: { boom: 38 }, animated: true,
    basis: 'A', sources: [],
    function: 'Builds the stockpile in many thin layers (chevron method) by travelling along the pile while discharging from its boom.',
    inlets: ['100-CV-03'], outlets: ['Stockpile A'],
    instruments: ['Travel position encoder', 'Boom luff and slew angle', 'Anti-collision radar'],
  },
  {
    tag: '100-SR-02', name: 'Bridge (drum) reclaimer', area: '100', kind: 'reclaimer',
    positions: [[-560, -200]], dims: { span: 62 }, animated: true,
    basis: 'A', sources: [],
    function: 'Cuts across the full pile face so each slice contains all layers: this is what delivers the blended feed.',
    inlets: ['Stockpile B'], outlets: ['100-CV-04 reclaim conveyor'],
    instruments: ['WIC-104 reclaim rate controller', 'Harrow and drum motor current'],
  },
  {
    tag: '100-CV-04', name: 'Reclaim and mill feed conveyors', area: '100', kind: 'conveyor',
    positions: [[-470, -170]], dims: { width: 1.4, height: 2 },
    path: [[-528, 2, -200], [-455, 2, -200], [-455, 16, -142], [-455, 16, -110], [-418, 14, -110]], animated: true,
    basis: 'A', sources: [],
    function: 'Carries reclaimed bauxite through the secondary crusher to the mill feed bins.',
    inlets: ['100-SR-02'], outlets: ['Mill feed bins'], instruments: ['WIT-105 belt scale', 'Tramp-metal magnet and detector'],
  },
  {
    tag: '100-CR-01', name: 'Secondary crusher house', area: '100', kind: 'building',
    positions: [[-455, -150]], dims: { w: 14, l: 14, h: 20 }, color: '#8a7f73',
    basis: 'A', sources: [],
    function: 'Double-roll crusher reduces reclaimed bauxite to below about 25 mm for the mills.',
    inlets: ['Reclaimed bauxite'], outlets: ['Crushed bauxite to mill feed'], instruments: ['Motor current', 'Bearing vibration', 'Chute level'],
  },

  // ---------------- 200 Grinding and PDS ----------------
  {
    tag: '200-ML-01', name: 'Wet ball mills (2)', area: '200', kind: 'mill',
    positions: [[-408, -128], [-408, -92]], dims: { d: 5, l: 9 }, animated: true,
    basis: 'S', sources: ['S04'],
    publicFact: 'FLSmidth reportedly supplied bauxite grinding equipment for Utkal (2009 order, secondary source). Mill type and number are not public.',
    function: 'Grind bauxite with spent liquor to about 90% below 300 micrometre so gibbsite dissolves quickly in digestion.',
    inlets: ['Crushed bauxite', 'Spent liquor (mill liquor)'], outlets: ['Slurry to mill discharge tank'],
    instruments: ['JI-201 mill power', 'FIC-201 liquor-to-ore ratio', 'DI-201 slurry density', 'Bearing temperatures'],
  },
  {
    tag: '200-TK-01', name: 'Mill discharge tank', area: '200', kind: 'tank',
    positions: [[-380, -110]], dims: { d: 9, h: 9 },
    basis: 'A', sources: [],
    function: 'Collects mill slurry and feeds the PDS tanks via slurry pumps.',
    inlets: ['Mill slurry'], outlets: ['Slurry to PDS'], instruments: ['LIC-202 level', 'Pump discharge pressure'],
  },
  {
    tag: '200-TK-02', name: 'Pre-desilication tanks (4)', area: '200', kind: 'tank',
    positions: [[-345, -150], [-345, -126], [-345, -102], [-345, -78]],
    dims: { d: 14, h: 16, agitator: 1 }, animated: true,
    basis: 'L', sources: ['L01'],
    function: 'Hold slurry at 95-100 degC for 6-10 h so kaolinite (reactive silica) dissolves and re-precipitates as DSP before digestion; this protects the digestion heaters from silica scale.',
    inlets: ['Mill slurry'], outlets: ['Pre-desilicated slurry to digestion'],
    instruments: ['TI-203 temperature', 'LI-203 level', 'Agitator run status and current', 'Lab: liquor SiO2'],
  },

  // ---------------- 300 Digestion ----------------
  {
    tag: '300-HX-01', name: 'Liquor heaters (flash vapour), 3 circuits', area: '300', kind: 'heaterBank',
    positions: [[-276, -150], [-276, -100], [-276, -50]], dims: { n: 4, d: 1.6, l: 16 },
    basis: 'P', sources: ['P13'],
    publicFact: 'The expansion digestion unit is described as having 2 sets of heaters (ICSOBA 2021).',
    function: 'Shell-and-tube heaters raise spent liquor temperature using vapour from the flash tanks: this is regenerative heat recovery.',
    inlets: ['Strong spent liquor (tube side)', 'Flash vapour (shell side)'], outlets: ['Hot liquor to digesters', 'Condensate'],
    instruments: ['TI in/out on each heater', 'PDI tube-side pressure drop (fouling)', 'Condensate conductivity (tube leak)'],
  },
  {
    tag: '300-DG-01', name: 'Digesters (4 in series per circuit)', area: '300', kind: 'digester',
    positions: grid([-246, -235, -224, -213], [-150, -100, -50]), dims: { d: 4.2, h: 24, elev: 3 },
    basis: 'P', sources: ['P12', 'P13'],
    publicFact: 'Utkal operates 3 low-temperature digestion circuits; a digestion circuit uses about 75 t/h of steam (ICSOBA 2024). The expansion unit has 4 digester vessels (ICSOBA 2021).',
    function: 'Hold the hot slurry (about 145 degC in this model [L/A]) long enough for gibbsite to dissolve in caustic as sodium aluminate.',
    inlets: ['Hot liquor + PDS slurry', 'Live steam (final heating)'], outlets: ['Digested slurry to flash train'],
    instruments: ['TIC-305 digestion temperature (cascade to steam FIC-305)', 'PIC-306 pressure', 'LI-306 level', 'PSV on each vessel'],
  },
  {
    tag: '300-FT-01', name: 'Flash tanks (4 per circuit)', area: '300', kind: 'tank',
    positions: grid([-198, -188, -178, -168], [-150, -100, -50]), dims: { d: 5, h: 11, elev: 6, dome: 1 },
    basis: 'P', sources: ['P13', 'P12'],
    publicFact: '4 flash vessels in the expansion digestion unit; low-pressure flash steam is partly vented through relief tanks.',
    function: 'Drop the pressure step by step so the slurry boils and cools; the flash vapour returns to the heaters.',
    inlets: ['Digested slurry'], outlets: ['Cooler slurry to next flash tank', 'Flash vapour to heaters'],
    instruments: ['PI and LIC on each tank', 'Vapour line temperature', 'High-high level trip (carry-over protection)'],
  },
  {
    tag: '300-TK-01', name: 'Blow-off tanks', area: '300', kind: 'tank',
    positions: [[-148, -150], [-148, -100], [-148, -50]], dims: { d: 9, h: 14 },
    basis: 'L', sources: [],
    function: 'Receives slurry from the last flash tank at about 105 degC near atmospheric pressure; buffers flow to clarification.',
    inlets: ['Last flash tank discharge'], outlets: ['Slurry to dilution tank', 'Vent to relief condenser'],
    instruments: ['LIC-310 level', 'TI-310 temperature'],
  },

  // ---------------- 400 Clarification ----------------
  {
    tag: '400-TK-01', name: 'Dilution tank', area: '400', kind: 'tank',
    positions: [[-92, -110]], dims: { d: 12, h: 14, agitator: 1 }, animated: true,
    basis: 'L', sources: [],
    function: 'Mixes blow-off slurry with washer overflow to lower viscosity and density so mud settles faster in the decanters.',
    inlets: ['Blow-off slurry', 'First washer overflow'], outlets: ['Decanter feed'],
    instruments: ['DI-401 density', 'FI-401 dilution flow'],
  },
  {
    tag: '400-TH-01', name: 'High-rate decanters (2)', area: '400', kind: 'thickener',
    positions: [[-55, -150], [-55, -215]], dims: { d: 40, h: 8 }, animated: true,
    basis: 'S', sources: ['S04'],
    publicFact: 'Mud washing equipment was reportedly supplied by FLSmidth (2009, secondary). Number and type of decanters are not public.',
    function: 'Separate digested slurry into clear pregnant (green) liquor overflow and thickened red mud underflow, helped by flocculant.',
    inlets: ['Diluted slurry', 'Flocculant'], outlets: ['Green liquor overflow', 'Mud underflow to washers'],
    instruments: ['LI-402 mud bed level', 'JI-402 rake torque', 'AI-402 overflow turbidity', 'FIC-402 flocculant dose', 'DI underflow density'],
  },
  {
    tag: '400-WS-01', name: 'Deep-cone washer train (5)', area: '400', kind: 'washer',
    positions: row([10, 38, 66, 94, 122], -178), dims: { d: 20, h: 10, cone: 10, elev: 6 }, animated: true,
    basis: 'A', sources: [],
    function: 'Counter-current washing: mud moves forward through the train while hot water moves backward, recovering soda and alumina from the mud liquor.',
    inlets: ['Decanter underflow (to washer 1)', 'Hot wash water (to washer 5)'], outlets: ['Washed mud to filter presses', 'Washer 1 overflow to dilution'],
    instruments: ['Underflow density per washer', 'Rake torque', 'Overflow clarity', 'Wash water ratio'],
  },
  {
    tag: '400-BD-01', name: 'Flocculant preparation plant', area: '400', kind: 'building',
    positions: [[-45, -290]], dims: { w: 30, l: 22, h: 12 }, color: '#64748b',
    basis: 'L', sources: [],
    function: 'Dissolves synthetic flocculant powder into a dilute solution and doses it to decanters and washers.',
    inlets: ['Flocculant powder', 'Process water'], outlets: ['Flocculant solution'], instruments: ['Make-up tank level', 'Dosing pump flow'],
  },

  // ---------------- 420 Security filtration ----------------
  {
    tag: '420-FL-01', name: 'Security (polishing) filters', area: '420', kind: 'vesselShed',
    positions: [[206, -38]], dims: { w: 62, l: 40, h: 16, n: 6, vd: 3.6, vh: 10 },
    basis: 'L', sources: [],
    function: 'Pressure filters with filter aid remove the last fine mud from green liquor. Downstream of here the liquor must stay clean: the red/white boundary.',
    inlets: ['Green liquor from decanters', 'Filter aid (TCA)'], outlets: ['Polished liquor to precipitation', 'Filter cake to washers'],
    instruments: ['PDI-421 filter differential pressure', 'AI-421 polished liquor solids', 'Cycle sequence status'],
  },

  // ---------------- 450 Residue ----------------
  {
    tag: '450-FP-01', name: 'Red mud filtration unit (filter presses)', area: '450', kind: 'building',
    positions: [[236, -330]], dims: { w: 90, l: 62, h: 26 }, color: '#7c3a2a',
    basis: 'P', sources: ['P03', 'P14'],
    publicFact: 'Utkal feeds washed mud to a Red Mud Filtration Unit (high-pressure filters, cake about 78-79% solids); filtrate is recycled to the process.',
    function: 'High-pressure filter presses squeeze washed mud into a stackable cake, recovering caustic and water.',
    inlets: ['Washed mud from last washer'], outlets: ['Filter cake to dry stacking', 'Filtrate to washer train'],
    instruments: ['Press cycle state', 'Feed pressure', 'Filtrate conductivity', 'Cake moisture (lab)'],
  },
  {
    tag: '450-CV-01', name: 'Cake conveyor to dry stacking', area: '450', kind: 'conveyor',
    positions: [[235, -470]], dims: { width: 1.4, height: 18 },
    path: [[236, 18, -362], [236, 18, -570], [215, 12, -620]], animated: true,
    basis: 'A', sources: [], color: '#6d1b1b',
    function: 'Carries filter cake to the lined stacking cells.',
    inlets: ['Filter cake'], outlets: ['Dry stacking area'], instruments: ['WIT-451 belt scale'],
  },
  {
    tag: 'RSA-01', name: 'Residue dry stacking cells', area: 'RSA', kind: 'residueStack',
    positions: [[210, -790]], dims: { w: 540, l: 360, h: 16 },
    basis: 'P', sources: ['P03', 'P14'],
    publicFact: 'Dry mud stacking in ponds lined with clay and 1.5 mm HDPE, sub-soil drainage collection and reuse; gabion walls; no decant water except monsoon rain.',
    function: 'Stores filter-pressed bauxite residue in compacted layers instead of a slurry pond: less land, less caustic seepage risk, water recovered.',
    inlets: ['Filter cake'], outlets: ['Leachate and rainwater to process water'],
    instruments: ['Piezometers', 'Leachate sump LI-452', 'Groundwater monitoring wells', 'Slope survey'],
  },

  // ---------------- 600 Evaporation ----------------
  {
    tag: '600-EV-01', name: 'Falling-film evaporator effects (3 lines x 5)', area: '600', kind: 'evaporator',
    positions: grid([-290, -262, -234, -206, -178], [70, 115, 160]), dims: { d: 3.2, h: 18, sd: 5.5, sh: 9, elev: 4 },
    basis: 'P', sources: ['P05'],
    publicFact: 'GEA multi-stage falling-film evaporators: two lines of 310 t/h each (2013) and a third line ordered in 2020. Number of effects is not public (5 assumed).',
    function: 'Boil off the water added in washing: live steam heats effect 1, the vapour of each effect heats the next, the last vapour goes to a condenser.',
    inlets: ['Spent liquor', 'Live steam to effect 1'], outlets: ['Strong spent liquor to digestion', 'Graded condensate'],
    instruments: ['PI/TI per effect', 'LIC per separator', 'DI outlet liquor density', 'Condensate conductivity AI-611'],
  },
  {
    tag: '600-CD-01', name: 'Surface condensers', area: '600', kind: 'tank',
    positions: [[-152, 70], [-152, 115], [-152, 160]], dims: { d: 4.5, h: 12, elev: 4, dome: 1 },
    basis: 'L', sources: [],
    function: 'Condense the last-effect vapour with cooling water and hold the evaporator under vacuum.',
    inlets: ['Last-effect vapour', 'Cooling water'], outlets: ['Process condensate'], instruments: ['PIC-610 vacuum', 'Cooling water inlet/outlet TI'],
  },

  // ---------------- 500 Precipitation ----------------
  {
    tag: '500-PR-01', name: 'Precipitators (12)', area: '500', kind: 'precipitator',
    positions: grid([-95, -63, -31, 1, 33, 65], [85, 170]), dims: { d: 14, h: 35 }, animated: true,
    basis: 'P', sources: ['P13'],
    publicFact: 'The expansion unit is described with 10 precipitation tanks (ICSOBA 2021). Whole-plant number is not public (12 drawn).',
    function: 'Large agitated tanks where supersaturated liquor deposits gibbsite onto seed crystals over tens of hours; the slurry cascades from tank to tank.',
    inlets: ['Cooled green liquor', 'Seed hydrate'], outlets: ['Product slurry to classification'],
    instruments: ['TI per tank', 'LI per tank', 'Agitator current and speed', 'Lab: A/C ratio, solids, particle size'],
  },
  {
    tag: '500-PH-01', name: 'Plate heat exchangers (liquor/liquor)', area: '500', kind: 'building',
    positions: [[118, 85]], dims: { w: 40, l: 26, h: 9 }, color: '#475569',
    basis: 'L', sources: [],
    function: 'Cool green liquor against cold spent liquor, recovering heat back toward digestion and setting precipitator fill temperature.',
    inlets: ['Polished green liquor', 'Cold spent liquor'], outlets: ['Cooled green liquor', 'Warmed spent liquor'],
    instruments: ['TI on all four nozzles', 'Plate pack dP (scaling)'],
  },
  {
    tag: '500-HX-06', name: 'Interstage coolers', area: '500', kind: 'heaterBank',
    positions: [[118, 170]], dims: { n: 3, d: 1.4, l: 14 },
    basis: 'L', sources: [],
    function: 'Cool the slurry part-way down the precipitation train to restore supersaturation and lift yield.',
    inlets: ['Precipitator slurry', 'Cooling water'], outlets: ['Cooler slurry'], instruments: ['TIC interstage outlet', 'Cooling water flow'],
  },

  // ---------------- 550 Classification ----------------
  {
    tag: '550-CY-01', name: 'Hydrocyclone classification structure', area: '550', kind: 'cycloneStructure',
    positions: [[292, 98]], dims: { w: 22, l: 22, h: 24 },
    basis: 'L', sources: [],
    function: 'Splits precipitator slurry by size: coarse underflow is product hydrate, fine overflow returns as seed.',
    inlets: ['Product slurry'], outlets: ['Coarse product hydrate', 'Fine seed', 'Spent liquor'],
    instruments: ['Cyclone feed pressure PI', 'Underflow density', 'Particle size (lab or online)'],
  },
  {
    tag: '550-FL-01', name: 'Seed filters', area: '550', kind: 'drumFilter',
    positions: [[280, 150], [304, 150]], dims: { d: 4, l: 9 }, animated: true,
    basis: 'L', sources: [],
    function: 'Vacuum drum filters dewater seed so less spent liquor returns with the seed charge.',
    inlets: ['Fine seed slurry'], outlets: ['Seed cake to precipitator 1', 'Filtrate (spent liquor)'], instruments: ['Vacuum PI', 'Drum speed', 'Cake thickness'],
  },
  {
    tag: '550-TK-01', name: 'Seed tank', area: '550', kind: 'tank',
    positions: [[292, 60]], dims: { d: 11, h: 13, agitator: 1 }, animated: true,
    basis: 'L', sources: [],
    function: 'Holds seed slurry for metered addition to the first precipitator.',
    inlets: ['Seed cake'], outlets: ['Seed slurry'], instruments: ['LI', 'DI', 'Seed flow FIC'],
  },

  // ---------------- 700 Calcination ----------------
  {
    tag: '700-FL-01', name: 'Hydrate filtration building (pan filters)', area: '700', kind: 'building',
    positions: [[375, 130]], dims: { w: 28, l: 160, h: 22 }, color: '#94a3b8',
    basis: 'L', sources: [],
    function: 'Horizontal pan filters wash soda out of the product hydrate with hot condensate and dewater it to about 6-8% free moisture.',
    inlets: ['Coarse product hydrate', 'Hot wash water'], outlets: ['Washed hydrate to calciner feed', 'Filtrate'],
    instruments: ['Vacuum PI', 'Wash water FI', 'Cake moisture (lab)'],
  },
  {
    tag: '700-CL-01', name: 'Gas suspension calciners (3 lines)', area: '700', kind: 'gsc',
    positions: [[432, 65], [432, 130], [432, 195]], dims: { w: 26, l: 26, h: 78 }, animated: true,
    basis: 'P', sources: ['P15', 'P16', 'S05', 'S06'],
    publicFact: 'FLSmidth gas suspension calciners; reported as 2 x 2,500 t/d (upgradeable to 3,300 t/d) plus a Line-3 with modified cyclones; single-pass circuit operating below atmospheric pressure.',
    function: 'Dries, preheats and calcines hydrate in suspension: 2 Al(OH)3 -> Al2O3 + 3 H2O at about 1,000-1,100 degC [L], then cools the alumina while preheating combustion air.',
    inlets: ['Washed hydrate (6-8% moisture)', 'Fuel', 'Combustion air'], outlets: ['Calcined alumina', 'Flue gas to ESP'],
    instruments: ['TIC-704 furnace temperature', 'AI-704 O2', 'FIC-704 fuel', 'PIC-706 draft', 'Product LOI and BET (lab)'],
  },
  {
    tag: '700-EP-01', name: 'Calciner electrostatic precipitators', area: '700', kind: 'esp',
    positions: [[478, 65], [478, 130], [478, 195]], dims: { w: 20, l: 26, h: 18 },
    basis: 'L', sources: [],
    function: 'Charge and collect alumina dust from the calciner flue gas; collected dust returns to the product.',
    inlets: ['Flue gas with dust'], outlets: ['Clean gas to stack', 'Collected dust'], instruments: ['Field kV/mA', 'Stack opacity / PM (CEMS)'],
  },
  {
    tag: '700-ST-01', name: 'Calciner stacks', area: '700', kind: 'stack',
    positions: [[502, 65], [502, 130], [502, 195]], dims: { d: 4.5, h: 72 }, animated: true,
    basis: 'A', sources: [],
    function: 'Disperse cleaned flue gas (mostly water vapour, CO2 and N2) at height.',
    inlets: ['Flue gas from ESP'], outlets: ['Atmosphere'], instruments: ['CEMS: PM, SO2, NOx'],
  },

  // ---------------- 750 Storage ----------------
  {
    tag: '750-SI-01', name: 'Alumina storage silos', area: '750', kind: 'silo',
    positions: [[606, 80], [606, 135], [606, 190]], dims: { d: 26, h: 40 },
    basis: 'A', sources: [],
    function: 'Store calcined alumina (bright white, free-flowing) before dispatch to smelters.',
    inlets: ['Dense-phase conveying lines'], outlets: ['Rail and truck loading'], instruments: ['Radar level', 'Load cells', 'Bin vent filter dP'],
  },
  {
    tag: '750-LD-01', name: 'Rail loading station', area: '750', kind: 'building',
    positions: [[606, 300]], dims: { w: 34, l: 18, h: 22 }, color: '#cbd5e1',
    basis: 'A', sources: [],
    function: 'Loads alumina into covered rail wagons with dust-controlled chutes.',
    inlets: ['Alumina from silos'], outlets: ['Rail wagons'], instruments: ['Weighbridge', 'Chute dust extraction'],
  },

  // ---------------- 810 Cogeneration ----------------
  {
    tag: '810-BL-01', name: 'Boiler house', area: '810', kind: 'building',
    positions: [[-560, 150]], dims: { w: 60, l: 55, h: 48 }, color: '#6b7280',
    basis: 'P', sources: ['P02', 'P03'],
    publicFact: 'Captive cogeneration plant of 90 MW; environmental clearance allows expansion to 150 MW. Boiler type not public.',
    function: 'Coal-fired boilers raise high-pressure steam for the turbines; extraction or back-pressure steam serves digestion and evaporation.',
    inlets: ['Coal', 'Boiler feed water (condensate + DM water)', 'Air'], outlets: ['HP steam', 'Flue gas', 'Ash'],
    instruments: ['Drum level (3-element control)', 'Steam header pressure', 'Furnace draft', 'O2', 'Feedwater conductivity'],
  },
  {
    tag: '810-TG-01', name: 'Turbine hall', area: '810', kind: 'building',
    positions: [[-645, 150]], dims: { w: 50, l: 40, h: 28 }, color: '#78716c',
    basis: 'P', sources: ['P02'],
    function: 'Steam turbine-generators make the refinery\'s electricity and pass lower-pressure steam to process users.',
    inlets: ['HP steam'], outlets: ['Electricity', 'Process steam'], instruments: ['MW', 'Turbine speed', 'Vibration', 'Extraction pressure'],
  },
  {
    tag: '810-ST-01', name: 'Boiler stack', area: '810', kind: 'stack',
    positions: [[-500, 230]], dims: { d: 7, h: 110 }, animated: true,
    basis: 'A', sources: [],
    function: 'Discharges boiler flue gas after the ESP at a height set by emission regulations.',
    inlets: ['Flue gas'], outlets: ['Atmosphere'], instruments: ['CEMS: PM, SO2, NOx'],
  },
  {
    tag: '810-EP-01', name: 'Boiler ESP', area: '810', kind: 'esp',
    positions: [[-545, 232]], dims: { w: 34, l: 26, h: 20 },
    basis: 'A', sources: [],
    function: 'Removes fly ash from boiler flue gas.',
    inlets: ['Flue gas'], outlets: ['Clean gas', 'Fly ash'], instruments: ['Field kV/mA', 'Hopper level'],
  },
  {
    tag: '810-CY-01', name: 'Coal yard', area: '810', kind: 'stockpile',
    positions: [[-680, 298], [-680, 352]], dims: { l: 160, w: 38, h: 12 }, color: '#1f1f1f',
    basis: 'S', sources: ['S05'],
    function: 'Stores boiler coal; the coal handling system was reportedly ordered with the calciners in 2008.',
    inlets: ['Coal by rail/road'], outlets: ['Coal to boiler bunkers'], instruments: ['Pile temperature (spontaneous heating)', 'Belt scales'],
  },

  // ---------------- 820 Cooling towers ----------------
  {
    tag: '820-CT-01', name: 'Induced-draft cooling towers (2 x 6 cells)', area: '820', kind: 'coolingTower',
    positions: [[170, 282], [170, 322]], dims: { cells: 6, cw: 15, h: 13 }, animated: true,
    basis: 'A', sources: [],
    function: 'Cool circulating water by evaporation; fans pull air up through the fill against the falling water.',
    inlets: ['Warm return water'], outlets: ['Cooled water', 'Water vapour (evaporation loss)'],
    instruments: ['Basin level', 'Supply/return TI', 'Fan vibration', 'Conductivity (blowdown control)'],
  },

  // ---------------- 830 Water and air ----------------
  {
    tag: '830-CL-01', name: 'Raw water clarifier', area: '830', kind: 'thickener',
    positions: [[-360, 300]], dims: { d: 26, h: 5 }, animated: true,
    basis: 'A', sources: [],
    function: 'Settles suspended solids from raw river water before filtration.',
    inlets: ['Raw water', 'Coagulant'], outlets: ['Clarified water', 'Sludge'], instruments: ['Turbidity', 'Sludge blanket level'],
  },
  {
    tag: '830-WT-01', name: 'Filtration and DM plant', area: '830', kind: 'building',
    positions: [[-298, 300]], dims: { w: 34, l: 26, h: 11 }, color: '#64748b',
    basis: 'A', sources: [],
    function: 'Filters clarified water and demineralises boiler make-up water.',
    inlets: ['Clarified water'], outlets: ['Process water', 'DM water to boilers'], instruments: ['Conductivity', 'Silica analyser', 'Flow totals'],
  },
  {
    tag: '840-CP-01', name: 'Compressed air station', area: '830', kind: 'building',
    positions: [[-240, 345]], dims: { w: 32, l: 16, h: 10 }, color: '#475569',
    basis: 'A', sources: [],
    function: 'Compressors, dryers and receivers supply instrument air (dry, oil-free) and plant air.',
    inlets: ['Atmospheric air'], outlets: ['Instrument air', 'Plant air'], instruments: ['Header pressure', 'Dew point', 'Compressor load'],
  },

  // ---------------- 850 Lime and caustic ----------------
  {
    tag: '850-SL-01', name: 'Lime silo and slaker', area: '850', kind: 'tank',
    positions: [[-72, 290]], dims: { d: 8, h: 22, elev: 0 },
    basis: 'L', sources: [],
    function: 'Quicklime is slaked to lime milk for causticisation (carbonate back to caustic) and filter aid preparation.',
    inlets: ['Quicklime'], outlets: ['Lime milk'], instruments: ['Silo level', 'Slaker temperature'],
  },
  {
    tag: '860-TK-01', name: 'Caustic soda tank farm (bunded)', area: '850', kind: 'tank',
    positions: [[8, 300], [44, 300], [80, 300]], dims: { d: 22, h: 14, bund: 1 },
    basis: 'L', sources: [],
    function: 'Stores 48-50% NaOH unloaded from tankers for caustic make-up to the liquor circuit.',
    inlets: ['Caustic tankers'], outlets: ['Caustic make-up'], instruments: ['Tank level', 'Bund sump level', 'Unloading flow'],
  },

  // ---------------- 870 Fuel ----------------
  {
    tag: '870-TK-01', name: 'Calciner fuel tanks', area: '870', kind: 'tank',
    positions: [[458, 272], [492, 272]], dims: { d: 17, h: 12, bund: 1 },
    basis: 'O', sources: [],
    function: 'Stores calciner fuel. The fuel actually used at Utkal was not found in public sources.',
    inlets: ['Fuel deliveries'], outlets: ['Fuel to calciner burners'], instruments: ['Level', 'Temperature', 'Flow to burners'],
  },

  // ---------------- 900 Control ----------------
  {
    tag: '900-CR-01', name: 'Central control room and laboratory', area: '900', kind: 'building',
    positions: [[-20, 425]], dims: { w: 80, l: 24, h: 12 }, color: '#334155',
    basis: 'A', sources: [],
    function: 'DCS operator consoles for all areas, and the laboratory for liquor, hydrate and alumina analysis.',
    inlets: ['Field signals', 'Samples'], outlets: ['Control actions', 'Lab results'], instruments: ['DCS', 'Historian'],
  },
  {
    tag: '900-AD-01', name: 'Administration building', area: '900', kind: 'building',
    positions: [[38, 458]], dims: { w: 46, l: 20, h: 16 }, color: '#475569',
    basis: 'A', sources: [],
    function: 'Offices, training and permit office.', inlets: [], outlets: [], instruments: [],
  },
];

export const equipmentByTag = (tag: string) => EQUIPMENT.find((e) => e.tag === tag);
