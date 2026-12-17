/** Guided plant tour (Animation mode): follows the alumina from mine to silo. Narration is generic [L]. */
export interface TourStop { title: string; tag: string; seconds: number; text: string; stream?: string }

export const TOUR: TourStop[] = [
  { title: '1. Bauxite arrives', tag: '100-CV-02', seconds: 12, text: 'Bauxite from the mine travels on a long overland belt conveyor (public: about 18 km, TAKRAF). A conveyor is cheaper to run than trucks and has no road traffic.' },
  { title: '2. Stockpile and blending', tag: '100-SP-01', seconds: 12, text: 'A stacker builds the pile in layers; a reclaimer cuts across the face. This blends grades and gives days of buffer against mine or conveyor stops.' },
  { title: '3. Grinding', tag: '200-ML-01', seconds: 11, text: 'Ball mills grind bauxite wet with spent liquor. Smaller particles dissolve faster in digestion.' },
  { title: '4. Pre-desilication', tag: '200-TK-01', seconds: 11, text: 'Hot slurry is held for hours so reactive silica forms sodalite (DSP) here, not as scale in the heaters.' },
  { title: '5. Heating and digestion', tag: '300-DG-01', seconds: 14, text: 'Flash vapour then live steam heat the slurry to about 145 degC. Gibbsite dissolves: Al(OH)3 + NaOH -> NaAl(OH)4. Flash tanks bring it back to atmospheric pressure and recover heat.' },
  { title: '6. Clarification', tag: '400-TH-01', seconds: 13, text: 'Flocculated red mud settles in decanters. Clear green liquor overflows; mud goes through counter-current washers to recover soda.' },
  { title: '7. Residue filtration and dry stacking', tag: '450-FP-01', seconds: 11, text: 'Filter presses squeeze washed mud to about 78-79 % solids (public). The cake is dry-stacked on a lined area.' },
  { title: '8. Security filtration: red to white', tag: '420-FL-01', seconds: 11, text: 'Pressure filters catch the last fine mud. From here on, the process is "white": anything that passes ends up in the product.' },
  { title: '9. Precipitation', tag: '500-PR-01', seconds: 14, text: 'Cooled liquor is seeded with hydrate in tall agitated tanks. Over about a day, gibbsite grows on the seed: NaAl(OH)4 -> Al(OH)3 + NaOH.' },
  { title: '10. Classification', tag: '550-CY-01', seconds: 10, text: 'Hydrocyclones send coarse hydrate to product and fine hydrate back as seed.' },
  { title: '11. Evaporation', tag: '600-EV-01', seconds: 12, text: 'Spent liquor returns to digestion. On the way, falling-film evaporators remove the water that entered with wash water, keeping the liquor strong.' },
  { title: '12. Calcination', tag: '700-CL-01', seconds: 14, text: 'Gas suspension calciners heat washed hydrate to about 1,000 degC: 2Al(OH)3 -> Al2O3 + 3H2O. White alumina powder leaves through coolers.' },
  { title: '13. Storage and dispatch', tag: '750-SI-01', seconds: 10, text: 'Alumina is stored in silos and loaded onto rail wagons for smelters.' },
  { title: '14. Utilities', tag: '810-BL-01', seconds: 12, text: 'Coal-fired boilers and a turbine supply the steam and power; cooling towers remove the heat of precipitation and evaporator condensers.' },
];
