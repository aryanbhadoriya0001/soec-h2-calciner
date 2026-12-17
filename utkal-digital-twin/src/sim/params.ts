/**
 * Simulation parameters. EVERY value here is an illustrative assumption [A] chosen to give
 * plausible, self-consistent behaviour for a generic 2.0 Mtpa low-temperature (gibbsite) Bayer
 * refinery. None of them is an Utkal operating setpoint or design value. Where a value is
 * anchored to a public figure, the source id is given (see docs/references.md).
 *
 * Units used inside the simulation (engineering units, stated per symbol):
 *   mass flow t/h, volume flow m3/h, temperature degC, pressure bar(g) unless "abs",
 *   concentration g/L (= kg/m3), heat duty MW, time: dt in seconds, rates per hour.
 */
export const P = {
  // ---- basis ----
  /** Operating hours per year used to annualise t/h to Mtpa [A]. 240.3 t/h x 8322 h = 2.0 Mt. */
  hoursPerYear: 8322,

  // ---- 100 bauxite handling ----
  /** Average overland-conveyor delivery to the stockpile when running, t/h [A] (design 2,850 t/h, P07, runs part-time). */
  overlandAvg: 700,
  stockpileInit: 184800, // t, about 11 days at 700 t/h [A]
  stockpileCap: 260000, // t [A]

  // ---- 200 grinding and pre-desilication ----
  millCap: 420, // t/h bauxite per ball mill [A]
  pdsCap: 6300, // t bauxite equivalent held in PDS tanks at 100 % level (9 h; 4.5 h at the normal 50 %) [A]
  /** Level controller gain: mill feed trim per % level error, t/h per % [A]. */
  pdsLevelGain: 8,
  /** Desilication rate constant, 1/K, normalised to 4.5 h hold-up (50 % level) [A]. */
  desilK: 0.11,
  desilTmin: 70,

  // ---- 300 digestion ----
  liquorRatio: 4.38, // m3 spent liquor per t bauxite [A] (gives 3,066 m3/h at 700 t/h)
  availAl2O3: 0.36, // t extractable Al2O3 per t bauxite [A] (gibbsite, typical of East Coast bauxite range, L03)
  reactiveSiO2: 0.015, // t reactive silica per t bauxite [A]
  circuitCap: 1250, // m3/h liquor per digestion circuit [A]; three circuits (P05 says 3 LT circuits)
  qNominal: 3066, // m3/h, the liquor flow that heat-duty coefficients refer to [A]
  /** Slurry heat capacity rate per K expressed as steam: t/h steam per K at qNominal [A, from rho*cp]. */
  steamPerK: 5.96,
  digSteamLoss: 10, // t/h radiation and vent losses for three circuits [A]
  preheatIn: 75, // degC slurry entering the flash-heated heaters [A]
  preheatRise: 37.8, // K recovered by flash vapour heaters when clean [A]
  /** Heater fouling: decay (cleaning-in-service) rate 1/h and base growth calibrated to f_eq = 0.10. */
  foulDecay: 1 / 48,
  foulBase: 0.1,
  foulFault: 0.05, // extra fouling growth per hour at full fault severity [A]
  /** Boiling-point elevation of Bayer liquor: K per g/L caustic [A]. */
  bpePerC: 0.03,
  acEq145: 0.7, // equilibrium A/C at 145 degC, 230 g/L (calibrated, A)
  acEqdT: 0.0055,
  acEqdC: 0.0003,
  tauDig: 0.1, // h

  // ---- 400 clarification and 420 security filtration ----
  inertMud: 0.4, // t inert residue per t bauxite [A]
  dspPerSiO2: 2.6, // t DSP per t reactive silica [L08-style, A]
  ufCap: 450, // t/h dry mud underflow capacity [A]
  mudResidence: 4, // h of mud held in decanters at steady state [A]
  mudInvMax: 2600, // t mud at 100 % bed level [A]
  ofBase: 40, // mg/L overflow solids, clean operation [A]
  secFilterEff: 0.997, // fraction of solids removed [A]

  // ---- 450 residue ----
  cakeMoisture: 0.274, // t water per t dry mud in filter cake at ~78.5 % solids (P15 says 78-79 %)
  washLossC: 5, // g/L soda left in cake liquor after washing [A]

  // ---- 500 precipitation (second-order kinetics calibrated in docs/08) ----
  precipK: 5.5646,
  precipEa: 4000, // K (activation temperature) [A]
  precipEqA: 0.23,
  precipEqB: 0.03,
  precipDrop: 12, // K average temperature fall along the train [A]
  seedRef: 400,
  seedExp: 0.7,
  tanks: 12, // precipitators drawn in the model [A]
  tauPrecip: 1.5, // h
  tauSpent: 1, // h
  /** Green liquor temperature after the regenerative plate heat exchangers, degC [A]. */
  pheOut: 76,
  /** Liquor heat capacity rate at qNominal, MW per K [A]. */
  liquorMWperK: 3.55,
  settleRate: 15, // % per hour that solids settle in an unagitated tank [A]
  resuspendRate: 20, // % per hour [A]
  sandedLimit: 40, // % settled above which the agitator cannot restart [A]
  il04Delay: 600, // s agitator stopped before IL-04 isolates the tank (docs/03)

  // ---- 550 classification / 700 calcination / 750 storage ----
  hydratePerAlumina: 1.53, // t Al(OH)3 per t Al2O3 (stoichiometry 156.0/102.0 = 1.530, docs/07 C1)
  hydrateCap: 12000, // t hydrate storage [A]
  calcLineCap: 104, // t/h Al2O3 per GSC line (2,500 t/d, P10)
  calcInvGain: 8, // h, time to work off hydrate storage error [A]
  fuelBase: 2.75, // GJ/t Al2O3 at 1,000 degC and 8 % moisture [L06-style, A]
  siloCap: 60000, // t [A]
  dispatch: 240, // t/h shipped [A]

  // ---- 600 evaporation ----
  evapLineMax: 75, // t/h live steam per evaporator line [A]
  economyClean: 4.25, // t water per t steam, about 0.85 x 5 effects [L]
  liquorV0: 60000, // m3 circulating liquor at 50 % storage level [A]
  liquorSpan: 20000, // m3 for 100 % of storage-level span [A]
  /** Wash water per t of mud, t/t: calibrated so that the default case balances (tests/sim.test.ts). */
  washRatio: 1.7256,
  hydrateWash: 0.35, // t wash water per t Al2O3 [A]
  bauxiteMoisture: 0.08, // t water per t bauxite [A]
  hydrateMoisture: 0.123, // t water leaving with hydrate per t Al2O3 (about 8 % on hydrate) [A]
  washValveExtra: 300, // t/h extra wash water when the wash valve fails open [A]

  // ---- soda ----
  sodaPerSiO2: 1.03, // t Na2CO3 lost as DSP per t reactive silica [A, L08 form]
  makeupMax: 40, // t/h Na2CO3-eq [A]

  // ---- 810 steam and power ----
  boilerCap: 160, // t/h each, three boilers [A]
  otherSteam: 40, // t/h PDS heating, deaerator and other users [A]
  steamEnthalpy: 2.75, // GJ/t delivered [A]
  boilerEff: 0.85,
  coalGJ: 16, // GJ/t coal as fired [A]
  turbineMax: 90, // MW (P11 says 90 MW captive)
  turbinePerSteam: 0.19, // MW per t/h steam through back-pressure turbine [A]
  headerP: 10, // bar(g) process steam header nominal [A]

  // ---- 820 cooling water ----
  cwPumpCap: 4500, // m3/h per pump, three pumps [A]
  cwSupplyT: 32, // degC [A]
  condenserMWperSteam: 0.56, // MW of condenser duty per t/h evaporator steam [A]
  miscCoolMW: 6,
  cwMaxDT: 9, // K design temperature rise [A]
  /** Fill-temperature rise per unit of cooling shortfall (1 - r), K [A]. */
  fillPerShortfall: 40,
} as const;
