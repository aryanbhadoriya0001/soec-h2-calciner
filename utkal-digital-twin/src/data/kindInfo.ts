import type { Kind } from './types';

/** Generic engineering learning content per equipment type [L]. Not site procedures. */
export interface KindInfo {
  principle: string;
  ifFails: string;
  process: string;
  mechanical: string;
  instrument: string;
}

const generic: KindInfo = {
  principle: 'See the equipment function above.',
  ifFails: 'Upstream or downstream areas must reduce rate or stop; follow the site-approved procedure.',
  process: 'Throughput, temperature and level against the operating envelope.',
  mechanical: 'Structural condition, corrosion, leaks.',
  instrument: 'Calibration and availability of the listed instruments.',
};

export const KIND_INFO: Partial<Record<Kind, KindInfo>> = {
  conveyor: {
    principle: 'A troughed belt on idlers is driven by head pulleys; steel-cord belts allow long single flights with few transfers. Horizontal curves are possible by tilting idlers so belt tension and gravity balance.',
    ifFails: 'Bauxite supply stops; the refinery runs on stockpile inventory until the conveyor is restored.',
    process: 'Tonnage versus plan, belt loading, spillage at transfers.',
    mechanical: 'Belt splices, idler bearings (noise, heat), pulley lagging, belt tracking on curves, take-up travel.',
    instrument: 'Belt scale calibration, speed and slip detection, pull-cord and sway switches, fire detection.',
  },
  transferTower: {
    principle: 'A chute redirects material between belts; chute design controls wear, dust and blockage.',
    ifFails: 'A blocked chute stops both conveyors; spillage and dust build up.',
    process: 'Material flow and dust emissions.', mechanical: 'Chute liners, skirt seals, drive gearbox.',
    instrument: 'Blocked-chute switch, dust collector dP.',
  },
  stockpile: {
    principle: 'Chevron stacking lays many thin layers along the pile; reclaiming across the whole face mixes all layers, reducing grade variation by a large factor.',
    ifFails: 'Without blending, digestion sees swings in available alumina and reactive silica, causing caustic losses and unstable A/C.',
    process: 'Inventory days, blend quality (standard deviation of Al2O3 and SiO2).',
    mechanical: 'Ground drainage, pile toe clearance to machines.', instrument: 'Survey and sampling systems.',
  },
  stacker: {
    principle: 'Travels on rails along the pile and discharges from a luffing and slewing boom fed by a tripper.',
    ifFails: 'Incoming bauxite cannot be stacked; conveyor must stop or bypass.',
    process: 'Stacking pattern and layer count.', mechanical: 'Boom structure, slew bearing, travel wheels, cable reel.',
    instrument: 'Position encoders, anti-collision, wind speed cut-out.',
  },
  reclaimer: {
    principle: 'A harrow rakes the pile face down onto a rotating drum or chain that loads the reclaim belt; the bridge spans the full pile width.',
    ifFails: 'Mills lose feed; plant runs down feed bins then reduces rate.',
    process: 'Reclaim rate stability.', mechanical: 'Harrow, drum buckets, chains, bridge travel.', instrument: 'Rate controller and belt scale.',
  },
  mill: {
    principle: 'Steel balls tumbling in a rotating shell break bauxite by impact and attrition; grinding in liquor makes a pumpable slurry.',
    ifFails: 'Coarse grind slows gibbsite dissolution; a mill trip cuts slurry feed to digestion.',
    process: 'Grind size, slurry density, specific energy (kWh/t).',
    mechanical: 'Liners, trunnion bearings, girth gear and pinion, ball charge.', instrument: 'Mill power, bearing temperature, density meter.',
  },
  tank: {
    principle: 'Provides residence time, mixing or buffer volume. Agitated tanks keep solids suspended.',
    ifFails: 'Loss of buffer volume makes upstream and downstream areas interact; agitator loss lets solids settle.',
    process: 'Level, temperature, residence time.', mechanical: 'Shell thickness, scale build-up, agitator gearbox, nozzles.',
    instrument: 'Level transmitter (radar or nuclear in slurry), temperature, high-level switch.',
  },
  digester: {
    principle: 'Gibbsite dissolves in hot caustic: Al(OH)3 + NaOH -> NaAl(OH)4. Several vessels in series narrow the residence time distribution so almost all slurry gets enough time.',
    ifFails: 'Low temperature or short residence leaves gibbsite undissolved: lower A/C and lower production. A leak releases hot caustic: severe burn hazard.',
    process: 'Temperature profile, blow-off A/C ratio, undissolved alumina in mud.',
    mechanical: 'Wall thickness at inlets (erosion), caustic stress corrosion cracking at welds, scale, PSVs.',
    instrument: 'Thermowell erosion, plugged pressure impulse lines (use diaphragm seals), PSV test records.',
  },
  heaterBank: {
    principle: 'Shell-and-tube heat exchangers: liquor in the tubes, condensing vapour on the shell. Heat duty Q = U A LMTD; scale reduces U over time.',
    ifFails: 'Fouling raises live-steam demand; a tube leak contaminates condensate with caustic.',
    process: 'Outlet temperature versus clean condition, approach temperature.',
    mechanical: 'Tube scaling (descale schedule), tube leaks, vent of non-condensables.', instrument: 'TI in/out, tube-side dP, condensate conductivity.',
  },
  thickener: {
    principle: 'Flocculant bridges fine particles into fast-settling flocs. Clear liquor rises to the overflow launder; a slow rake moves thickened mud to the centre cone.',
    ifFails: 'Poor settling sends solids into the overflow and overloads the security filters; a bogged rake can stop the unit.',
    process: 'Overflow clarity, mud bed level, underflow density, flocculant dose per tonne of mud.',
    mechanical: 'Rake drive torque, rake arm scaling, underflow pump wear.', instrument: 'Bed level sensor, torque, turbidity meter, density meter.',
  },
  washer: {
    principle: 'Counter-current decantation: each stage dilutes the mud liquor with cleaner liquor from the next stage. The deep steep cone compresses the mud to high underflow density.',
    ifFails: 'Poor washing sends soda to the residue area (caustic loss and environmental load).',
    process: 'Soluble soda loss per tonne of mud, wash ratio, underflow density.',
    mechanical: 'Rake torque, cone scaling, pump wear.', instrument: 'Density and bed level per washer, flow ratio control.',
  },
  vesselShed: {
    principle: 'Pressure filters build a filter-aid cake on cloths or candles; liquor passes, fine mud is held. Cycles: precoat, filter, cake discharge.',
    ifFails: 'A torn cloth lets mud into the white side: iron contamination of product alumina.',
    process: 'Polished liquor solids, filtration cycle time.', mechanical: 'Cloth condition, valve wear, vessel seals.',
    instrument: 'Differential pressure, online turbidity, sequence valves feedback.',
  },
  residueStack: {
    principle: 'Pressed residue (78-79% solids [P]) is placed and compacted in layers in lined cells; rainfall runoff and leachate are collected and reused.',
    ifFails: 'Slope instability or liner damage risk caustic release to groundwater.',
    process: 'Placement density, moisture, water collected.', mechanical: 'Slope geometry, drainage, liner integrity.',
    instrument: 'Piezometers, groundwater wells, survey markers.',
  },
  evaporator: {
    principle: 'Liquor flows as a thin film down the inside of vertical tubes; condensing steam outside boils it. Each effect runs at lower pressure, so the vapour from one effect can heat the next (steam economy).',
    ifFails: 'Less water removed: liquor dilutes, caustic concentration falls and refinery production falls.',
    process: 'Water evaporated per tonne of steam, outlet density, effect pressures.',
    mechanical: 'Tube scaling (sodium oxalate, DSP), tube leaks, distributor plates.', instrument: 'Pressure and level per effect, conductivity on condensate.',
  },
  precipitator: {
    principle: 'Supersaturated liquor (A above equilibrium A*) deposits gibbsite on seed surface. Growth is slow (tens of hours) and needs constant suspension by draft-tube agitators.',
    ifFails: 'An agitator stop lets solids settle and set, which may need weeks of digging out; high temperature cuts yield.',
    process: 'Fill temperature, seed charge, A/C drop, particle size distribution.',
    mechanical: 'Agitator gearbox and shaft, scale on walls (hydrate build-up), airlift lines.', instrument: 'Temperature, level, agitator current.',
  },
  cycloneStructure: {
    principle: 'Hydrocyclones spin the slurry; coarse particles move to the wall and exit at the underflow, fines leave at the overflow.',
    ifFails: 'Poor classification sends fines to product (dusty alumina) or coarse to seed (lower yield).',
    process: 'Cut size, product size, seed balance.', mechanical: 'Liner wear (apex and vortex finder).', instrument: 'Feed pressure, underflow density.',
  },
  drumFilter: {
    principle: 'A rotating drum under vacuum picks up a cake from the slurry trough; the cake is scraped off after dewatering.',
    ifFails: 'Wet seed returns excess spent liquor, lowering precipitation supersaturation.',
    process: 'Cake moisture, filtration rate.', mechanical: 'Cloth, scraper, vacuum pump.', instrument: 'Vacuum, drum speed.',
  },
  gsc: {
    principle: 'Hydrate is carried upward by hot gas through cyclone stages: flash drying, preheating, calcination in a furnace at about 1,000-1,100 degC, a holding vessel, then cyclone coolers that preheat combustion air. Reaction: 2 Al(OH)3 -> Al2O3 + 3 H2O (+185 kJ/mol).',
    ifFails: 'Loss of draft or flame triggers fuel trip (burner management system); hot spots can damage refractory.',
    process: 'Furnace temperature, O2, LOI and surface area of alumina, specific fuel (GJ/t).',
    mechanical: 'Refractory, cyclone wear, expansion joints, flap valves.', instrument: 'Thermocouples, O2 analyser, draft transmitters, flame scanners.',
  },
  esp: {
    principle: 'High-voltage electrodes charge dust particles that are attracted to collecting plates; rappers knock the dust into hoppers.',
    ifFails: 'Stack dust emissions rise above consent limits.', process: 'Outlet dust, collection efficiency.',
    mechanical: 'Rappers, electrode alignment, hopper heaters.', instrument: 'kV/mA per field, opacity monitor.',
  },
  stack: {
    principle: 'Height disperses flue gas so ground-level concentrations stay low.',
    ifFails: 'N/A (passive); monitoring failure breaks environmental compliance.', process: 'Emission rates.',
    mechanical: 'Liner, lightning protection, access ladders.', instrument: 'Continuous emission monitoring (CEMS).',
  },
  silo: {
    principle: 'Large concrete bins with aerated floors so fine alumina flows to outlets.',
    ifFails: 'Dispatch stops; calciners must reduce rate once silos are full.', process: 'Inventory.',
    mechanical: 'Aeration pads, bin vents, structural cracks.', instrument: 'Radar level, vent filter dP.',
  },
  coolingTower: {
    principle: 'Water is cooled mainly by evaporation as fans pull air through the fill; outlet water approaches the wet-bulb temperature.',
    ifFails: 'Warmer cooling water raises precipitation temperature (lower yield) and evaporator condenser pressure.',
    process: 'Approach to wet bulb, cycles of concentration.', mechanical: 'Fan gearbox, fill fouling, drift eliminators.',
    instrument: 'Basin level, TI, fan vibration.',
  },
  building: generic,
};

export const kindInfo = (k: Kind): KindInfo => KIND_INFO[k] ?? generic;
