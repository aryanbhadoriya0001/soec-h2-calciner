/**
 * Process-safety teaching calculators and worksheets (conceptual, non-procedural).
 * Everything here is for training: generic failure data, generic targets and simplified screening equations.
 * Nothing here is a design basis, a site risk assessment or an operating/emergency instruction.
 *
 *  - LOPA: f_mitigated = f_IE * prod(PFD_IPL) * prod(conditional modifiers)    [CCPS, LOPA (2001)]
 *  - SIS PFDavg (low demand, simplified, MTTR neglected)                          [IEC 61508-6 simplified]
 *      1oo1: lDU*TI/2;  1oo2: (lDU*TI)^2/3 + beta*lDU*TI/2;  2oo3: (lDU*TI)^2 + beta*lDU*TI/2
 *  - Relief area (gas/vapour, critical flow)                                       [API 520 Part I]
 *      A[mm2] = W[kg/h] / (C*Kd*P1[kPa a]*Kb*Kc) * sqrt(T[K]*Z/M),  C = 0.03948*sqrt(k*(2/(k+1))^((k+1)/(k-1)))
 *  - Pool fire heat input to a wetted vessel                                       [API 521]
 *      Q[W] = 43 200*F*A^0.82 (adequate drainage) or 70 900*F*A^0.82 (otherwise), A = wetted area m2
 *  - Flare radiation, point-source screening                                       [API 521]
 *      K = tau*F*Q / (4*pi*D^2)
 */
import { SimError } from "../core/errors";

// ------------------------------------------------------------------ LOPA
/** Generic initiating-event frequencies (per year) and IPL PFDs; typical published screening values [L: CCPS 2001]. */
export const IE_LIBRARY = [
  { id: "bpcs", name: "BPCS control loop failure", f: 0.1 },
  { id: "pumpseal", name: "Pump seal failure", f: 0.1 },
  { id: "hosefail", name: "Unloading hose failure (per year of use)", f: 0.1 },
  { id: "operr", name: "Operator error (routine task, ~once a month)", f: 0.1 },
  { id: "cwfail", name: "Loss of cooling water (utility failure)", f: 0.1 },
  { id: "pipeleak", name: "Small pipe leak (per 100 m)", f: 1e-3 },
  { id: "vesselrup", name: "Pressure vessel catastrophic failure", f: 1e-6 },
];
export const IPL_LIBRARY = [
  { id: "bpcs", name: "Independent BPCS control loop", pfd: 0.1 },
  { id: "alarm", name: "Alarm with operator response (> 10 min available)", pfd: 0.1 },
  { id: "psv", name: "Relief valve (clean service)", pfd: 0.01 },
  { id: "rupture", name: "Rupture disc", pfd: 0.01 },
  { id: "sil1", name: "SIF, SIL 1", pfd: 0.1 },
  { id: "sil2", name: "SIF, SIL 2", pfd: 0.01 },
  { id: "sil3", name: "SIF, SIL 3", pfd: 0.001 },
  { id: "dike", name: "Dike / bund (passive)", pfd: 0.01 },
  { id: "flamearr", name: "Flame arrester", pfd: 0.1 },
  { id: "checkvalve", name: "Check valve (single)", pfd: 1 },
];
export const CONDITIONAL = [
  { id: "ignition", name: "Probability of ignition", p: 0.1 },
  { id: "presence", name: "Probability of person present", p: 0.5 },
  { id: "fatal", name: "Probability of fatal injury", p: 0.5 },
];
export const TOLERABLE = { fatality: 1e-5, majorRelease: 1e-4, note: "Illustrative corporate criteria [A]; real criteria are set by the operator and regulator." };

export interface LopaInput { ieFreq: number; ipls: { name: string; pfd: number; independent: boolean; auditable: boolean }[]; modifiers: { name: string; p: number }[]; target: number }
/** f_mitigated = f_IE * prod(PFD of valid IPLs) * prod(modifiers); RRF needed from an extra SIF = f_mit / target. */
export function lopa(inp: LopaInput) {
  if (!(inp.ieFreq > 0)) throw new SimError("lopa", "initiating event frequency must be positive");
  for (const i of inp.ipls) if (!(i.pfd > 0 && i.pfd <= 1)) throw new SimError("lopa", `PFD of ${i.name} must be in (0, 1]`);
  const steps: { label: string; factor: number; running: number; credited: boolean }[] = [{ label: "Initiating event", factor: inp.ieFreq, running: inp.ieFreq, credited: true }];
  let f = inp.ieFreq;
  for (const m of inp.modifiers) { f *= m.p; steps.push({ label: m.name, factor: m.p, running: f, credited: true }); }
  for (const i of inp.ipls) {
    const ok = i.independent && i.auditable;
    if (ok) f *= i.pfd;
    steps.push({ label: i.name + (ok ? "" : " (not credited: not independent/auditable)"), factor: ok ? i.pfd : 1, running: f, credited: ok });
  }
  const gap = (f / inp.target) * (1 - 1e-9); // tolerance so an exact decade (RRF 100) maps to the lower SIL
  const sil = gap <= 1 ? 0 : gap <= 10 ? 1 : gap <= 100 ? 2 : gap <= 1000 ? 3 : 4;
  return { mitigated: f, target: inp.target, meets: f <= inp.target, rrfRequired: Math.max(1, gap), silRequired: sil, steps };
}

// ------------------------------------------------------------------ SIS PFDavg
export type Voting = "1oo1" | "1oo2" | "2oo2" | "2oo3";
/** Simplified low-demand PFDavg (IEC 61508-6, repair time neglected). lambdaDU per hour, TI hours. */
export function pfdAvg(voting: Voting, lambdaDU: number, TI: number, beta = 0.05) {
  if (lambdaDU < 0 || TI <= 0) throw new SimError("sis", "failure rate must be >= 0 and proof-test interval > 0");
  const x = lambdaDU * TI;
  const ccf = beta * x / 2;
  switch (voting) {
    case "1oo1": return x / 2;
    case "1oo2": return ((1 - beta) * x) ** 2 / 3 + ccf;
    case "2oo2": return x; // either channel failing dangerously defeats the function
    case "2oo3": return ((1 - beta) * x) ** 2 + ccf;
  }
}
export const silOf = (pfd: number) => (pfd >= 0.1 ? 0 : pfd >= 0.01 ? 1 : pfd >= 1e-3 ? 2 : pfd >= 1e-4 ? 3 : 4);
/** Spurious-trip rate (per year) for a channel safe-failure rate lambdaS per hour. */
export function spuriousTripRate(voting: Voting, lambdaS: number, MTTR = 8) {
  const l = lambdaS * 8760;
  switch (voting) {
    case "1oo1": return l;
    case "1oo2": return 2 * l;
    case "2oo2": return 2 * l * (lambdaS * MTTR);
    case "2oo3": return 6 * l * (lambdaS * MTTR);
  }
}
/** PFD over time between proof tests (saw-tooth) for plotting: instantaneous PFD(t) of 1oo1 = 1 - exp(-lDU t). */
export function pfdSawtooth(voting: Voting, lambdaDU: number, TI: number, years = 4, beta = 0.05) {
  const pts: [number, number][] = [];
  const n = 400;
  for (let k = 0; k <= n; k++) {
    const t = (k / n) * years * 8760, tau = t % TI;
    const q = 1 - Math.exp(-(1 - beta) * lambdaDU * tau), qc = 1 - Math.exp(-beta * lambdaDU * tau);
    const p = voting === "1oo1" ? 1 - Math.exp(-lambdaDU * tau) : voting === "1oo2" ? q * q + qc : voting === "2oo2" ? 1 - (1 - q) ** 2 * (1 - qc) : 3 * q * q - 2 * q ** 3 + qc;
    pts.push([t / 8760, p]);
  }
  return pts;
}

// ------------------------------------------------------------------ relief sizing (API 520, gas/vapour, critical)
export function reliefArea(W_kgph: number, P1_kPaA: number, T_K: number, M: number, k = 1.3, Z = 1, Kd = 0.975, Kb = 1, Kc = 1) {
  if (W_kgph <= 0 || P1_kPaA <= 0 || T_K <= 0 || M <= 0 || k <= 1) throw new SimError("relief", "invalid relief inputs");
  const C = 0.03948 * Math.sqrt(k * (2 / (k + 1)) ** ((k + 1) / (k - 1)));
  const A = (W_kgph / (C * Kd * P1_kPaA * Kb * Kc)) * Math.sqrt((T_K * Z) / M);
  // API 526 standard orifice letters (effective areas, mm2)
  const ORIF: [string, number][] = [["D", 71], ["E", 126], ["F", 198], ["G", 325], ["H", 506], ["J", 830], ["K", 1186], ["L", 1841], ["M", 2323], ["N", 2800], ["P", 4116], ["Q", 7129], ["R", 10323], ["T", 16774]];
  const pick = ORIF.find(([, a]) => a >= A);
  return { C, areaMm2: A, orifice: pick ? pick[0] : "> T (multiple valves)", orificeArea: pick ? pick[1] : NaN };
}
/** API 521 pool-fire heat input and relief load: W = Q / latent heat. */
export function fireCase(wettedArea_m2: number, latent_kJkg: number, drainage = true, F = 1) {
  if (wettedArea_m2 <= 0 || latent_kJkg <= 0) throw new SimError("relief", "invalid fire-case inputs");
  const Q = (drainage ? 43200 : 70900) * F * wettedArea_m2 ** 0.82; // W
  return { Q_W: Q, reliefKgph: (Q / (latent_kJkg * 1e3)) * 3600 };
}

// ------------------------------------------------------------------ flare radiation (screening)
export const RAD_LIMITS = [
  { K: 1.58, text: "Continuous exposure of personnel with appropriate clothing" },
  { K: 4.73, text: "Short exposure (a few minutes) of personnel with appropriate clothing" },
  { K: 6.31, text: "Very short exposure (up to about 1 minute)" },
  { K: 9.46, text: "Maximum at any location where personnel have access; escape only" },
]; // kW/m2, API 521 guidance values [L]
export function flareRadiation(Q_MW: number, F = 0.25, tau = 0.85) {
  return RAD_LIMITS.map((l) => ({ ...l, distance_m: Math.sqrt((tau * F * Q_MW * 1e3) / (4 * Math.PI * l.K)) }));
}

// ------------------------------------------------------------------ worksheets (qualitative, generic)
export interface HazopRow { node: string; parameter: string; guideword: string; deviation: string; causes: string[]; consequences: string[]; safeguards: string[]; recommendations: string[]; severity: number; likelihood: number }
export const HAZOP: HazopRow[] = [
  { node: "CDU crude charge heater", parameter: "Flow", guideword: "Less / No", deviation: "Low pass flow through heater coils", causes: ["Charge pump trip or wear", "Pass flow control valve fails closed", "Plugged coil (coking)"], consequences: ["Coil overheating, tube rupture and heater fire", "Coking of tubes"], safeguards: ["Low pass-flow alarm", "Low-low pass flow SIF trips burners (conceptual)", "Tube skin thermocouples"], recommendations: ["Verify pass-flow SIF independence from control loop", "Review tube-skin alarm settings"], severity: 5, likelihood: 3 },
  { node: "CDU overhead system", parameter: "Pressure", guideword: "More", deviation: "High overhead pressure", causes: ["Loss of overhead cooling (fan trip, CW failure)", "Light crude or high stripping steam", "Reflux drum outlet blocked"], consequences: ["Column overpressure", "Flooding, off-spec products", "Relief to flare"], safeguards: ["Pressure controller and high-pressure alarm", "Relief valves to flare (sized for cooling failure)"], recommendations: ["Confirm relief scenario covers total cooling failure"], severity: 4, likelihood: 3 },
  { node: "Desalter", parameter: "Level (interface)", guideword: "More", deviation: "High water interface level", causes: ["Interface controller failure", "Emulsion (tight crude, high fines)", "Excess wash water"], consequences: ["Water carry-over to preheat and furnace", "Pressure surge from water flashing", "Higher chloride, overhead corrosion"], safeguards: ["Interface level alarm", "Independent interface probe", "Chloride monitoring in overhead water"], recommendations: ["Add demulsifier dosing review for heavy crudes"], severity: 3, likelihood: 3 },
  { node: "FCC reactor / regenerator", parameter: "Pressure differential", guideword: "Reverse", deviation: "Flow reversal across slide valve (catalyst / hydrocarbon backflow)", causes: ["Loss of slide-valve differential", "Regenerator pressure upset", "Air blower trip"], consequences: ["Hydrocarbon into regenerator (explosion hazard) or air into reactor", "Major loss of containment"], safeguards: ["Low differential-pressure alarms", "Reversal-protection SIF (conceptual)", "Emergency steam"], recommendations: ["Verify SIF response time against reversal time"], severity: 5, likelihood: 2 },
  { node: "FCC regenerator", parameter: "Temperature", guideword: "More", deviation: "Afterburn in dilute phase / cyclones", causes: ["Excess air", "Partial-burn upset", "Low catalyst circulation"], consequences: ["Cyclone and plenum overheating", "Mechanical damage"], safeguards: ["Dilute-phase temperature alarms", "Excess-O2 controller"], recommendations: ["Review afterburn alarm deadband"], severity: 4, likelihood: 3 },
  { node: "Hydrotreater reactor", parameter: "Temperature", guideword: "More", deviation: "Temperature excursion (runaway)", causes: ["Loss of quench H2", "Feed with high olefins", "Inlet temperature controller failure"], consequences: ["Catalyst damage", "Reactor wall overtemperature, loss of containment of H2 at high pressure"], safeguards: ["Multiple bed thermocouples with high alarms", "Emergency depressuring (conceptual)"], recommendations: ["Confirm depressuring rate criterion"], severity: 5, likelihood: 2 },
  { node: "Amine / sour water and SRU", parameter: "Composition", guideword: "As well as", deviation: "H2S release to atmosphere", causes: ["Flange or seal leak", "Overpressure of sour water tank", "SRU trip with acid gas to flare"], consequences: ["Toxic exposure (H2S)", "SO2 emissions"], safeguards: ["H2S detectors with alarms", "Personal monitors", "Acid-gas flare"], recommendations: ["Review detector coverage around stripper"], severity: 5, likelihood: 2 },
  { node: "Steam cracker furnace", parameter: "Flow", guideword: "Less", deviation: "Loss of dilution steam", causes: ["Steam header upset", "Control valve failure"], consequences: ["Rapid coking, tube overheating", "Furnace trip"], safeguards: ["Low steam-to-hydrocarbon ratio alarm", "Trip on low ratio (conceptual)"], recommendations: [], severity: 4, likelihood: 2 },
  { node: "Product tank farm", parameter: "Level", guideword: "More", deviation: "Tank overfill", causes: ["Level gauge failure", "Line-up error", "Receipt rate higher than expected"], consequences: ["Overflow of flammable liquid, vapour cloud (cf. Buncefield 2005)"], safeguards: ["Independent high-level switch", "2oo3 high-high level trip closing inlet (demo interlock I-951)", "Bund"], recommendations: ["Treat overfill protection as a SIF with a SIL target"], severity: 5, likelihood: 2 },
  { node: "Hydrogen header", parameter: "Pressure", guideword: "Less", deviation: "Low H2 header pressure", causes: ["SMR trip or limit", "Large consumer step"], consequences: ["Hydrotreater H2 partial pressure falls, off-spec diesel", "Catalyst coking"], safeguards: ["Header pressure alarm", "Consumer shedding priority"], recommendations: [], severity: 2, likelihood: 4 },
];
export const riskRank = (s: number, l: number) => (s * l >= 15 ? "High" : s * l >= 8 ? "Medium" : "Low");

export const HAZID = [
  { area: "Crude & product tank farm", hazards: ["Flammable inventory", "Tank overfill", "Boil-over (crude tanks)", "Lightning"], controls: ["Bunding, foam systems", "Independent overfill protection", "Floating roofs and seal maintenance"] },
  { area: "CDU / VDU", hazards: ["Hot oil above autoignition", "Corrosion (HCl in overhead, naphthenic acid)", "Furnace explosion"], controls: ["Corrosion monitoring and inhibitor", "Burner management system", "Remote isolation valves"] },
  { area: "FCC", hazards: ["Catalyst flow reversal", "CO-rich flue gas", "Hot catalyst release"], controls: ["Differential-pressure SIF", "CO boiler / full burn", "Refractory inspection"] },
  { area: "Hydroprocessing (HDT, HCU)", hazards: ["High-pressure hydrogen", "H2S", "Temperature runaway", "High temperature hydrogen attack"], controls: ["Emergency depressuring", "Material selection (Nelson curves, API 941)", "Gas detection"] },
  { area: "Sulphur & sour water", hazards: ["H2S toxicity", "Liquid sulphur fire", "SO2"], controls: ["Fixed H2S detection", "Pit sweep and degassing", "Tail-gas treatment"] },
  { area: "Steam cracker & olefins", hazards: ["Light hydrocarbons (ethylene: wide flammability)", "Cryogenic temperatures (brittle fracture)", "Acetylene decomposition"], controls: ["Low-temperature materials", "Acetylene hydrogenation control", "Flare capacity"] },
  { area: "Polymer plants", hazards: ["Runaway polymerisation", "Dust explosion (powder)", "Pyrophoric catalysts (alkyls)"], controls: ["Kill system", "Dust control and inerting", "Catalyst handling procedures"] },
  { area: "Utilities & flare", hazards: ["Flare radiation", "Boiler explosion", "Legionella (cooling towers)"], controls: ["Sterile area around flare", "Burner management", "Water treatment"] },
];

export interface BowTie { top: string; hazard: string; threats: { name: string; barriers: string[] }[]; consequences: { name: string; barriers: string[] }[]; escalation: string[] }
export const BOWTIES: BowTie[] = [
  {
    hazard: "Hydrocarbon at high pressure and temperature (hydrotreater loop)", top: "Loss of containment from the reactor loop",
    threats: [
      { name: "Corrosion / high temperature hydrogen attack", barriers: ["Material selection (API 941)", "Inspection programme", "Corrosion monitoring"] },
      { name: "Overpressure", barriers: ["Pressure control", "High-pressure alarm", "Relief valve to flare"] },
      { name: "Temperature runaway", barriers: ["Bed temperature control", "High temperature alarms", "Emergency depressuring"] },
      { name: "Flange or seal failure", barriers: ["Bolt-tightening procedure", "Leak detection"] },
    ],
    consequences: [
      { name: "Jet fire", barriers: ["Gas detection", "Remote isolation", "Fireproofing", "Firewater deluge"] },
      { name: "Vapour cloud explosion", barriers: ["Gas detection", "Ignition control", "Blast-resistant control room"] },
      { name: "Toxic H2S exposure", barriers: ["H2S detection", "Escape sets", "Muster"] },
    ],
    escalation: ["Detector bypassed during maintenance", "Deluge valve not tested"],
  },
  {
    hazard: "Flammable liquid inventory (gasoline tank)", top: "Tank overfill",
    threats: [
      { name: "Level gauge failure (frozen reading)", barriers: ["Independent high-level switch", "2oo3 high-high trip (I-951)"] },
      { name: "Receipt line-up error", barriers: ["Receipt planning check", "High-level alarm"] },
    ],
    consequences: [
      { name: "Vapour cloud and explosion", barriers: ["Bund", "Gas detection", "Ignition control"] },
      { name: "Pool fire", barriers: ["Foam system", "Bund", "Fire brigade response"] },
      { name: "Soil and groundwater contamination", barriers: ["Impermeable bund", "Drain isolation"] },
    ],
    escalation: ["Common-cause failure of all level transmitters", "Bund drain left open"],
  },
];

export const GAS_DETECTION = [
  { gas: "Hydrocarbons", principle: "Catalytic bead or infrared (point); open-path infrared", alarm: "Typically ~20 % LEL (low) and ~60 % LEL (high) [A]", note: "LEL of methane ~5 vol%, of hydrogen ~4 vol%" },
  { gas: "Hydrogen sulphide", principle: "Electrochemical or metal-oxide", alarm: "Low single-digit ppm (low) and ~10 ppm (high) [A]", note: "Toxic; olfactory fatigue above ~100 ppm" },
  { gas: "Hydrogen", principle: "Catalytic bead (infrared cannot see H2)", alarm: "% LEL basis [A]", note: "Very wide flammability range 4-75 vol%; nearly invisible flame" },
  { gas: "Carbon monoxide", principle: "Electrochemical", alarm: "Tens of ppm [A]", note: "FCC flue gas, furnaces" },
];
export const HAZARDOUS_AREAS = [
  { zone: "Zone 0", definition: "Explosive atmosphere present continuously or for long periods", example: "Vapour space inside a fixed-roof tank" },
  { zone: "Zone 1", definition: "Likely to occur in normal operation occasionally", example: "Around pump seals, sample points, vents" },
  { zone: "Zone 2", definition: "Not likely in normal operation; if it occurs, only for a short period", example: "Around flanges and valves in a well-ventilated process area" },
  { zone: "Safe area", definition: "Not classified", example: "Control room (pressurised), workshops away from process" },
];
/** Screening firewater demand for deluge on a vessel: q = rate * area (rate ~10.2 L/min/m2 typical for exposure protection [L: NFPA 15]). */
export function firewaterDemand(areas_m2: number[], rate_Lpm_m2 = 10.2, hoseAllowance_Lpm = 1900) {
  const deluge = areas_m2.reduce((a, b) => a + b, 0) * rate_Lpm_m2;
  return { deluge_Lpm: deluge, total_Lpm: deluge + hoseAllowance_Lpm, total_m3h: ((deluge + hoseAllowance_Lpm) * 60) / 1000 };
}
