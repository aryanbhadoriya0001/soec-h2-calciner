import type { AreaDef, Zone } from './types';

/** Plot plan from docs/04-zoning-and-layout.md. Illustrative layout [A], not Utkal's plot plan. */
export const AREAS: AreaDef[] = [
  { id: '100', name: 'Bauxite handling', zone: 'red', bbox: [-800, -460, -420, -80],
    summary: 'Overland conveyor terminal, blending stockpiles, stacker, bridge reclaimer and secondary crushing.' },
  { id: '200', name: 'Grinding and pre-desilication', zone: 'red', bbox: [-440, -320, -165, -40],
    summary: 'Wet ball mills grind bauxite in spent liquor; agitated PDS tanks convert reactive silica to DSP before digestion.' },
  { id: '300', name: 'Digestion', zone: 'red', bbox: [-300, -132, -175, -25],
    summary: 'Three low-temperature digestion circuits [P]: liquor heaters, digesters in series, flash train and blow-off tank.' },
  { id: '400', name: 'Clarification and washing', zone: 'red', bbox: [-112, 150, -320, -60],
    summary: 'Dilution, high-rate decanters, counter-current deep-cone washer train and flocculant plant.' },
  { id: '420', name: 'Security filtration', zone: 'white', bbox: [172, 240, -62, -14],
    summary: 'Pressure filters polish green liquor. This is the border between red side and white side.' },
  { id: '450', name: 'Residue filtration', zone: 'red', bbox: [180, 290, -400, -260],
    summary: 'High-pressure filter presses (78-79% solids cake [P]) and cake conveyor to dry stacking.' },
  { id: 'RSA', name: 'Residue dry stacking', zone: 'offsite', bbox: [-100, 520, -1000, -560],
    summary: 'Lined dry-stacking cells (clay + 1.5 mm HDPE, underdrains [P]). Drawn outside the main fence.' },
  { id: '600', name: 'Evaporation', zone: 'white', bbox: [-310, -132, 40, 195],
    summary: 'Three falling-film multi-effect evaporator lines [P] remove the water added by washing.' },
  { id: '500', name: 'Precipitation', zone: 'white', bbox: [-112, 150, 40, 235],
    summary: 'Plate heat exchangers, interstage coolers and 12 agitated precipitators where gibbsite grows on seed.' },
  { id: '550', name: 'Classification and seed', zone: 'white', bbox: [258, 332, 40, 175],
    summary: 'Hydrocyclone classification: coarse product to calcination, fines recycled as seed.' },
  { id: '700', name: 'Hydrate filtration and calcination', zone: 'white', bbox: [350, 510, 30, 235],
    summary: 'Hydrate pan filters and three gas suspension calciner lines [P/S] with ESPs and stacks.' },
  { id: '750', name: 'Alumina storage and dispatch', zone: 'white', bbox: [520, 690, 40, 310],
    summary: 'Concrete alumina silos and rail loading station.' },
  { id: '810', name: 'Cogeneration plant', zone: 'utility', bbox: [-790, -420, 40, 380],
    summary: 'Coal-fired boilers and turbine-generators, 90 MW [P]; coal yard and ash handling.' },
  { id: '820', name: 'Cooling towers', zone: 'utility', bbox: [120, 300, 262, 340],
    summary: 'Induced-draft cooling tower cells for precipitation coolers, condensers and calciner coolers.' },
  { id: '830', name: 'Water treatment and air', zone: 'utility', bbox: [-400, -200, 262, 380],
    summary: 'Raw water clarifier, filters, DM plant and compressed air station.' },
  { id: '850', name: 'Lime and caustic', zone: 'utility', bbox: [-100, 110, 262, 380],
    summary: 'Lime silo and slaker; bunded caustic soda tank farm with tanker unloading.' },
  { id: '870', name: 'Calciner fuel storage', zone: 'utility', bbox: [440, 512, 250, 292],
    summary: 'Calciner fuel tanks. Actual Utkal calciner fuel not found in public sources [O].' },
  { id: '900', name: 'Control room and admin', zone: 'admin', bbox: [-70, 70, 400, 470],
    summary: 'Central control room, laboratory and administration, upwind of the stacks.' },
];

export const ZONE_STYLE: Record<Zone, { label: string; pad: string; chip: string }> = {
  red: { label: 'Red side', pad: '#5a4038', chip: '#c2410c' },
  white: { label: 'White side', pad: '#7d828a', chip: '#e2e8f0' },
  utility: { label: 'Utilities', pad: '#4b5563', chip: '#38bdf8' },
  offsite: { label: 'Residue area', pad: '#6b2a1d', chip: '#7f1d1d' },
  admin: { label: 'Admin', pad: '#565d68', chip: '#a3e635' },
};

export const areaById = (id: string) => AREAS.find((a) => a.id === id);
