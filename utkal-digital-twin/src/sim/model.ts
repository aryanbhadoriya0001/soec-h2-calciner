/**
 * Lumped dynamic model of a generic low-temperature Bayer refinery (illustrative, basis [A]).
 * Equations are documented in docs/08-simulation-model.md. Every coefficient is in params.ts.
 *
 * This is a teaching model: it is built so that cause and effect are right in sign and of a
 * plausible size. It is NOT a validated plant model and it does NOT contain Utkal setpoints.
 */
import { P } from './params';
import { ATM, clamp, lag, psat, tsat } from './thermo';
import { piUpdate } from './pid';
import type {
  DynState, EquipState, EventRecord, FaultId, FaultState, Inputs, InterlockId, InterlockState, LoopMode,
} from './types';

export interface PlantData {
  t: number;
  inputs: Inputs;
  modes: { evap: LoopMode; makeup: LoopMode };
  makeupOut: number;
  equip: Record<string, EquipState>;
  faults: Record<FaultId, FaultState>;
  interlocks: Record<InterlockId, InterlockState>;
  dyn: DynState;
}

export type Emit = (e: Omit<EventRecord, 't'>) => void;

const AG = (i: number) => `500-AG-${String(i + 1).padStart(2, '0')}`;

export function initialDyn(): DynState {
  return {
    stockpile: P.stockpileInit,
    pdsInv: P.pdsCap * 0.5,
    pdsT: 98,
    fTrue: 700,
    foul: 0.1,
    tDig: 145,
    acPreg: 0.7,
    acSpent: 0.36,
    flashLevel: 50,
    mudInv: 1277,
    fe: 0.0082,
    tFill: 70,
    settled: Array(P.tanks).fill(0),
    stoppedFor: Array(P.tanks).fill(0),
    isolated: Array(P.tanks).fill(false),
    pH: 240,
    fines: 6,
    hydInv: P.hydrateCap * 0.5,
    tCalc: 1000,
    silo: P.siloCap * 0.5,
    V: P.liquorV0,
    Ms: (230 * P.liquorV0) / 1000,
    makeupI: 0,
    evapI: 0,
    descaleLeft: 0,
    residueTotal: 0,
  };
}

const run = (p: PlantData, k: string) => p.equip[k]?.run ?? false;
const count = (p: PlantData, keys: string[]) => keys.filter((k) => run(p, k)).length;
const sev = (p: PlantData, f: FaultId) => (p.faults[f].active ? p.faults[f].sev : 0);
const ilTripped = (p: PlantData, id: InterlockId) => p.interlocks[id].tripped;

/** Desilication efficiency (fraction of reactive silica converted to DSP in PDS):
 *  eta = 1 - exp(-k (T - Tmin) tau/4.5)  [A, first-order form; 4.5 h = PDS hold-up at 50 % level]. */
export function desilEfficiency(tPds: number, tauH: number): number {
  const x = P.desilK * Math.max(0, tPds - P.desilTmin) * (clamp(tauH, 0, 20) / 4.5);
  return 1 - Math.exp(-x);
}

/** Equilibrium A/C of gibbsite in Bayer liquor, linearised around 145 degC, 230 g/L [A]. */
export function acEquilibrium(tC: number, c: number): number {
  return P.acEq145 + P.acEqdT * (tC - 145) + P.acEqdC * (c - 230);
}

/** Spent A/C after the precipitation train, second-order kinetics [A, calibrated]:
 *  AC_s = eq + 1 / (1/(AC_p - eq) + k * S * f(T) * agit), S = (seed/400)^0.7,
 *  f(T) = exp(-E (1/(Tavg+273.15) - 1/331.15)), eq = 0.23 exp(0.03 (Tavg - 58)), Tavg = Tfill - 12. */
export function spentAC(acPreg: number, tFill: number, seed: number, agit: number): { ac: number; eq: number } {
  const tAvg = tFill - P.precipDrop;
  const eq = P.precipEqA * Math.exp(P.precipEqB * (tAvg - 58));
  if (acPreg <= eq || agit <= 0) return { ac: acPreg, eq };
  const fT = Math.exp(-P.precipEa * (1 / (tAvg + 273.15) - 1 / 331.15));
  const S = Math.max(0, seed / P.seedRef) ** P.seedExp;
  const ac = eq + 1 / (1 / (acPreg - eq) + P.precipK * S * fT * agit);
  return { ac, eq };
}

/** Calcined alumina quality vs calciner temperature [A, trends from L06]. */
export function aluminaQuality(tC: number) {
  return {
    loi: 0.75 * Math.exp(-(tC - 1000) / 55),
    alpha: 4 * Math.exp((tC - 1000) / 45),
    bet: 72 - 0.18 * (tC - 1000),
  };
}

/** Advance the plant by dt seconds and return the computed variable values. */
export function stepPlant(p: PlantData, dtS: number, emit: Emit): Record<string, number> {
  const d = p.dyn;
  const u = p.inputs;
  const h = dtS / 3600; // hours
  const v: Record<string, number> = {};

  // ---------- interlock initiators that depend on test forcing only ----------
  const testing = (id: InterlockId) => p.interlocks[id].testUntil > p.t;

  // ---------- 100 bauxite handling ----------
  const overland = run(p, '100-CV-02');
  const reclaim = run(p, '100-CV-04') && !ilTripped(p, 'IL-07') && d.stockpile > 0;
  const nMills = count(p, ['200-ML-01A', '200-ML-01B']);

  // ---------- 200 grinding and PDS ----------
  const pdsLevel = (100 * d.pdsInv) / P.pdsCap;
  const millTarget = u.feedRate + P.pdsLevelGain * (50 - pdsLevel);
  const millOut = reclaim ? clamp(millTarget, 0, nMills * P.millCap) : 0;
  d.stockpile = clamp(d.stockpile + ((overland ? P.overlandAvg : 0) - millOut) * h, 0, P.stockpileCap);

  // ---------- 300 digestion feed ----------
  const pumps = ['300-PU-01A', '300-PU-01B', '300-PU-01C'];
  const nCirc = Math.min(3, count(p, pumps) + (run(p, '300-PU-01S') ? 1 : 0));
  const bias = 0.18 * sev(p, 'ftBias'); // flowmeter reads low by up to 18 %
  const feedBlocked = ilTripped(p, 'IL-02') || pdsLevel < 3;
  const fMeasTarget = feedBlocked ? 0 : Math.min(u.feedRate, (nCirc * P.circuitCap) / P.liquorRatio);
  const fTrueTarget = fMeasTarget / (1 - bias);
  d.fTrue = lag(d.fTrue, fTrueTarget, h, 0.02);
  const fTrue = d.fTrue;
  const fMeas = fTrue * (1 - bias);
  const Q = P.liquorRatio * fMeas; // ratio controller acts on the (possibly wrong) measurement
  d.pdsInv = clamp(d.pdsInv + (millOut - fTrue) * h, 0, P.pdsCap * 1.02);

  // PDS temperature and desilication
  d.pdsT = lag(d.pdsT, u.slurryTemp, h, 0.5);
  const pdsTau = fTrue > 1 ? d.pdsInv / fTrue : 20;
  const desil = desilEfficiency(d.pdsT, pdsTau);
  const desil0 = desilEfficiency(98, 4.5);

  // Heater fouling: df/dt = a (1 - eta)/(1 - eta0) + fault - f/48 ; descaling removes it.
  const growth = (P.foulBase * P.foulDecay * (1 - desil)) / (1 - desil0) + P.foulFault * sev(p, 'hxFoul');
  d.foul = clamp(d.foul + (growth - P.foulDecay * d.foul) * h, 0, 0.95);
  if (d.descaleLeft > 0) {
    d.foul = Math.max(0.03, d.foul - 0.5 * h);
    d.descaleLeft = Math.max(0, d.descaleLeft - h);
  }
  const tPre = nCirc > 0 ? P.preheatIn + P.preheatRise * (1 - d.foul) : 60;

  // ---------- caustic concentration (from inventory) ----------
  const C = (1000 * d.Ms) / d.V;
  const bpe = P.bpePerC * C;
  const tTarget = tsat(u.digPressure + ATM) + bpe;
  const ks = Math.max(1e-6, (P.steamPerK * Q) / P.qNominal);
  const loss = (P.digSteamLoss * nCirc) / 3;
  const digNeed = nCirc > 0 ? ks * Math.max(0, tTarget - tPre) + loss : 0;

  // ---------- 810 steam supply and allocation ----------
  const boilers = ['810-BL-01A', '810-BL-01B', '810-BL-01C'];
  const nBoil = count(p, boilers);
  const steamCap = nBoil * P.boilerCap;
  const others = nBoil > 0 ? P.otherSteam : 0;
  const availDig = Math.max(0, steamCap - others);
  const digSteam = ilTripped(p, 'IL-01') ? 0 : Math.min(digNeed, availDig);
  const tAch = nCirc > 0 ? tPre + Math.max(0, digSteam - loss) / ks : 60;
  d.tDig = lag(d.tDig, Math.min(tTarget, tAch), h, P.tauDig);
  const digP = testing('IL-01') ? 4.6 : psat(d.tDig - bpe) - ATM;

  // ---------- digestion chemistry ----------
  const avail = P.availAl2O3 * fTrue; // t/h Al2O3 extractable
  const acEq = acEquilibrium(d.tDig, C);
  const acPot = Q > 1 ? d.acSpent + (avail * 1000) / (Q * C) : d.acSpent;
  d.acPreg = lag(d.acPreg, Math.min(acEq, acPot), h, 0.75);
  const extracted = Q > 1 ? Math.max(0, ((d.acPreg - d.acSpent) * Q * C) / 1000) : 0;
  const extraction = avail > 1 ? (100 * Math.min(extracted, avail)) / avail : 0;

  // flash tank level (rises only under the IL-02 test; nominal 50 %)
  d.flashLevel = lag(d.flashLevel, testing('IL-02') ? 97 : nCirc > 0 ? 50 : 20, h, 0.05);

  // ---------- 400 clarification ----------
  const mudIn = P.inertMud * fTrue + Math.max(0, avail - extracted) + P.dspPerSiO2 * P.reactiveSiO2 * fTrue;
  const block = sev(p, 'udBlock');
  const ufCap = P.ufCap * (1 - 0.6 * block) * (ilTripped(p, 'IL-03') ? 1.3 : 1);
  const mudOut = Math.min(ufCap, d.mudInv / P.mudResidence);
  d.mudInv = Math.max(0, d.mudInv + (mudIn - mudOut) * h);
  const bed = (100 * d.mudInv) / P.mudInvMax;
  const torque = testing('IL-03') ? 92 : 10 + 0.8 * bed - (ilTripped(p, 'IL-03') ? 15 : 0);
  const ofSolids = P.ofBase + 6 * Math.max(0, bed - 55);
  d.residueTotal += mudOut * h;

  // ---------- 420 security filtration ----------
  const filters = ['420-FL-01A', '420-FL-01B', '420-FL-01C', '420-FL-01D'];
  const nFilt = count(p, filters);
  const tear = sev(p, 'filterTear');
  // cloth deterioration affects filter A only; filtrate is the flow-weighted mix of running filters
  let effSum = 0;
  let dpMin = Infinity;
  filters.forEach((k, i) => {
    if (!run(p, k)) return;
    const torn = i === 0 ? tear : 0;
    effSum += P.secFilterEff - 0.37 * torn;
    dpMin = Math.min(dpMin, 120 * (Q / P.qNominal) * (3 / nFilt) * (1 - 0.6 * torn));
  });
  const eff = nFilt > 0 ? effSum / nFilt : 0;
  const filtrate = ofSolids * (1 - eff);
  const filterDP = nFilt > 0 ? dpMin : 0;
  d.fe = lag(d.fe, 0.008 + 0.0005 * filtrate, h, 2);

  // ---------- 820 cooling water ----------
  const cwPumps = ['820-PU-01A', '820-PU-01B', '820-PU-01C'];
  const cwFlow = Math.min(u.cwFlow, count(p, cwPumps) * P.cwPumpCap);
  const cwCapMW = (cwFlow * 4.186 * P.cwMaxDT) / 3600;

  // ---------- 600 evaporation (steam demand before cooling check) ----------
  const evapLines = ['600-EV-01A', '600-EV-01B', '600-EV-01C'];
  const nEvap = count(p, evapLines);
  const liquorLevel = 50 + (100 * (d.V - P.liquorV0)) / P.liquorSpan;
  let evapSP = u.evapSteam;
  if (p.modes.evap === 'AUTO') {
    const st = { I: d.evapI };
    evapSP = piUpdate(st, liquorLevel - u.levelSP, h, { kp: 6, ti: 1.5, bias: 137, lo: 0, hi: 225 });
    d.evapI = st.I;
  }
  const availEvap = Math.max(0, steamCap - others - digSteam);
  const evapSteam = Math.min(evapSP, nEvap * P.evapLineMax, availEvap);

  // ---------- 500 precipitation ----------
  const precipDutyReq = P.liquorMWperK * (Q / P.qNominal) * Math.max(0, P.pheOut - u.fillTemp);
  const condDuty = P.condenserMWperSteam * evapSteam;
  const cwDemand = precipDutyReq + condDuty + P.miscCoolMW;
  const r = cwDemand > 0 ? Math.min(1, cwCapMW / cwDemand) : 1;
  const fillTarget = Math.min(u.fillTemp + (1 - r) * P.fillPerShortfall, Math.max(u.fillTemp, P.pheOut + 6));
  d.tFill = lag(d.tFill, fillTarget, h, 0.3);

  // agitators, settling and IL-04
  let agitN = 0;
  let inService = 0;
  for (let i = 0; i < P.tanks; i++) {
    const on = run(p, AG(i));
    if (on) {
      d.stoppedFor[i] = 0;
      d.settled[i] = Math.max(0, d.settled[i] - P.resuspendRate * h);
    } else {
      d.stoppedFor[i] += dtS;
      d.settled[i] = Math.min(100, d.settled[i] + P.settleRate * h);
    }
    if (!d.isolated[i]) {
      inService++;
      if (on) agitN++;
    }
  }
  const agitEff = agitN / P.tanks;
  const { ac: acSpentSS, eq: precipEq } = spentAC(d.acPreg, d.tFill, u.seed, agitEff);
  d.acSpent = lag(d.acSpent, acSpentSS, h, P.tauSpent);
  const yieldKg = C * Math.max(0, d.acPreg - d.acSpent);
  d.pH = lag(d.pH, (yieldKg * Q) / 1000, h, P.tauPrecip);
  d.fines = lag(d.fines, clamp(6 + 0.5 * (70 - d.tFill) + 3 * (u.seed / P.seedRef - 1), 1, 40), h, 2);

  // ---------- 700 calcination ----------
  let nCalc = 0;
  (['A', 'B', 'C'] as const).forEach((L) => {
    if (run(p, `700-CL-01${L}`) && run(p, `700-FN-01${L}`)) nCalc++;
  });
  const calcCap = nCalc * P.calcLineCap;
  const calcFeed = clamp(d.pH + (d.hydInv - P.hydrateCap * 0.5) / (P.hydratePerAlumina * P.calcInvGain), 0, calcCap);
  d.hydInv = clamp(d.hydInv + P.hydratePerAlumina * (d.pH - calcFeed) * h, 0, P.hydrateCap * 1.02);
  d.tCalc = lag(d.tCalc, nCalc > 0 ? u.calcTemp : 200, h, nCalc > 0 ? 0.1 : 0.6);
  const q = aluminaQuality(d.tCalc);
  const fuelPerT = P.fuelBase + 0.0035 * (d.tCalc - 1000);
  const calcFuel = calcFeed * fuelPerT; // GJ/h
  const o2 = testing('IL-05') ? 0.4 : nCalc > 0 ? 2.5 : 20.9;
  const dispatchRate = d.silo > 0 ? P.dispatch : 0;
  d.silo = clamp(d.silo + (calcFeed - dispatchRate) * h, 0, P.siloCap);

  // ---------- 600 evaporation result and water balance ----------
  // condenser vacuum is lost when cooling water is short [A]
  const economy = P.economyClean * clamp(1 - 2.5 * (1 - r), 0.4, 1);
  const evapWater = evapSteam * economy;
  const makeupNeed = P.sodaPerSiO2 * P.reactiveSiO2 * fTrue + (P.cakeMoisture * mudOut * P.washLossC) / 1000;
  let makeup: number;
  if (p.modes.makeup === 'AUTO') {
    const st = { I: d.makeupI };
    makeup = piUpdate(st, u.causticSP - C, h, { kp: 2, ti: 4, bias: makeupNeed, lo: 0, hi: P.makeupMax });
    d.makeupI = st.I;
  } else {
    makeup = clamp(p.makeupOut, 0, P.makeupMax);
  }
  const naoh = (makeup * 80) / 106; // t/h NaOH (100 % basis) equivalent of Na2CO3
  const washExtra = P.washValveExtra * sev(p, 'washValve');
  const wIn = P.washRatio * mudOut + P.hydrateWash * d.pH + P.bauxiteMoisture * fTrue + naoh + washExtra;
  const wOut = P.cakeMoisture * mudOut + P.hydrateMoisture * calcFeed + evapWater;
  d.V = Math.max(1000, d.V + (wIn - wOut) * h);
  d.Ms = Math.max(1, d.Ms + (makeup - makeupNeed) * h);

  // ---------- utilities totals ----------
  const steamDemandReq = others + digNeed + Math.min(evapSP, nEvap * P.evapLineMax);
  const steamSupply = others + digSteam + evapSteam;
  const deficit = Math.max(0, steamDemandReq - steamCap);
  // header pressure sags when requested steam exceeds boiler capacity [A]
  const headerP = nBoil > 0 ? Math.max(2, P.headerP - (12 * deficit) / Math.max(steamCap, 1)) : 0;
  const condCond = testing('IL-08') ? 60 : 4;
  const condDiverted = ilTripped(p, 'IL-08');
  const steamFuel = (steamSupply * P.steamEnthalpy) / P.boilerEff * (condDiverted ? 1.04 : 1); // GJ/h
  const coal = steamFuel / P.coalGJ;
  const gen = nBoil > 0 ? Math.min(P.turbineMax, P.turbinePerSteam * steamSupply) : 0;
  const power = 25 + 6 * nMills + 2.5 * nCirc + 0.35 * agitN + 1.5 * count(p, cwPumps) + 3 * nCalc + 1.2 * nEvap + 0.5 * nFilt;
  const cwReturn = cwFlow > 0 ? P.cwSupplyT + (Math.min(cwDemand, cwCapMW * 1.4) * 3600) / (cwFlow * 4.186) : 60;
  const ctEvap = 1.5 * Math.min(cwDemand, cwCapMW); // t/h evaporation in cooling towers (~2.4 GJ/t latent)
  const ctMakeup = ctEvap * 1.3; // incl. blowdown
  const boilerMakeup = 0.05 * steamSupply + (condDiverted ? 0.6 * (digSteam + evapSteam) : 0);
  const condReuse = Math.min(evapWater * 0.9, wIn);
  const processFresh = Math.max(0, wIn - condReuse);

  // ---------- interlock initiators ----------
  const causes: Record<InterlockId, [boolean, string]> = {
    'IL-01': [digP >= 4.4, `Digester pressure ${digP.toFixed(2)} bar(g) >= 4.4`],
    'IL-02': [d.flashLevel >= 90, `Flash tank level ${d.flashLevel.toFixed(0)} % >= 90`],
    'IL-03': [torque >= 85, `Rake torque ${torque.toFixed(0)} % >= 85`],
    'IL-04': [d.stoppedFor.some((s, i) => s >= P.il04Delay && !d.isolated[i]), 'Precipitator agitator stopped > 10 min'],
    'IL-05': [o2 <= 0.5, `Calciner O2 ${o2.toFixed(1)} % <= 0.5 (or flame failure)`],
    'IL-06': [testing('IL-06'), 'ID fan trip signal'],
    'IL-07': [testing('IL-07'), 'Reclaim conveyor pull-cord operated'],
    'IL-08': [condCond >= 30, `Condensate conductivity ${condCond.toFixed(0)} uS/cm >= 30`],
  };
  for (const id of Object.keys(causes) as InterlockId[]) {
    const il = p.interlocks[id];
    const [c, detail] = causes[id];
    il.cause = c;
    if (c && !il.tripped) {
      il.tripped = true;
      il.at = p.t;
      il.detail = detail;
      emit({ kind: 'trip', text: `${id} tripped: ${detail}` });
      if (id === 'IL-04') {
        d.stoppedFor.forEach((s, i) => {
          if (s >= P.il04Delay) d.isolated[i] = true;
        });
      }
    }
  }

  // ---------- outputs ----------
  const prod = calcFeed;
  Object.assign(v, {
    stockpileDays: millOut > 1 ? d.stockpile / (millOut * 24) : d.stockpile / (u.feedRate * 24),
    stockpile: d.stockpile,
    millFeed: millOut,
    millsRunning: nMills,
    pdsLevel,
    pdsTemp: d.pdsT,
    desil: 100 * desil,
    digFeed: fMeas,
    digFeedTrue: fTrue,
    reconErr: fMeas > 1 ? (100 * (fTrue - fMeas)) / fMeas : 0,
    liquorFlow: Q,
    circuits: nCirc,
    digTemp: d.tDig,
    digTempSP: tTarget,
    digPress: digP,
    liveSteam: digSteam,
    digSteamNeed: digNeed,
    preheatT: tPre,
    fouling: 100 * d.foul,
    acPreg: d.acPreg,
    acEq,
    extraction,
    extracted,
    flashLevel: d.flashLevel,
    mudRate: mudIn,
    mudOut,
    bedLevel: bed,
    rakeTorque: torque,
    ofSolids,
    filtersRunning: nFilt,
    filtrate,
    filterDP,
    fillTemp: d.tFill,
    seed: u.seed,
    acSpent: d.acSpent,
    precipEq,
    supersat: d.acPreg - precipEq,
    yield: yieldKg,
    agitators: agitN,
    tanksInService: inService,
    maxSettled: Math.max(...d.settled),
    precipDuty: precipDutyReq * r,
    hydrateRate: d.pH * P.hydratePerAlumina,
    hydratePH: d.pH,
    fines: d.fines,
    hydInv: (100 * d.hydInv) / P.hydrateCap,
    calcLines: nCalc,
    calcFeed,
    calcTemp: d.tCalc,
    loi: q.loi,
    alpha: q.alpha,
    bet: q.bet,
    fe2o3: d.fe,
    o2,
    fuelPerT,
    calcFuel,
    siloLevel: (100 * d.silo) / P.siloCap,
    evapSteam,
    evapSP,
    evapLines: nEvap,
    economy,
    evapWater,
    liquorLevel,
    caustic: C,
    makeup,
    naoh,
    makeupNeed,
    causticUse: prod > 1 ? (1000 * (makeupNeed * 80) / 106) / prod : 0,
    wIn,
    wOut,
    washWater: P.washRatio * mudOut + washExtra,
    washExtra,
    cakeWater: P.cakeMoisture * mudOut,
    hydrateWater: P.hydrateMoisture * calcFeed,
    boilers: nBoil,
    steamCap,
    steamSupply,
    steamDemand: steamDemandReq,
    otherSteam: others,
    headerP,
    coal,
    steamFuel,
    gen,
    power,
    powerNet: gen - power,
    cwFlow,
    cwCap: cwCapMW,
    cwDemand,
    cwRatio: r,
    cwReturn,
    condDuty: condDuty * r,
    condCond,
    ctMakeup,
    boilerMakeup,
    condReuse,
    processFresh,
    rawWater: processFresh + ctMakeup + boilerMakeup,
    production: prod,
    productionMtpa: (prod * P.hoursPerYear) / 1e6,
    energySteam: prod > 1 ? steamFuel / prod : 0,
    energyCalc: prod > 1 ? calcFuel / prod : 0,
    energyTotal: prod > 1 ? (steamFuel + calcFuel) / prod : 0,
    powerPerT: prod > 1 ? (1000 * power) / prod : 0,
    waterPerT: prod > 1 ? (processFresh + ctMakeup + boilerMakeup) / prod : 0,
    residueTotal: d.residueTotal,
    // closure terms (accumulation included) - see tests/sim.test.ts
    alBalanceIn: avail,
    alBalanceToLiquor: extracted,
    alBalanceToMud: Math.max(0, avail - extracted),
  });
  return v;
}
