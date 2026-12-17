/**
 * Troubleshooting scenario library (training). For each illustrative disturbance:
 *  1 initiating event  2 affected equipment  3 simulated changes (dynamic plant + steady-state re-run)
 *  4 downstream trace (flowsheet graph)  5 alarms (from the dynamic run)  6 root-cause hypotheses
 *  7 diagnostic investigation pathway (what evidence to look at - NOT operating instructions)
 *  8 engineering principles; plus five whys, a fault tree and FMEA rows.
 *
 * These are training simulations, not real plant control instructions, and contain no emergency procedures.
 * Fault-tree probabilities and FMEA scores are illustrative [A].
 */
import type { FaultId } from "../dynamics/plant";
import type { RefineryConfig, RefineryResult } from "../flowsheet/refinery";
import { runRefinery } from "../flowsheet/refinery";
import type { FtNode, FmeaRow } from "./rca";

export interface Scenario {
  id: FaultId; title: string; area: string; sankeyNode: string; category: "process" | "equipment" | "instrument" | "utility" | "feed";
  initiatingEvent: string; equipment: string[]; watch: string[]; instructor?: string[];
  steady: ((base: RefineryResult) => Partial<RefineryConfig>) | null; steadyNote: string;
  symptoms: string[]; rootCauses: { cause: string; evidence: string }[]; investigation: string[]; principles: string[];
  fiveWhys: string[]; faultTree: FtNode; fmea: FmeaRow[];
}

const ov = (b: RefineryResult, unit: keyof RefineryConfig["ov"], o: Record<string, number>): Partial<RefineryConfig> => ({ ov: { ...b.config.ov, [unit]: { ...(b.config.ov[unit] ?? {}), ...o } } });
const be = (id: string, label: string, p: number): FtNode => ({ id, label, p });

export const SCENARIOS: Scenario[] = [
  {
    id: "cduFurnace", title: "CDU furnace performance deterioration", area: "U-100", sankeyNode: "CDU/VDU", category: "equipment",
    initiatingEvent: "The CDU furnace H-101 transfers less of the fuel's heat to the crude (efficiency falls from about 88 % to about 72 %).",
    equipment: ["H-101", "FV-102", "TIC-101"], watch: ["TI-101", "FI-102", "XI-114", "TIC-101.OP"],
    steady: (b) => ov(b, "CDU", { heaterEff: 75 }), steadyNote: "Steady state re-run with CDU furnace efficiency 75 % (same COT).",
    symptoms: ["COT dips, then the controller restores it by firing harder", "Fuel gas flow (FI-102) high for the same crude rate and COT", "Higher refinery fuel demand and CO2"],
    rootCauses: [
      { cause: "Excess air too high (more heat leaves with the flue gas)", evidence: "Flue O2 and stack temperature trend up together" },
      { cause: "Convection section fouled (soot, salts) - less heat recovered", evidence: "Stack temperature rises over weeks, draft profile changes" },
      { cause: "Internal coke/scale in radiant tubes", evidence: "Tube-metal temperatures rise at the same COT; coil pressure drop rises" },
      { cause: "Burner condition or air leaks (tramp air)", evidence: "O2 at stack higher than at the arch; flame pattern" },
    ],
    investigation: ["Compare fired duty (fuel x LHV) with absorbed duty (crude flow x enthalpy rise): the ratio is the efficiency", "Trend stack temperature and flue O2 over the last weeks", "Check the tube-metal temperature trend against the design limit", "Review the draft profile and the convection-section pressure drop"],
    principles: ["Furnace efficiency = absorbed / fired heat; the flue-gas loss grows with stack temperature and excess air", "A temperature controller hides an efficiency loss by changing fuel: the evidence is in the manipulated variable", "Every % of efficiency is fuel and CO2 (scope 1)"],
    fiveWhys: ["Why is fuel use high? More fuel is needed to reach the same COT.", "Why? Less of the heat released reaches the crude.", "Why? The stack is hotter and excess air higher.", "Why? Convection tubes are fouled and air registers drifted open.", "Why? No routine efficiency monitoring or cleaning trigger was in place."],
    faultTree: { id: "top", label: "Furnace efficiency below 80 %", gate: "OR", children: [
      { id: "g1", label: "High flue-gas loss", gate: "OR", children: [be("air", "Excess air too high", 0.05), be("conv", "Convection fouling", 0.04)] },
      { id: "g2", label: "Poor radiant transfer", gate: "AND", children: [be("coke", "Internal coking", 0.02), be("nomon", "TMT monitoring not acted on", 0.3)] },
    ] },
    fmea: [
      { item: "H-101 convection section", mode: "External fouling", effect: "Efficiency loss, high stack T", cause: "Fuel/air quality, no soot blowing", S: 5, O: 5, D: 4, detection: "Stack temperature trend" },
      { item: "H-101 burners", mode: "Air register drift", effect: "High excess air", cause: "Linkage wear", S: 4, O: 4, D: 5, detection: "O2 analyser" },
    ],
  },
  {
    id: "desalter", title: "Desalter efficiency reduction", area: "U-100", sankeyNode: "CDU/VDU", category: "equipment",
    initiatingEvent: "The desalter V-101 removes less salt (for example a poor emulsion, low wash water or grid problems).",
    equipment: ["V-101", "LIC-103", "E-104"], watch: ["AI-104", "AI-107", "LI-103", "TI-103"],
    steady: (b) => ov(b, "CDU", { desaltEffMax: 70 }), steadyNote: "Steady state re-run with maximum desalting efficiency 70 %.",
    symptoms: ["Overhead chloride (HCl indicator) rises", "Salt in desalted crude rises", "Brine flow and interface level behave differently"],
    rootCauses: [
      { cause: "Desalter temperature away from its optimum (preheat change)", evidence: "TI-103 vs optimum; efficiency curve" },
      { cause: "Insufficient wash water or poor mixing (mix valve dP)", evidence: "Wash water ratio, mix-valve pressure drop" },
      { cause: "Stable emulsion (solids, opportunity crude, chemicals)", evidence: "Interface level instability, oil in brine" },
      { cause: "Electrical grid problems", evidence: "Transformer amps/volts trends" },
    ],
    investigation: ["Trend desalted salt and overhead chloride after the change", "Check the desalter temperature against the efficiency curve in the model", "Review wash-water rate and mix-valve dP", "Look at the crude slate: was a new crude introduced?"],
    principles: ["MgCl2/CaCl2 hydrolyse in the furnace to HCl, which condenses with water in the overhead: corrosion", "Electrostatic coalescence works best within a temperature window (viscosity vs conductivity)", "Prevention upstream (desalting) is cheaper than corrosion downstream"],
    fiveWhys: ["Why is overhead chloride high? More salt reaches the furnace.", "Why? The desalter removes less salt.", "Why? The emulsion is not resolving.", "Why? A new crude with fines was processed at the same wash-water rate.", "Why? Crude compatibility was not assessed before the switch."],
    faultTree: { id: "top", label: "Desalted salt above target", gate: "OR", children: [be("temp", "Temperature off optimum", 0.06), be("wash", "Wash water low", 0.05), { id: "em", label: "Emulsion", gate: "AND", children: [be("fines", "Solids-rich crude", 0.1), be("chem", "Demulsifier not adjusted", 0.3)] }, be("grid", "Grid failure", 0.01)] },
    fmea: [{ item: "V-101 desalter", mode: "Low salt removal", effect: "Overhead corrosion, exchanger fouling", cause: "Emulsion / temperature", S: 7, O: 4, D: 4, detection: "Salt analyser, overhead chloride" }],
  },
  {
    id: "flooding", title: "Distillation column flooding tendency", area: "U-100", sankeyNode: "CDU/VDU", category: "process",
    initiatingEvent: "Tray capacity of the CDU column falls (fouled or damaged trays), so the same vapour load comes closer to flooding.",
    equipment: ["C-101", "TIC-109"], watch: ["XI-108", "TI-109", "PI-112", "XI-105"],
    steady: (b) => ({ crudeRate: b.config.crudeRate * 0.926 }), steadyNote: "Steady state at the crude rate that restores an 85 % flood margin with 15 % less tray capacity (throughput cost).",
    symptoms: ["Flooding approach rises above 85 %", "In a real column: rising dP, poor separation, product overlaps"],
    rootCauses: [{ cause: "Tray fouling (salts, corrosion products)", evidence: "Column dP trend over months" }, { cause: "High vapour load (throughput, COT, stripping steam)", evidence: "Throughput/COT changes" }, { cause: "Low operating pressure (lower vapour density)", evidence: "Overhead pressure trend" }],
    investigation: ["Compare column dP with vapour load (Souders-Brown capacity factor)", "Check product gaps/overlaps (TBP of adjacent cuts)", "Review recent throughput, COT and steam changes"],
    principles: ["Souders-Brown: maximum vapour velocity ~ C sqrt((rho_L - rho_V)/rho_V)", "Lower pressure lowers vapour density and raises velocity at the same mass flow", "Capacity is lost before separation fails: watch the dP"],
    fiveWhys: ["Why is the column near flood? Tray capacity fell.", "Why? Trays are fouled.", "Why? Salts deposit in the upper section.", "Why? Overhead chloride was high for months.", "Why? Desalter performance was not monitored."],
    faultTree: { id: "top", label: "Column floods", gate: "OR", children: [be("foul", "Tray fouling", 0.04), be("load", "Excess vapour load", 0.05), be("damage", "Tray damage", 0.01)] },
    fmea: [{ item: "C-101 trays", mode: "Fouling / damage", effect: "Capacity loss, off-spec cuts", cause: "Salts, upsets", S: 6, O: 4, D: 5, detection: "dP trend, gamma scan" }],
  },
  {
    id: "preheatFouling", title: "Heat exchanger fouling (preheat train)", area: "U-100", sankeyNode: "CDU/VDU", category: "equipment",
    initiatingEvent: "Fouling resistance builds up in the crude preheat exchangers E-101..E-108 (accelerated for training).",
    equipment: ["E-101", "E-104", "E-108", "H-101"], watch: ["TI-102", "FI-102", "TI-101"],
    steady: () => ({ cduFouling: 4 }), steadyNote: "Steady state re-run with all preheat fouling resistances at 4 x design.",
    symptoms: ["Furnace inlet temperature (CIT) falls slowly", "Fuel gas rises to hold COT", "Exchanger dP rises (not modelled)"],
    rootCauses: [{ cause: "Asphaltene/crude incompatibility fouling at the hot end", evidence: "Hot-end exchangers degrade fastest" }, { cause: "Salt/corrosion product deposits after the desalter", evidence: "Post-desalter units affected" }, { cause: "Low velocity (throughput turndown)", evidence: "Fouling rate rises at low rates" }],
    investigation: ["Back-calculate U for each exchanger from temperatures and flows", "Plot U/Uclean over time for each exchanger", "Compare the cost of extra fuel with the cost of cleaning (see Energy optimisation)"],
    principles: ["1/U = 1/U_clean + R_f: the fouling resistance adds in series", "Ebert-Panchal threshold model: deposition grows with film temperature, removal with wall shear", "The furnace makes up every MW the preheat train loses"],
    fiveWhys: ["Why is fuel use rising? CIT is falling.", "Why? The preheat train recovers less heat.", "Why? Fouling resistance in hot-end exchangers.", "Why? High film temperature and low velocity.", "Why? Rate was cut while the crude blend became heavier."],
    faultTree: { id: "top", label: "CIT 10 K below clean", gate: "OR", children: [be("asph", "Asphaltene fouling", 0.2), be("salt", "Salt deposits", 0.08), be("vel", "Low velocity operation", 0.1)] },
    fmea: [{ item: "E-104..E-108", mode: "Fouling", effect: "Energy loss, hydraulic limit", cause: "Crude chemistry, velocity", S: 5, O: 7, D: 3, detection: "U monitoring" }],
  },
  {
    id: "pumpWear", title: "Pump degradation (crude charge)", area: "U-100", sankeyNode: "CDU/VDU", category: "equipment",
    initiatingEvent: "The crude charge pump loses head (impeller and wear-ring wear).",
    equipment: ["P-101A", "FV-100", "FIC-100"], watch: ["FI-100", "FIC-100.OP", "FV-100.POS"],
    steady: (b) => ({ crudeRate: b.config.crudeRate * 0.91 }), steadyNote: "Steady state at the reduced throughput the worn pump can deliver.",
    symptoms: ["Flow control valve opens further for the same flow", "Once the valve is fully open, charge rate falls"],
    rootCauses: [{ cause: "Wear-ring clearance increase (internal recirculation)", evidence: "Efficiency drop, higher power per flow" }, { cause: "Impeller erosion", evidence: "Head drop at all flows" }, { cause: "Low NPSH available (suction)", evidence: "Noise, suction pressure" }],
    investigation: ["Plot the operating point on the pump curve (head vs flow)", "Compare valve position history for the same flow", "Check vibration and bearing trends"],
    principles: ["Operating point = pump curve intersection with the system curve", "Control valve opening is a free health indicator", "Affinity laws: H ~ N^2, Q ~ N"],
    fiveWhys: ["Why did charge rate fall? The valve is fully open.", "Why? The pump delivers less head.", "Why? Wear-ring clearance increased.", "Why? Long run beyond overhaul interval.", "Why? Condition monitoring did not trend valve position."],
    faultTree: { id: "top", label: "Charge capacity lost", gate: "AND", children: [{ id: "a", label: "Pump A degraded", gate: "OR", children: [be("wr", "Wear rings", 0.1), be("imp", "Impeller erosion", 0.05)] }, be("b", "Spare pump B unavailable", 0.05)] },
    fmea: [{ item: "P-101A", mode: "Head loss", effect: "Throughput loss", cause: "Wear", S: 6, O: 5, D: 3, detection: "Valve position, performance test" }],
  },
  {
    id: "compressorDeg", title: "Compressor performance deterioration (DHDT recycle gas)", area: "U-330", sankeyNode: "Gas oil (DHDT)", category: "equipment",
    initiatingEvent: "Recycle gas compressor K-331 delivers less gas (fouling, valve wear).",
    equipment: ["K-331", "R-331"], watch: ["FI-335", "AI-333", "XI-334"],
    steady: (b) => ov(b, "DHDT", { gasOil: 350 * 0.65 }), steadyNote: "Steady state with treat-gas to oil ratio reduced to 65 % of design.",
    symptoms: ["Recycle gas flow falls", "Diesel sulphur rises (after the analyser delay)"],
    rootCauses: [{ cause: "Compressor valve wear (reciprocating)", evidence: "Valve temperatures, capacity per stroke" }, { cause: "Fouling of the impeller (centrifugal)", evidence: "Polytropic efficiency trend" }, { cause: "Low molecular weight gas (high purity)", evidence: "Head required vs MW" }],
    investigation: ["Compare actual vs expected flow at the operating speed (compressor map)", "Check H2 partial pressure at the reactor inlet", "Correlate the analyser sulphur with the gas rate history"],
    principles: ["HDS rate depends on H2 partial pressure and H2S inhibition: gas rate dilutes H2S", "Treat-gas ratio also carries heat (quench)", "Analyser dead time delays detection"],
    fiveWhys: ["Why is diesel sulphur high? HDS rate fell.", "Why? H2 partial pressure fell and H2S rose.", "Why? Less recycle gas.", "Why? Compressor capacity fell.", "Why? Suction valves worn."],
    faultTree: { id: "top", label: "Recycle gas below 85 %", gate: "OR", children: [be("valves", "Valve wear", 0.08), be("foul", "Fouling", 0.04), be("ctl", "Anti-surge recycle open", 0.03)] },
    fmea: [{ item: "K-331", mode: "Capacity loss", effect: "Off-spec diesel", cause: "Valves/fouling", S: 7, O: 4, D: 4, detection: "Flow, efficiency monitoring" }],
  },
  {
    id: "blowerDeg", title: "Compressor deterioration (FCC main air blower)", area: "U-200", sankeyNode: "VGO (FCC)", category: "equipment",
    initiatingEvent: "Main air blower K-201 capacity falls by about 20 %.",
    equipment: ["K-201", "R-202"], watch: ["FI-202", "FIC-202.OP", "AI-203", "XI-207", "TI-204"],
    steady: (b) => ov(b, "FCC", { ROT: 515 }), steadyNote: "Steady state at a lower riser temperature (515 C), one way to reduce coke make within the air limit.",
    symptoms: ["Air flow controller saturates", "Excess O2 falls", "Coke on regenerated catalyst rises"],
    rootCauses: [{ cause: "Blower fouling / inlet filter dP", evidence: "Inlet dP, polytropic efficiency" }, { cause: "Higher ambient temperature (lower air density)", evidence: "Capacity follows ambient" }, { cause: "Higher coke make (feed CCR)", evidence: "Delta coke, feed quality" }],
    investigation: ["Check air flow vs blower curve and inlet conditions", "Trend excess O2 and coke on regenerated catalyst", "Check feed CCR and coke make"],
    principles: ["The regenerator burns coke with air: air limits coke burn and thus feed rate/severity", "FCC heat balance: coke burnt = heat for cracking", "Partial burn/afterburn risk at low O2"],
    fiveWhys: ["Why is O2 low? Air is at maximum.", "Why? Blower capacity fell.", "Why? Inlet filter loaded.", "Why? Filter change was deferred.", "Why? Filter dP alarm was standing and ignored."],
    faultTree: { id: "top", label: "Air-limited regenerator", gate: "OR", children: [be("filt", "Inlet filter dP", 0.1), be("amb", "Hot ambient", 0.2), be("coke", "High coke make", 0.1)] },
    fmea: [{ item: "K-201", mode: "Capacity loss", effect: "Feed/severity limit", cause: "Fouling", S: 7, O: 3, D: 3, detection: "Air flow vs IGV" }],
  },
  {
    id: "fccActivity", title: "FCC catalyst activity reduction", area: "U-200", sankeyNode: "VGO (FCC)", category: "process",
    initiatingEvent: "Equilibrium catalyst activity falls by about 25 % (metals, hydrothermal deactivation, low fresh catalyst addition).",
    equipment: ["R-201", "R-202"], watch: ["XI-206", "TI-204", "FI-209", "XI-207"],
    steady: (b) => ov(b, "FCC", { activity: 75 }), steadyNote: "Steady state re-run with relative catalyst activity 75 %.",
    symptoms: ["Conversion falls", "Regenerator temperature falls and catalyst circulation rises (heat balance)", "More LCO and slurry, less gasoline and LPG"],
    rootCauses: [{ cause: "Vanadium/sodium poisoning (feed metals)", evidence: "E-cat metals analysis" }, { cause: "Hydrothermal deactivation (high regen T + steam)", evidence: "Surface area trend" }, { cause: "Fresh catalyst addition too low", evidence: "Addition rate vs losses" }],
    investigation: ["Review E-cat MAT activity, surface area and metals", "Trend conversion vs ROT and CTO (the model separates the effects)", "Check feed Ni+V and fresh catalyst addition"],
    principles: ["Lower activity -> less coke -> cooler regenerator -> higher circulation at the same ROT: the unit re-balances", "Conversion ~ k CTO / (1 + k CTO) for second-order cracking", "Catalyst is managed continuously (fresh addition/withdrawal)"],
    fiveWhys: ["Why did conversion fall? Catalyst activity fell.", "Why? Vanadium on catalyst rose.", "Why? Feed metals rose.", "Why? More resid in FCC feed.", "Why? VDU cut point was raised without a catalyst plan."],
    faultTree: { id: "top", label: "E-cat activity low", gate: "OR", children: [be("v", "Metals poisoning", 0.1), be("ht", "Hydrothermal deactivation", 0.05), be("add", "Low fresh addition", 0.08)] },
    fmea: [{ item: "FCC catalyst", mode: "Activity loss", effect: "Yield loss", cause: "Metals/steam", S: 6, O: 5, D: 3, detection: "E-cat analysis" }],
  },
  {
    id: "h2Constraint", title: "Hydrogen supply constraint", area: "U-700", sankeyNode: "Gas oil (DHDT)", category: "utility",
    initiatingEvent: "The hydrogen plant (SMR) cannot exceed about 69 % of its usual output.",
    equipment: ["U-500", "PIC-701", "R-331"], watch: ["PI-701", "FI-702", "XI-707", "AI-336", "AI-333"],
    steady: (b) => ({ smrMaxH2: 0.69 * b.h2.smr }), steadyNote: "Steady state with the SMR capped: the H2 shortfall and the hydroprocessing feed that would have to be cut are reported.",
    symptoms: ["H2 header pressure falls", "Consumers receive less hydrogen", "Recycle gas purity and diesel sulphur degrade"],
    rootCauses: [{ cause: "SMR firing or reformer tube limit", evidence: "Tube-wall temperatures" }, { cause: "PSA performance loss", evidence: "Recovery/purity" }, { cause: "Loss of CCR net gas (reformer upset)", evidence: "CCR H2 flow" }],
    investigation: ["Draw the hydrogen balance: producers, consumers, losses to fuel", "Rank consumers by value of hydrogen (which unit's product suffers first?)", "Check purity effects: lower purity = lower partial pressure"],
    principles: ["Hydrogen is a network resource: one producer constraint propagates to every hydroprocessor", "Header pressure is an inventory: imbalance integrates", "Pinch analysis applies to hydrogen too (purity vs flow)"],
    fiveWhys: ["Why is diesel off-spec? Recycle purity fell.", "Why? Makeup hydrogen was short.", "Why? Header pressure fell.", "Why? SMR at maximum.", "Why? Demand grew (more cracked stocks) without new supply."],
    faultTree: { id: "top", label: "H2 shortfall", gate: "AND", children: [{ id: "s", label: "Supply loss", gate: "OR", children: [be("smr", "SMR limit", 0.05), be("ccr", "CCR upset", 0.04)] }, be("noimp", "No import / storage", 0.5)] },
    fmea: [{ item: "H2 network", mode: "Supply < demand", effect: "Hydroprocessing cut, off-spec", cause: "Producer limit", S: 7, O: 3, D: 2, detection: "Header pressure" }],
  },
  {
    id: "reactorTdev", title: "Reactor temperature deviation (instrument bias)", area: "U-330", sankeyNode: "Gas oil (DHDT)", category: "instrument",
    initiatingEvent: "Reactor inlet thermocouple TI-331 reads 10 K high; the controller therefore cools the reactor.",
    equipment: ["TI-331", "R-331", "H-331"], watch: ["TI-331", "XI-338", "TI-332", "AI-333"], instructor: ["XI-338", "XI-334"],
    steady: (b) => ov(b, "DHDT", { WABT: (b.details.hdt.DHDT.unit.kpis.WABT?.value ?? 372) - 10 }), steadyNote: "Steady state with the true WABT 10 K lower.",
    symptoms: ["Panel shows the inlet temperature at set point", "Product sulphur rises after the analyser delay", "Heater duty lower than expected"],
    rootCauses: [{ cause: "Thermocouple drift / wrong type", evidence: "Disagreement with adjacent TIs and bed thermocouples" }, { cause: "Transmitter calibration error", evidence: "Calibration records" }, { cause: "Real kinetic change (catalyst) - not the case here", evidence: "Bed delta T unchanged" }],
    investigation: ["Compare redundant/adjacent temperature measurements", "Check heater duty vs expected for the indicated temperature (energy balance)", "Look at the bed temperature rise: unchanged chemistry?"],
    principles: ["A controller makes the MEASUREMENT equal the set point, not the true value", "Energy balance cross-checks detect instrument errors", "HDS rate roughly doubles every ~4-8 K in this range (Arrhenius)"],
    fiveWhys: ["Why is diesel sulphur high? WABT is low.", "Why? The controller cooled the reactor.", "Why? TI-331 reads high.", "Why? Thermocouple drift.", "Why? No validation between redundant measurements."],
    faultTree: { id: "top", label: "True WABT low", gate: "OR", children: [be("tc", "Thermocouple drift", 0.05), be("cal", "Calibration error", 0.03), be("sp", "Wrong set point", 0.02)] },
    fmea: [{ item: "TI-331", mode: "Reads high", effect: "Under-temperature, off-spec", cause: "Drift", S: 6, O: 3, D: 6, detection: "Redundancy comparison" }],
  },
  {
    id: "cwDisturbance", title: "Cooling-water system disturbance", area: "U-910", sankeyNode: "CDU/VDU", category: "utility",
    initiatingEvent: "Three cooling tower fan cells out of service and a warmer day: CW supply temperature rises.",
    equipment: ["CT-901", "E-110", "V-102"], watch: ["TI-911", "TI-111", "PI-112", "PIC-112.OP"],
    steady: (b) => ov(b, "CDU", { Tdrum: 50 }), steadyNote: "Steady state with the CDU overhead drum 5 K warmer (more light ends to fuel gas).",
    symptoms: ["CW supply temperature rises", "Overhead drum temperature and pressure rise", "Vent valve opens: LPG lost to fuel gas"],
    rootCauses: [{ cause: "Fan cells tripped (electrical, vibration)", evidence: "Fan status" }, { cause: "High wet-bulb temperature", evidence: "Weather" }, { cause: "Tower fill fouling / scale", evidence: "Approach to wet bulb trend" }],
    investigation: ["Check cooling tower approach (CW supply - wet bulb)", "Identify which coolers are at their limit (largest duty, smallest margin)", "Quantify product losses from overhead venting"],
    principles: ["Condensing pressure is set by the bubble point of the condensed liquid at drum temperature", "Utilities couple every unit: one tower affects many condensers", "Approach and range define tower performance"],
    fiveWhys: ["Why is LPG going to fuel? Drum pressure is high.", "Why? Drum is warmer.", "Why? Cooling water is warmer.", "Why? Fan cells offline.", "Why? Spare fan motor not stocked."],
    faultTree: { id: "top", label: "CW supply > 33 C", gate: "OR", children: [{ id: "f", label: "Fans unavailable", gate: "AND", children: [be("f1", "Fan trips", 0.1), be("f2", "No spare", 0.3)] }, be("wb", "Hot humid weather", 0.1), be("fill", "Fill fouling", 0.05)] },
    fmea: [{ item: "CT-901 fans", mode: "Trip", effect: "Hot CW, unit limits", cause: "Vibration/electrical", S: 5, O: 5, D: 2, detection: "Fan status alarms" }],
  },
  {
    id: "steamDisturbance", title: "Steam header pressure disturbance", area: "U-900", sankeyNode: "CDU/VDU", category: "utility",
    initiatingEvent: "Steam demand rises by about 25 % beyond what the boilers can make: HP header pressure falls.",
    equipment: ["B-901", "PIC-901", "J-150"], watch: ["PI-901", "FI-902", "XI-150", "XI-151"],
    steady: (b) => ov(b, "VDU", { Pflash: 46 }), steadyNote: "Steady state with the VDU flash zone at 46 mmHg (ejectors short of motive steam).",
    symptoms: ["HP header pressure falls", "Boilers at maximum", "VDU vacuum deteriorates: VGO yield falls, more vacuum residue"],
    rootCauses: [{ cause: "Boiler or HRSG unavailable", evidence: "Generation sources" }, { cause: "Large new consumer (turbine, steam tracing)", evidence: "Consumer flows" }, { cause: "Letdown valve stuck open", evidence: "Valve position" }],
    investigation: ["Draw the steam balance by header (HP/MP/LP): who makes, who uses", "Check boiler loads vs capacity", "Correlate VDU vacuum with MP steam pressure"],
    principles: ["Ejector performance depends on motive steam pressure", "Header pressure is an energy inventory", "Load shedding priorities are a design decision (conceptual)"],
    fiveWhys: ["Why did VGO yield fall? Vacuum deteriorated.", "Why? Ejector motive pressure fell.", "Why? HP header pressure fell.", "Why? Demand exceeded boiler capacity.", "Why? A boiler was on maintenance without load planning."],
    faultTree: { id: "top", label: "HP header < 38 bar", gate: "AND", children: [be("dem", "Demand surge", 0.1), { id: "gen", label: "Generation limited", gate: "OR", children: [be("b", "Boiler out", 0.05), be("hrsg", "HRSG trip", 0.03)] }] },
    fmea: [{ item: "Steam system", mode: "Low pressure", effect: "Vacuum loss, stripping loss", cause: "Supply < demand", S: 6, O: 3, D: 2, detection: "Header pressure" }],
  },
  {
    id: "sensorDrift", title: "Instrument sensor failure (COT thermocouple drift)", area: "U-100", sankeyNode: "CDU/VDU", category: "instrument",
    initiatingEvent: "The COT thermocouple TI-101 drifts low by about 5 K per hour; the controller fires harder to compensate.",
    equipment: ["TI-101", "H-101"], watch: ["TI-101", "XI-115", "FI-102", "XI-108"], instructor: ["XI-115"],
    steady: (b) => ov(b, "CDU", { COT: 386 }), steadyNote: "Steady state at the true COT reached after about 3 h of drift (386 C).",
    symptoms: ["Panel COT looks normal", "Fuel rises without a crude change", "Column flooding approach and residue yield change"],
    rootCauses: [{ cause: "Thermocouple degradation (drift)", evidence: "Disagreement with redundant TC / pass temperatures" }, { cause: "Thermowell coking (lag)", evidence: "Slow response" }],
    investigation: ["Compare COT with individual pass outlet temperatures", "Energy balance: fired duty vs crude enthalpy rise", "Look for unexplained changes in fuel and product yields"],
    principles: ["Closed loops propagate sensor errors into the process", "Analytical redundancy (energy balances) can detect sensor faults", "Coking rate rises steeply with film temperature"],
    fiveWhys: ["Why is the residue yield low and fuel high? True COT is high.", "Why? The controller over-fires.", "Why? TI-101 reads low.", "Why? Thermocouple drift.", "Why? No cross-check against pass temperatures."],
    faultTree: { id: "top", label: "True COT > 380 C", gate: "AND", children: [be("drift", "TC drift", 0.05), be("nocheck", "No redundancy check", 0.4)] },
    fmea: [{ item: "TI-101", mode: "Drift low", effect: "Over-firing, coking", cause: "TC aging", S: 7, O: 3, D: 7, detection: "Pass TI comparison" }],
  },
  {
    id: "valveStiction", title: "Control valve malfunction (stiction)", area: "U-100", sankeyNode: "CDU/VDU", category: "instrument",
    initiatingEvent: "Fuel gas valve FV-102 sticks and slips (packing friction): the loop starts to cycle.",
    equipment: ["FV-102", "FIC-102", "TIC-101"], watch: ["FI-102", "FV-102.POS", "FIC-102.OP", "TI-101"],
    steady: null, steadyNote: "No steady-state consequence: the cost is variability (operators must run further from constraints).",
    symptoms: ["Slow limit cycle in fuel flow and COT", "Controller output ramps, valve position jumps"],
    rootCauses: [{ cause: "Packing too tight / degraded", evidence: "OP-PV plot shows a parallelogram (stiction signature)" }, { cause: "Actuator undersized", evidence: "Jumps larger at one stroke end" }, { cause: "Positioner fault", evidence: "Positioner diagnostics" }],
    investigation: ["Plot controller output vs flow (or valve position): look for the stiction shape", "Put the loop in manual briefly in the simulator and observe whether cycling stops (diagnostic only, training)", "Check the valve signature from positioner diagnostics"],
    principles: ["Stiction + integral action = limit cycle", "Not every oscillation is a tuning problem", "Variability costs money: targets must stay further from limits"],
    fiveWhys: ["Why does COT cycle? Fuel flow cycles.", "Why? Valve moves in jumps.", "Why? Static friction exceeds actuator force for small moves.", "Why? Packing replaced and over-tightened.", "Why? No post-maintenance valve signature test."],
    faultTree: { id: "top", label: "Loop limit-cycling", gate: "OR", children: [be("st", "Valve stiction", 0.1), be("tune", "Aggressive tuning", 0.05), be("int", "Interaction with another loop", 0.03)] },
    fmea: [{ item: "FV-102", mode: "Stiction", effect: "COT variability", cause: "Packing", S: 4, O: 6, D: 5, detection: "Loop performance monitoring" }],
  },
  {
    id: "tankHigh", title: "High tank level", area: "U-950", sankeyNode: "Gasoline", category: "process",
    initiatingEvent: "Gasoline shipments stop (pipeline/jetty unavailable) while rundown continues.",
    equipment: ["TK-951", "P-951", "XV-951", "LT-951A", "LT-951B", "LT-951C"], watch: ["LI-951", "FI-952", "FI-953", "XI-954"],
    steady: null, steadyNote: "No steady-state change: it is an inventory problem. Time to high level = free volume / rundown rate.",
    symptoms: ["Tank level rises steadily", "LAH then LAHH alarm", "Interlock I-951 (2oo3 voting) closes the rundown valve - conceptual demonstration"],
    rootCauses: [{ cause: "Shipment interruption", evidence: "Pump/jetty status" }, { cause: "Wrong tank lined up", evidence: "Valve line-up" }, { cause: "Level transmitter error (all agree?)", evidence: "2oo3 comparison" }],
    investigation: ["Compute hours to LAH and LAHH from level, area and rundown", "Compare the three level transmitters (voting)", "Review the tank allocation plan"],
    principles: ["Independent protection layers: alarm + operator, then an independent SIS (here 2oo3 voting)", "Overfill incidents show why high-level protection must be independent of the gauging (conceptual)", "Inventory = integral of (in - out)"],
    fiveWhys: ["Why is the level high? Inflow > outflow.", "Why? Shipments stopped.", "Why? Jetty unavailable.", "Why? Weather/berth schedule.", "Why? Inventory plan had no buffer for it."],
    faultTree: { id: "top", label: "Tank overfill (demonstration)", gate: "AND", children: [be("in", "Level rises unchecked", 0.1), be("op", "Operator does not respond to LAH", 0.1), { id: "sis", label: "SIS fails (2oo3)", gate: "OR", children: [be("ccf", "Common-cause failure of LTs", 0.005), be("xv", "XV fails to close", 0.01)] }] },
    fmea: [{ item: "TK-951", mode: "Overfill", effect: "Loss of containment (conceptual)", cause: "No outflow", S: 10, O: 2, D: 2, detection: "LAH, LAHH, SIS" }],
  },
  {
    id: "feedChange", title: "Unexpected feed composition change (heavier, sourer crude)", area: "U-100", sankeyNode: "Crude", category: "feed",
    initiatingEvent: "The crude blend becomes heavier and sourer (more heavy sour crude).",
    equipment: ["TK-crude", "V-101", "R-201", "R-331"], watch: ["AI-107", "XI-106", "TI-204", "AI-333", "TI-332"],
    steady: () => ({ slate: { LSW: 0.1, MSO: 0.4, HSO: 0.5 } }), steadyNote: "Steady state re-run with slate LSW 10 % / MSO 40 % / HSO 50 %.",
    symptoms: ["More residue, less distillate", "More salt and overhead chloride", "FCC regenerator hotter (more additive coke)", "Diesel hydrotreater: more sulphur and exotherm"],
    rootCauses: [{ cause: "Crude tank stratification / switch", evidence: "Tank switch log, density" }, { cause: "Cargo different from assay", evidence: "Crude analysis vs assay" }],
    investigation: ["Compare crude density/sulphur with the planned blend", "Trace the change unit by unit (CDU -> FCC -> hydrotreaters -> SRU)", "Check sulphur plant capacity (more H2S)"],
    principles: ["Crude quality sets the whole refinery's constraints", "Sulphur balance: what goes in must leave as product S, sulphur, or SO2", "Heavier crude = more conversion and hydrogen needed"],
    fiveWhys: ["Why are several units upset? Feed became heavier and sourer.", "Why? A different crude tank was lined up.", "Why? Tank was not fully homogenised.", "Why? Mixer out of service.", "Why? Maintenance not prioritised."],
    faultTree: { id: "top", label: "Unplanned feed change", gate: "OR", children: [be("strat", "Tank stratification", 0.1), be("assay", "Cargo vs assay", 0.05), be("lineup", "Wrong line-up", 0.02)] },
    fmea: [{ item: "Crude supply", mode: "Quality change", effect: "Multiple unit limits", cause: "Logistics", S: 6, O: 5, D: 4, detection: "Crude analyser / density" }],
  },
];

export function scenarioById(id: FaultId) { const s = SCENARIOS.find((x) => x.id === id); if (!s) throw new Error(`unknown scenario ${id}`); return s; }

/** Downstream nodes reachable from the scenario's flowsheet node, breadth-first over the Sankey graph. */
export function downstreamTrace(base: RefineryResult, node: string): string[][] {
  const adj = new Map<string, string[]>();
  for (const l of base.sankey.links) { if (l.value <= 0) continue; adj.set(l.source, [...(adj.get(l.source) ?? []), l.target]); }
  const levels: string[][] = [[node]]; const seen = new Set([node]);
  while (true) {
    const next = [...new Set(levels[levels.length - 1].flatMap((n) => adj.get(n) ?? []))].filter((n) => !seen.has(n));
    if (!next.length) break; next.forEach((n) => seen.add(n)); levels.push(next);
  }
  return levels;
}

export interface ImpactRow { key: string; label: string; unit: string; base: number; scenario: number; delta: number }

/** Re-run the whole steady-state refinery with the scenario's consequence and compare with the base case. */
export function steadyImpact(base: RefineryResult, s: Scenario) {
  if (!s.steady) return null;
  const cfg = s.steady(base);
  const r = runRefinery({ ...base.config, ...cfg, route: base.config.route, ov: cfg.ov ?? base.config.ov });
  const grp = (x: RefineryResult, g: string) => x.products.filter((p) => p.group === g).reduce((a, p) => a + p.tph, 0);
  const prod = (x: RefineryResult, k: string) => x.products.find((p) => p.key === k)?.tph ?? 0;
  const rows: [string, string, string, (x: RefineryResult) => number][] = [
    ["crude", "Crude processed", "t/h", (x) => x.config.crudeRate],
    ["fuels", "Fuels", "t/h", (x) => grp(x, "fuels")],
    ["petchem", "Petrochemicals", "t/h", (x) => grp(x, "petrochemicals")],
    ["polymers", "Polymers", "t/h", (x) => grp(x, "polymers")],
    ["gasoline", "Gasoline", "t/h", (x) => prod(x, "gasoline")],
    ["diesel", "Diesel", "t/h", (x) => prod(x, "diesel")],
    ["fuelOil", "Fuel oil", "t/h", (x) => prod(x, "fuelOil")],
    ["fuelMW", "Process fuel demand", "MW", (x) => x.fuel.demandMW],
    ["co2", "CO2 emissions", "t/h", (x) => x.emissions.co2Total],
    ["so2", "SO2 emissions", "t/d", (x) => x.emissions.so2tpd],
    ["smr", "SMR hydrogen", "t/h", (x) => x.h2.smr],
    ["h2short", "Hydrogen shortfall", "t/h", (x) => x.h2.shortfall],
    ["hcl", "CDU overhead chloride (indicator)", "ppm", (x) => x.details.cdu.cdu.kpis.hcl?.value ?? 0],
    ["cit", "Furnace inlet temperature (CIT)", "degC", (x) => x.details.cdu.cdu.kpis.CIT?.value ?? 0],
    ["margin", "Gross margin (placeholder prices)", "USD/h", (x) => x.economics.margin],
  ];
  const table: ImpactRow[] = rows.map(([key, label, unit, f]) => { const a = f(base), b = f(r); return { key, label, unit, base: a, scenario: b, delta: b - a }; });
  const specs = Object.entries(r.pools).flatMap(([k, p]) => p.specs.filter((sp) => !sp.ok).map((sp) => `${k}: ${sp.name} ${sp.value.toFixed(2)} vs ${sp.kind} ${sp.limit}`));
  const baseWarn = new Set(base.warnings.map((w) => w.message));
  return { result: r, table, failedSpecs: specs, newWarnings: r.warnings.filter((w) => !baseWarn.has(w.message)).map((w) => w.message) };
}
