/**
 * Dynamic training plant (Layer 3 of the digital twin: control and monitoring).
 *
 * A reduced-order dynamic model of seven plant areas, connected the way the real plant is:
 *   U-100 CDU (charge, preheat, furnace, desalter, column, overhead)     U-200 FCC (first-principles heat/coke balance)
 *   U-330 Diesel hydrotreater (WABT, analyser, recycle compressor)        U-700 Hydrogen header (SMR, spill to fuel)
 *   U-900 HP steam header (boilers, users)                               U-910 Cooling water (tower, fans)
 *   U-950 Gasoline tank with 2oo3 high-level interlock (conceptual SIS demonstration)
 *
 * Cross-unit couplings:  cooling water -> CDU overhead pressure;  steam header -> VDU vacuum -> VGO yield;
 * FCC coke burn -> HP steam generation;  H2 header pressure -> hydrotreater makeup -> recycle purity -> diesel sulphur;
 * crude rate -> CDU furnace/flooding -> gasoline rundown -> tank level.
 *
 * Static gains come from calibrateDynamics() (steady-state models); dynamic constants are illustrative [A].
 * Fixed step h = 1 s; Euler for lags/integrators (exact ZOH for lags), RK4 for the FCC states.
 * TRAINING MODEL ONLY: this is not plant control logic and it contains no operating procedures.
 */
import { Pid } from "./pid";
import { Lag, DeadTime, Valve, Sensor, RateLimit, ValveFault, SensorFault } from "./blocks";
import { FccDynamic, FccInputs } from "./fccDyn";
import { AlarmManager, AlarmDef } from "./alarms";
import { interp1 } from "../core/numerics";
import { desalterEfficiency } from "../units/cdu";
import type { DynCalibration } from "./calibrate";

export interface TagMeta { tag: string; desc: string; unit: string; lo: number; hi: number; area: string; kind: "PV" | "calc" | "OP" | "status" }
export type FaultId =
  | "cduFurnace" | "desalter" | "flooding" | "preheatFouling" | "pumpWear" | "compressorDeg" | "blowerDeg" | "fccActivity"
  | "h2Constraint" | "reactorTdev" | "cwDisturbance" | "steamDisturbance" | "sensorDrift" | "valveStiction" | "tankHigh" | "feedChange";

export const AREAS: Record<string, string> = {
  "U-100": "Crude distillation (CDU)", "U-200": "Fluid catalytic cracking (FCC)", "U-330": "Diesel hydrotreater",
  "U-700": "Hydrogen header", "U-900": "HP steam header", "U-910": "Cooling water", "U-950": "Gasoline tank farm",
};

/** Operator handles: setpoints of boundary conditions (not controller setpoints, which live on the PIDs). */
export interface PlantInputs { crudeSP: number; fccFeed: number; fccTfeed: number; dhdtFeed: number; twb: number; fans: number; shipPump: boolean; steamUserFactor: number; resetTrip: boolean }

const HIST_DT = 5, HIST_N = 2880; // 4 h of history at 5 s

export class DynamicPlant {
  readonly h = 1;
  t = 0;
  cal: DynCalibration;
  inputs: PlantInputs;
  pids: Record<string, Pid> = {};
  valves: Record<string, Valve> = {};
  sensors: Record<string, Sensor> = {};
  values: Record<string, number> = {};
  meta: Record<string, TagMeta> = {};
  status: Record<string, string> = {};
  alarms: AlarmManager;
  faults: Partial<Record<FaultId, number>> = {}; // fault -> severity 0..1
  trips: Record<string, boolean> = { "I-951": false };
  messages: { t: number; text: string }[] = [];
  private hist = new Map<string, Float32Array>(); private histT = new Float64Array(HIST_N); private histI = 0; private histCount = 0; private histAcc = 0;
  // internal states
  private s: Record<string, number> = {};
  private lags: Record<string, Lag> = {};
  private dts: Record<string, DeadTime> = {};
  private fcc: FccDynamic;
  private smrRamp: RateLimit;
  private analyser = { next: 0, held: 0, buf: null as DeadTime | null };

  constructor(cal: DynCalibration) {
    this.cal = cal;
    const c = cal.cdu, h = this.h;
    this.inputs = { crudeSP: c.F0 * 3.6, fccFeed: cal.fcc.F * 3.6, fccTfeed: cal.fcc.Tfeed - 273.15, dhdtFeed: cal.dhdt.F0 * 3.6, twb: 24, fans: 8, shipPump: true, steamUserFactor: 1, resetTrip: false };
    // ---------- CDU
    const F0t = c.F0 * 3.6;
    this.def("FI-100", "Crude charge", "t/h", 0, 2000, "U-100");
    this.pids["FIC-100"] = new Pid("FIC-100", { Kc: 0.4, Ti: 8, Td: 0 }, 0, 2000, F0t, 60);
    this.valves["FV-100"] = new Valve({ char: "linear", strokeTime: 20, failAction: "closed" }, 60);
    this.sensors["FI-100"] = new Sensor("FI-100", 0, 2000, 2, 0.001, F0t, 11);
    this.lags.crude = new Lag(5, F0t);
    this.def("TI-102", "Furnace inlet temperature (CIT)", "degC", 150, 320, "U-100");
    this.lags.cit = new Lag(900, c.CIT0); this.sensors["TI-102"] = new Sensor("TI-102", 150, 320, 10, 0.0005, c.CIT0, 12);
    this.def("TI-101", "Furnace coil outlet temperature (COT)", "degC", 300, 420, "U-100");
    this.def("FI-102", "Furnace fuel gas", "t/h", 0, 40, "U-100");
    const fuel0 = (c.fired0 / 47e6) * 3.6; // t/h at LHV 47 MJ/kg [A]
    this.s.fuelMax = 2 * fuel0; this.s.fuel0 = fuel0;
    const x0 = 100 * (1 + Math.log(0.5) / Math.log(50));
    this.valves["FV-102"] = new Valve({ char: "equal%", R: 50, strokeTime: 10, failAction: "closed", S: 3, J: 1.5 }, x0);
    this.pids["FIC-102"] = new Pid("FIC-102", { Kc: 0.6, Ti: 6, Td: 0 }, 0, 40, fuel0, x0);
    this.pids["TIC-101"] = new Pid("TIC-101", { Kc: 1.4, Ti: 240, Td: 0 }, 300, 420, c.COT0, (100 * fuel0) / 40);
    this.pids["FIC-102"].mode = "CAS";
    this.sensors["FI-102"] = new Sensor("FI-102", 0, 40, 1, 0.001, fuel0, 13);
    this.sensors["TI-101"] = new Sensor("TI-101", 300, 420, 15, 0.0003, c.COT0, 14);
    this.lags.cot = new Lag(240, c.COT0); this.dts.cot = new DeadTime(20, h, c.COT0);
    this.def("TI-103", "Desalter temperature", "degC", 80, 180, "U-100", "calc");
    this.def("AI-104", "Desalter salt removal", "%", 0, 100, "U-100", "calc");
    this.def("AI-107", "Overhead chloride (HCl indicator)", "ppm", 0, 200, "U-100", "calc");
    this.def("LI-103", "Desalter water interface level", "%", 0, 100, "U-100");
    this.s.desLevel = 50;
    this.pids["LIC-103"] = new Pid("LIC-103", { Kc: 2, Ti: 600, Td: 0 }, 0, 100, 50, 50, true);
    this.valves["LV-103"] = new Valve({ char: "linear", strokeTime: 15, failAction: "closed" }, 50);
    this.sensors["LI-103"] = new Sensor("LI-103", 0, 100, 3, 0.002, 50, 15);
    this.def("XI-105", "Flash-zone vaporisation", "wt%", 30, 70, "U-100", "calc");
    this.def("XI-106", "Atmospheric residue yield", "wt%", 30, 70, "U-100", "calc");
    this.def("XI-108", "Column flooding approach (Souders-Brown)", "%", 40, 110, "U-100", "calc");
    this.def("TI-109", "Column top temperature", "degC", 80, 150, "U-100");
    this.pids["TIC-109"] = new Pid("TIC-109", { Kc: 1.5, Ti: 400, Td: 0 }, 80, 150, c.Ttop0, 50, true); // more reflux -> lower T: direct acting
    this.valves["FV-109"] = new Valve({ char: "linear", strokeTime: 15, failAction: "open" }, 50);
    this.sensors["TI-109"] = new Sensor("TI-109", 80, 150, 20, 0.0005, c.Ttop0, 16);
    this.lags.ttop = new Lag(300, c.Ttop0); this.dts.ttop = new DeadTime(60, h, 50);
    this.def("AI-110", "Naphtha end point (inferential)", "degC", 140, 200, "U-100", "calc");
    this.def("TI-111", "Overhead drum temperature", "degC", 20, 90, "U-100");
    this.lags.tdrum = new Lag(300, c.Tdrum0); this.sensors["TI-111"] = new Sensor("TI-111", 20, 90, 10, 0.001, c.Tdrum0, 17);
    this.def("PI-112", "Overhead drum pressure", "bar", 0.5, 3.5, "U-100");
    this.pids["PIC-112"] = new Pid("PIC-112", { Kc: 3, Ti: 60, Td: 0 }, 0.5, 3.5, c.Pdrum0, 30, true); // vent valve opens on high P
    this.valves["PV-112"] = new Valve({ char: "linear", strokeTime: 10, failAction: "open" }, 30);
    this.sensors["PI-112"] = new Sensor("PI-112", 0.5, 3.5, 2, 0.001, c.Pdrum0, 18);
    this.lags.pdrum = new Lag(60, c.Pdrum0);
    this.def("LI-113", "Overhead drum level", "%", 0, 100, "U-100");
    this.s.drumLevel = 50;
    this.pids["LIC-113"] = new Pid("LIC-113", { Kc: 1.5, Ti: 900, Td: 0 }, 0, 100, 50, 50, true);
    this.valves["LV-113"] = new Valve({ char: "linear", strokeTime: 15, failAction: "closed" }, 50);
    this.sensors["LI-113"] = new Sensor("LI-113", 0, 100, 3, 0.002, 50, 19);
    this.def("XI-150", "VDU flash-zone pressure", "mmHg", 10, 120, "U-100", "calc");
    this.def("XI-151", "VGO yield (LVGO + HVGO)", "wt% of AR", 20, 70, "U-100", "calc");
    this.def("XI-115", "COT, true value (instructor view)", "degC", 300, 420, "U-100", "calc");
    this.def("XI-114", "Furnace efficiency (from fuel and duty)", "%", 50, 100, "U-100", "calc");
    // ---------- FCC
    const b = cal.fcc;
    this.fcc = new FccDynamic(b);
    this.def("FI-200", "FCC feed", "t/h", 0, 400, "U-200");
    this.def("TI-201", "Riser outlet temperature (ROT)", "degC", 480, 580, "U-200");
    this.pids["TIC-201"] = new Pid("TIC-201", { Kc: 2.5, Ti: 60, Td: 0 }, 480, 580, b.ROT - 273.15, 50);
    this.valves["TV-201"] = new Valve({ char: "linear", strokeTime: 15, failAction: "closed" }, 50);
    this.sensors["TI-201"] = new Sensor("TI-201", 480, 580, 5, 0.0005, b.ROT - 273.15, 21);
    this.def("FI-202", "Regenerator air", "t/h", 0, 300, "U-200");
    this.s.airMax = 1.2 * b.air * 3.6;
    this.pids["FIC-202"] = new Pid("FIC-202", { Kc: 0.5, Ti: 10, Td: 0 }, 0, 300, b.air * 3.6, (100 * b.air * 3.6) / this.s.airMax);
    this.pids["FIC-202"].mode = "CAS";
    this.valves["IGV-202"] = new Valve({ char: "linear", strokeTime: 20, failAction: "open" }, (100 * b.air * 3.6) / this.s.airMax);
    this.sensors["FI-202"] = new Sensor("FI-202", 0, 300, 2, 0.002, b.air * 3.6, 22);
    this.def("AI-203", "Flue gas excess O2", "mol%", 0, 10, "U-200");
    this.pids["AIC-203"] = new Pid("AIC-203", { Kc: 1.0, Ti: 300, Td: 0 }, 0, 10, 100 * this.fcc.out.yO2, (100 * b.air * 3.6) / 300);
    this.sensors["AI-203"] = new Sensor("AI-203", 0, 10, 30, 0.003, 100 * this.fcc.out.yO2, 23); // analyser lag
    this.def("TI-204", "Regenerator dense-bed temperature", "degC", 600, 800, "U-200");
    this.sensors["TI-204"] = new Sensor("TI-204", 600, 800, 10, 0.0005, b.Treg - 273.15, 24);
    this.def("XI-205", "Catalyst-to-oil ratio", "kg/kg", 3, 12, "U-200", "calc");
    this.def("XI-206", "Conversion (inferred)", "wt%", 40, 95, "U-200", "calc");
    this.def("XI-207", "Coke on regenerated catalyst", "wt%", 0, 1, "U-200", "calc");
    this.def("XI-208", "Coke make", "t/h", 0, 30, "U-200", "calc");
    this.def("FI-209", "Catalyst circulation", "t/min", 0, 70, "U-200", "calc");
    this.lags.fccFeed = new Lag(30, b.F * 3.6); this.lags.fccTfeed = new Lag(600, b.Tfeed - 273.15);
    // ---------- DHDT
    const d = cal.dhdt;
    const Tin0 = d.WABT0 - 0.5 * d.dTad0;
    this.def("FI-330", "DHDT feed", "t/h", 0, 600, "U-330");
    this.def("TI-331", "Reactor inlet temperature", "degC", 280, 420, "U-330");
    this.pids["TIC-331"] = new Pid("TIC-331", { Kc: 1.2, Ti: 300, Td: 0 }, 280, 420, Tin0, 50);
    this.valves["FV-331"] = new Valve({ char: "equal%", R: 50, strokeTime: 10, failAction: "closed" }, 50);
    this.sensors["TI-331"] = new Sensor("TI-331", 280, 420, 10, 0.0003, Tin0, 31);
    this.lags.tin = new Lag(300, Tin0); this.dts.tin = new DeadTime(30, h, 50);
    this.s.Tin0 = Tin0;
    this.def("TI-332", "Weighted average bed temperature (WABT)", "degC", 300, 430, "U-330", "calc");
    this.def("AI-333", "Product sulphur (on-line analyser)", "ppm", 0, 50, "U-330");
    this.def("XI-334", "Product sulphur (true, not visible on a real plant)", "ppm", 0, 50, "U-330", "calc");
    this.analyser.held = d.S0; this.analyser.buf = new DeadTime(600, h, d.S0);
    this.def("FI-335", "Recycle gas (relative to design)", "%", 0, 120, "U-330");
    this.def("AI-336", "Recycle gas H2 purity", "mol%", 50, 100, "U-330");
    this.lags.purity = new Lag(900, d.purity0);
    this.def("XI-338", "Reactor inlet, true value (instructor view)", "degC", 280, 420, "U-330", "calc");
    this.def("XI-337", "Catalyst relative activity", "%", 0, 120, "U-330", "calc");
    // ---------- H2 header
    const h2 = cal.h2;
    const prod0 = h2.producers.reduce((a, p) => a + p.kgps, 0) + h2.smr;
    const cons0 = h2.consumers.reduce((a, p) => a + p.kgps, 0);
    this.s.h2Excess0 = Math.max(0, prod0 - cons0);
    this.s.smrCap = 1.25 * h2.smr;
    this.def("PI-701", "H2 header pressure", "bar", 10, 26, "U-700");
    this.s.Ph2 = 20;
    this.pids["PIC-701"] = new Pid("PIC-701", { Kc: 4, Ti: 900, Td: 0 }, 10, 26, 20, 80);
    this.sensors["PI-701"] = new Sensor("PI-701", 10, 26, 2, 0.0005, 20, 71);
    this.smrRamp = new RateLimit(100, 0.05); // %/s load ramp limit [A]
    this.lags.smr = new Lag(600, 100);
    this.def("FI-702", "SMR hydrogen production", "t/h", 0, 12, "U-700");
    this.def("XI-703", "SMR load", "%", 0, 125, "U-700", "calc");
    this.pids["PIC-704"] = new Pid("PIC-704", { Kc: 5, Ti: 120, Td: 0 }, 10, 26, 21.5, 0, true);
    this.valves["PV-704"] = new Valve({ char: "linear", strokeTime: 5, failAction: "open" }, 0);
    this.def("FI-704", "H2 spilled to fuel gas", "t/h", 0, 10, "U-700");
    this.def("FI-705", "Net H2 from CCR", "t/h", 0, 15, "U-700");
    this.def("FI-706", "H2 delivered to consumers", "t/h", 0, 30, "U-700", "calc");
    this.def("XI-707", "H2 shortfall to consumers", "t/h", 0, 10, "U-700", "calc");
    this.lags.ccr = new Lag(120, h2.producers.find((p) => p.name.startsWith("CCR"))?.kgps ?? 0);
    // ---------- steam
    const st = cal.steam;
    this.def("PI-901", "HP steam header pressure", "bar", 30, 50, "U-900");
    this.s.Pst = 42;
    this.pids["PIC-901"] = new Pid("PIC-901", { Kc: 3, Ti: 240, Td: 0 }, 30, 50, 42, 80);
    this.lags.boiler = new Lag(180, st.boilers); this.dts.boiler = new DeadTime(20, h, 80);
    this.s.boilerMax = st.boilers / 0.6 * 0.75; // boilers run at 80 % of capacity at base [A]
    this.def("FI-902", "Boiler steam production", "t/h", 0, 600, "U-900");
    this.def("FI-903", "Process HP steam generation", "t/h", 0, 600, "U-900", "calc");
    this.def("FI-904", "Steam users (MP + LP via letdown/turbines)", "t/h", 0, 800, "U-900", "calc");
    this.sensors["PI-901"] = new Sensor("PI-901", 30, 50, 2, 0.0005, 42, 91);
    // ---------- cooling water
    this.def("TI-911", "Cooling water supply temperature", "degC", 15, 45, "U-910");
    this.lags.tcw = new Lag(900, 30); this.sensors["TI-911"] = new Sensor("TI-911", 15, 45, 30, 0.001, 30, 92);
    this.def("XI-912", "Cooling tower fans in service", "-", 0, 8, "U-910", "status");
    // ---------- tank farm + interlock
    this.def("LI-951", "Gasoline tank TK-951 level (2oo3 voted)", "%", 0, 100, "U-950");
    for (const k of ["A", "B", "C"]) this.sensors[`LT-951${k}`] = new Sensor(`LT-951${k}`, 0, 100, 5, 0.001, 55, 95 + k.charCodeAt(0));
    this.s.tank = 55; this.s.shipOn = 0; this.s.act = 1; this.s.foul = 1; this.s.tankCap = cal.tank.gasoline * 3600 * 72; // 72 h of rundown [A]
    this.lags.rundown = new Lag(3600, cal.tank.gasoline * 3.6);
    this.def("FI-952", "Gasoline rundown to TK-951", "t/h", 0, 500, "U-950");
    this.def("FI-953", "Shipment pump P-951 flow", "t/h", 0, 800, "U-950");
    this.def("XI-954", "Interlock I-951 (tank overfill)", "-", 0, 1, "U-950", "status");

    this.alarms = new AlarmManager(this.alarmDefs());
    this.stepOnce(); // populate values
    this.t = 0;
  }

  private def(tag: string, desc: string, unit: string, lo: number, hi: number, area: string, kind: TagMeta["kind"] = "PV") { this.meta[tag] = { tag, desc, unit, lo, hi, area, kind }; }

  private alarmDefs(): AlarmDef[] {
    const c = this.cal.cdu, d = this.cal.dhdt, b = this.cal.fcc;
    const A = (tag: string, level: AlarmDef["level"], limit: number, priority: AlarmDef["priority"], message: string, deadband = 0, onDelay = 5): AlarmDef =>
      ({ tag, level, limit, priority, message, deadband: deadband || 0.01 * (this.meta[tag].hi - this.meta[tag].lo), onDelay, unit: this.meta[tag].unit });
    return [
      A("FI-100", "L", 0.95 * c.F0 * 3.6, "medium", "Crude charge below target"),
      { tag: "FIC-100.OP", level: "H", limit: 90, priority: "low", deadband: 2, onDelay: 30, message: "Charge valve FV-100 nearly fully open: no margin left (pump capability?)", unit: "%" },
      A("TI-102", "L", c.CIT0 - 6, "medium", "Furnace inlet temperature low: preheat train recovering less heat (fouling?)", 0, 60),
      { tag: "FIC-202.OP", level: "H", limit: 95, priority: "medium", deadband: 1, onDelay: 30, message: "Air blower at maximum: no air margin left", unit: "%" },
      A("FI-102", "H", 1.15 * this.s.fuel0, "medium", "Furnace firing high for the duty: check efficiency (excess air, fouled convection, burners)"),
      { tag: "PIC-112.OP", level: "H", limit: 70, priority: "low", deadband: 2, onDelay: 30, message: "Overhead vent valve wide open: light ends lost to fuel gas", unit: "%" },
      A("TI-101", "H", c.COT0 + 8, "high", "CDU COT high: coking/cracking risk in coil and flash zone"),
      A("TI-101", "L", c.COT0 - 10, "medium", "CDU COT low: distillate lost to residue"),
      A("AI-107", "H", 2 * c.hcl0, "medium", "Overhead chloride high: corrosion risk"),
      A("LI-103", "H", 75, "medium", "Desalter interface high: water carry-over risk"),
      A("LI-103", "L", 25, "medium", "Desalter interface low: oil under-carry to brine"),
      A("XI-108", "H", 85, "high", "Column approaching flood"),
      A("XI-108", "HH", 92, "critical", "Column at flooding limit"),
      A("PI-112", "H", c.Pdrum0 + 0.6, "high", "Overhead drum pressure high"),
      A("LI-113", "H", 80, "medium", "Overhead drum level high"),
      A("LI-113", "L", 20, "medium", "Overhead drum level low"),
      A("XI-150", "H", c.vduPflash0 + 15, "medium", "VDU vacuum deteriorating"),
      A("TI-201", "H", b.ROT - 273.15 + 12, "high", "ROT high: over-cracking, dry gas"),
      A("TI-201", "L", b.ROT - 273.15 - 15, "high", "ROT low: conversion lost"),
      A("TI-204", "H", b.Treg - 273.15 + 25, "high", "Regenerator temperature high"),
      A("TI-204", "HH", b.Treg - 273.15 + 45, "critical", "Regenerator temperature at metallurgy limit"),
      A("AI-203", "L", 1.0, "high", "Low excess O2: afterburn / partial burn risk"),
      A("AI-203", "LL", 0.4, "critical", "Very low excess O2"),
      A("XI-207", "H", 0.15, "medium", "Coke on regenerated catalyst high: activity loss"),
      A("AI-333", "H", 0.9 * Math.max(10, d.S0), "high", "Diesel sulphur approaching specification"),
      A("AI-333", "HH", Math.max(10, d.S0 * 1.2), "critical", "Diesel sulphur off-specification"),
      A("TI-332", "H", d.WABT0 + 12, "high", "WABT high: catalyst deactivation / runaway margin"),
      A("AI-336", "L", d.purity0 - 6, "high", "Recycle gas purity low"),
      A("FI-335", "L", 85, "medium", "Recycle gas circulation low"),
      A("PI-701", "L", 18.5, "high", "H2 header pressure low"),
      A("PI-701", "LL", 17, "critical", "H2 header pressure very low: consumers starved"),
      A("XI-707", "H", 0.2, "high", "Hydrogen shortfall to hydroprocessing"),
      A("PI-901", "L", 39.5, "high", "HP steam header pressure low"),
      A("PI-901", "LL", 37.5, "critical", "HP steam header pressure very low"),
      A("TI-911", "H", 33, "medium", "Cooling water supply hot"),
      A("LI-951", "H", 85, "high", "Tank TK-951 high level"),
      A("LI-951", "HH", 95, "critical", "Tank TK-951 high-high level (interlock I-951)"),
    ];
  }

  // ------------------------------------------------------------------ faults
  setFault(id: FaultId, severity: number) {
    if (severity <= 0) { this.clearFault(id); return; }
    this.faults[id] = Math.min(1, severity);
    if (id === "sensorDrift") this.sensors["TI-101"].setFault("drift", -0.0015 * severity); // reads low -> controller over-fires
    if (id === "reactorTdev") this.sensors["TI-331"].setFault("bias", 10 * severity);       // reads high -> true WABT falls
    if (id === "valveStiction") { this.valves["FV-102"].spec.S = 2 + 4 * severity; this.valves["FV-102"].setFault("stiction"); }
    if (id === "tankHigh") this.inputs.shipPump = false;
    this.msg(`Disturbance introduced: ${id} (severity ${(100 * severity).toFixed(0)} %)`);
  }
  clearFault(id: FaultId) {
    delete this.faults[id];
    if (id === "sensorDrift") this.sensors["TI-101"].setFault("none");
    if (id === "reactorTdev") this.sensors["TI-331"].setFault("none");
    if (id === "valveStiction") this.valves["FV-102"].setFault("none");
    if (id === "tankHigh") this.inputs.shipPump = true;
    this.msg(`Disturbance removed: ${id}`);
  }
  setSensorFault(tag: string, f: SensorFault, arg = 0) { this.sensors[tag]?.setFault(f, arg); }
  setValveFault(tag: string, f: ValveFault) { this.valves[tag]?.setFault(f); }
  private sev(id: FaultId) { return this.faults[id] ?? 0; }
  private msg(text: string) { this.messages.push({ t: this.t, text }); if (this.messages.length > 300) this.messages.shift(); }

  // ------------------------------------------------------------------ simulation
  step(n = 1) { for (let i = 0; i < n; i++) this.stepOnce(); }

  private stepOnce() {
    const h = this.h, c = this.cal.cdu, d = this.cal.dhdt, I = this.inputs, P = this.pids, V = this.valves, S = this.sensors, v = this.values;
    const s = this.s;
    // ======================= cooling water (U-910)
    const fansOut = Math.round(3 * this.sev("cwDisturbance"));
    const fans = Math.max(1, I.fans - fansOut);
    const twb = I.twb + 3 * this.sev("cwDisturbance");
    const approach = 6 * Math.pow(8 / fans, 0.5);
    const tcw = this.lags.tcw.step(twb + approach, h);
    v["TI-911"] = S["TI-911"].step(tcw, h); v["XI-912"] = fans;
    // ======================= CDU (U-100)
    const pumpHealth = 1 - 0.55 * this.sev("pumpWear"); // head/flow capability (impeller wear, wear-ring clearance)
    const opF = P["FIC-100"].step(S["FI-100"].pv, h);
    P["FIC-100"].sp = I.crudeSP;
    V["FV-100"].step(opF, h);
    const Fmax = (c.F0 * 3.6) / 0.6;
    const crude = this.lags.crude.step(Fmax * V["FV-100"].flowFraction() * Math.sqrt(pumpHealth), h); // t/h
    v["FI-100"] = S["FI-100"].step(crude, h);
    const F = crude / 3.6; // kg/s
    // preheat train: fouling multiplier on design resistances (grows with the fouling disturbance), throughput effect [A]
    s.foul = s.foul + h * (this.sev("preheatFouling") * 2) / 3600; // accelerated: +2 x design resistance per hour at full severity
    if (!this.faults.preheatFouling) s.foul = Math.max(1, s.foul);
    const citClean = interp1(c.foulMult, c.foulCIT, Math.min(6, s.foul));
    const citSS = c.Tcrude + (citClean - c.Tcrude) * Math.pow(F / c.F0, -0.2);
    const cit = this.lags.cit.step(citSS, h);
    v["TI-102"] = S["TI-102"].step(cit, h);
    // furnace: TIC-101 (master) -> FIC-102 (fuel, slave) -> FV-102
    const cotPv = S["TI-101"].pv;
    const spFuel = P["TIC-101"].step(cotPv, h);
    const opFuel = P["FIC-102"].step(S["FI-102"].pv, h, (spFuel / 100) * 40);
    V["FV-102"].step(opFuel, h);
    const fuel = s.fuelMax * V["FV-102"].flowFraction(); // t/h
    v["FI-102"] = S["FI-102"].step(fuel, h);
    const eff = (c.eff0 / 100) * (1 - 0.18 * this.sev("cduFurnace"));
    const Qabs = (fuel / 3.6) * 47e6 * eff;
    const cotSS = cit + Qabs / (Math.max(1, F) * c.cpEff);
    const cot = this.lags.cot.step(this.dts.cot.step(cotSS), h);
    v["TI-101"] = S["TI-101"].step(cot, h);
    v["XI-115"] = cot; // instructor view: true COT
    v["XI-114"] = 100 * eff;
    // desalter
    const tDes = c.Tcrude + ((c.desT0 - c.Tcrude) * (cit - c.Tcrude)) / (c.CIT0 - c.Tcrude);
    const effMax = c.desEffMax * (1 - 0.3 * this.sev("desalter")) * (1 - 0.15 * this.sev("feedChange"));
    const desEff = desalterEfficiency(tDes, effMax, c.desTopt);
    const saltIn = (c.salt0 / (1 - c.desEff0 / 100)) * (1 + 1.5 * this.sev("feedChange"));
    const saltOut = saltIn * (1 - desEff / 100);
    v["TI-103"] = tDes; v["AI-104"] = desEff; v["AI-107"] = (c.hcl0 * saltOut) / c.salt0;
    const washIn = 50 * (F / c.F0), brineOut = 100 * V["LV-103"].flowFraction() * (1 + 0.6 * this.sev("desalter"));
    s.desLevel = Math.max(0, Math.min(100, s.desLevel + (h * (washIn - brineOut)) / 120));
    v["LI-103"] = S["LI-103"].step(s.desLevel, h);
    V["LV-103"].step(P["LIC-103"].step(v["LI-103"], h), h);
    // flash zone and column hydraulics
    const heavy = 3 * this.sev("feedChange"); // heavier crude: ~3 wt% less vaporised at the same COT [A]
    const lift = c.lift0 - heavy + c.liftPerK * (cot - c.COT0);
    const ar = c.ar0 + heavy + c.arPerK * (cot - c.COT0);
    v["XI-105"] = lift; v["XI-106"] = ar;
    // overhead: condenser approach rises with CW temperature; drum pressure follows bubble pressure
    const tdrum = this.lags.tdrum.step(c.Tdrum0 + (tcw - 30) * 1.0, h);
    v["TI-111"] = S["TI-111"].step(tdrum, h);
    const pBub = (T: number) => interp1(c.tvpT, c.tvpP, T);
    const pNat = c.Pdrum0 + (pBub(tdrum) - pBub(c.Tdrum0)) * 0.8 + 0.6 * (F / c.F0 - 1);
    const opP = P["PIC-112"].step(S["PI-112"].pv, h);
    V["PV-112"].step(opP, h);
    const pdrum = this.lags.pdrum.step(Math.max(0.9, pNat - 0.012 * (V["PV-112"].pos - 30)), h);
    v["PI-112"] = S["PI-112"].step(pdrum, h);
    const cap = 1 - 0.15 * this.sev("flooding");
    const Vload = (F * lift) / (c.F0 * c.lift0);
    v["XI-108"] = (78 * Vload * Math.sqrt((c.Pdrum0 + 0.4) / (pdrum + 0.4))) / cap;
    // top temperature by reflux (FOPDT), naphtha end point inferential
    const opR = P["TIC-109"].step(S["TI-109"].pv, h);
    V["FV-109"].step(opR, h);
    const ttop = this.lags.ttop.step(c.Ttop0 - 0.4 * (this.dts.ttop.step(V["FV-109"].pos) - 50) + 0.3 * (cot - c.COT0) + 8 * (F / c.F0 - 1), h);
    v["TI-109"] = S["TI-109"].step(ttop, h);
    v["AI-110"] = 160 + 1.0 * (ttop - c.Ttop0);
    // overhead drum level: condensed liquid in, reflux + distillate out (integrating)
    const condIn = 100 * (F / c.F0) * (1 + 0.004 * (cot - c.COT0));
    const refl = 50 + 0.8 * (V["FV-109"].pos - 50), dist = 50 * V["LV-113"].flowFraction() / 0.5;
    s.drumLevel = Math.max(0, Math.min(100, s.drumLevel + (h * (condIn - refl - dist)) / 300));
    v["LI-113"] = S["LI-113"].step(s.drumLevel, h);
    V["LV-113"].step(P["LIC-113"].step(v["LI-113"], h), h);
    // ======================= HP steam (U-900) (before VDU because ejectors use it)
    const fccOut = this.fcc.out;
    const st = this.cal.steam;
    const procGen = st.processGen * (0.85 + 0.15 * fccOut.Rb / (this.cal.fcc.F * this.cal.fcc.cokeYield));
    // users (letdown stations, turbines) draw less as header pressure falls (self-regulation) [A]
    const users = st.users * I.steamUserFactor * (1 + 0.25 * this.sev("steamDisturbance")) * Math.pow(Math.max(0.1, s.Pst / 42), 1.5);
    const opB = P["PIC-901"].step(S["PI-901"].pv, h);
    const boiler = this.lags.boiler.step((this.dts.boiler.step(opB) / 100) * s.boilerMax, h);
    s.Pst = Math.max(20, Math.min(50, s.Pst + (h * (procGen + boiler - users)) / 20000)); // header + drum capacitance C = 20 t/bar [A]
    v["PI-901"] = S["PI-901"].step(s.Pst, h);
    v["FI-902"] = boiler * 3.6; v["FI-903"] = procGen * 3.6; v["FI-904"] = users * 3.6;
    // VDU vacuum depends on ejector motive steam pressure (MP from HP letdown)
    const pflash = c.vduPflash0 + 6 * Math.max(0, 40 - s.Pst);
    v["XI-150"] = pflash; v["XI-151"] = c.vgo0 + c.vgoPerMmHg * (pflash - c.vduPflash0);
    // ======================= FCC (U-200)
    const b = this.cal.fcc;
    const ff = this.lags.fccFeed.step(I.fccFeed, h);
    const tf = this.lags.fccTfeed.step(I.fccTfeed, h);
    v["FI-200"] = ff;
    const opRot = P["TIC-201"].step(S["TI-201"].pv, h);
    V["TV-201"].step(opRot, h);
    const G = (b.G / 0.5) * V["TV-201"].flowFraction();
    const o2sp = P["AIC-203"].step(S["AI-203"].pv, h);
    const opAir = P["FIC-202"].step(S["FI-202"].pv, h, (o2sp / 100) * 300);
    V["IGV-202"].step(opAir, h);
    const blower = 1 - 0.2 * this.sev("blowerDeg");
    const air = (s.airMax * V["IGV-202"].flowFraction() * blower) / 3.6;
    v["FI-202"] = S["FI-202"].step(air * 3.6, h);
    const act = 1 - 0.25 * this.sev("fccActivity");
    const u: FccInputs = { F: ff / 3.6, Tfeed: tf + 273.15, G, air, activity: act, ccrFactor: 1 + 1.2 * this.sev("feedChange"), Tair: b.Tair };
    const o = this.fcc.step(u, h);
    v["TI-201"] = S["TI-201"].step(o.ROT - 273.15, h);
    v["AI-203"] = S["AI-203"].step(100 * o.yO2, h);
    v["TI-204"] = S["TI-204"].step(o.Treg - 273.15, h);
    v["XI-205"] = o.CTO; v["XI-206"] = 100 * o.X; v["XI-207"] = 100 * o.Crgc; v["XI-208"] = o.Ck * 3.6; v["FI-209"] = (G * 60) / 1000;
    this.status["FCC model"] = o.valid ? "valid" : "outside validated window";
    // ======================= H2 header (U-700)
    const h2 = this.cal.h2;
    const ccrNom = h2.producers.find((p) => p.name.startsWith("CCR"))?.kgps ?? 0;
    const ccr = this.lags.ccr.step(ccrNom, h);
    const others = h2.producers.filter((p) => !p.name.startsWith("CCR")).reduce((a, p) => a + p.kgps, 0);
    const opSmr = P["PIC-701"].step(S["PI-701"].pv, h);
    const smrMaxLoad = 125 * (1 - 0.45 * this.sev("h2Constraint"));
    const load = this.lags.smr.step(this.smrRamp.step(Math.min(smrMaxLoad, opSmr * 1.25), h), h);
    const smr = (this.s.smrCap / 1.25) * (load / 100) * 1.0;
    const opSpill = P["PIC-704"].step(S["PI-701"].pv, h);
    V["PV-704"].step(opSpill, h);
    const spill = 0.3 * (ccrNom + others + this.s.smrCap) * V["PV-704"].flowFraction() * Math.sqrt(Math.max(0, s.Ph2 - 6) / 15);
    // consumers: flow-controlled demands, starved when header pressure falls below what their control valves need
    const demandScale = (name: string) => name.startsWith("Diesel") ? (I.dhdtFeed / 3.6) / d.F0 : 1;
    let demand = 0, delivered = 0;
    const avail = Math.min(1, Math.sqrt(Math.max(0, s.Ph2 - 15) / (19 - 15)));
    for (const cns of h2.consumers) { const dm = cns.kgps * demandScale(cns.name); demand += dm; delivered += dm * avail; }
    const dhdtDem = (h2.consumers.find((x) => x.name.startsWith("Diesel"))?.kgps ?? d.h2) * demandScale("Diesel");
    const excess = this.s.h2Excess0; // flows to fuel at base (purge/PSA tail not modelled separately)
    const RTMV = (8.314 * 313) / (0.002016 * 800) / 1e5; // bar per kg in 800 m3
    s.Ph2 = Math.max(5, Math.min(30, s.Ph2 + h * RTMV * (ccr + others + smr - delivered - spill - excess)));
    v["PI-701"] = S["PI-701"].step(s.Ph2, h);
    v["FI-702"] = smr * 3.6; v["XI-703"] = load; v["FI-704"] = spill * 3.6; v["FI-705"] = ccr * 3.6; v["FI-706"] = delivered * 3.6; v["XI-707"] = (demand - delivered) * 3.6;
    // ======================= DHDT (U-330)
    const opT = P["TIC-331"].step(S["TI-331"].pv, h);
    V["FV-331"].step(opT, h);
    const tin = this.lags.tin.step(s.Tin0 + 0.9 * (this.dts.tin.step(V["FV-331"].pos) - 50) * 0.6, h);
    v["TI-331"] = S["TI-331"].step(tin, h);
    v["XI-338"] = tin; // instructor view: true reactor inlet temperature
    const Fd = I.dhdtFeed / 3.6;
    const dTad = d.dTad0 * (1 + 0.1 * this.sev("feedChange"));
    const wabt = tin + 0.5 * dTad;
    v["TI-332"] = wabt; v["FI-330"] = I.dhdtFeed;
    const circ = Math.pow(1 - 0.25 * this.sev("compressorDeg"), 1.5);
    v["FI-335"] = 100 * circ;
    const h2frac = dhdtDem > 0 ? Math.min(1, (dhdtDem * avail) / dhdtDem) : 1;
    const purity = this.lags.purity.step(d.purity0 - 30 * (1 - h2frac), h);
    v["AI-336"] = purity;
    v["XI-337"] = 100 * s.act;
    const lnS = Math.log(d.S0) + d.dlnS_dT * (wabt - d.WABT0) + d.dlnS_dlnGas * Math.log(Math.max(0.05, circ)) + d.dlnS_dPurity * (purity - d.purity0) + d.dlnS_dAct * (s.act - 1)
      + Math.log(1 + 1.2 * this.sev("feedChange")) /* more refractory S and N in a heavier sour diesel */ + 0.8 * Math.log(Math.max(0.2, Fd / d.F0));
    const sTrue = Math.exp(lnS);
    v["XI-334"] = sTrue;
    // analyser: 10 min transport/sample dead time, 5 min cycle, holds between updates
    const delayed = this.analyser.buf!.step(sTrue);
    if (this.t >= this.analyser.next) { this.analyser.held = delayed; this.analyser.next = this.t + 300; }
    v["AI-333"] = this.analyser.held;
    // ======================= tank farm + 2oo3 interlock (U-950)
    const rundown = this.trips["I-951"] ? 0 : this.lags.rundown.step(this.cal.tank.gasoline * 3.6 * (crude / (c.F0 * 3.6)), h);
    // shipments are batched: P-951 runs from 65 % down to 40 % when the jetty/pipeline is available
    if (s.tank > 65) s.shipOn = 1; else if (s.tank < 40) s.shipOn = 0;
    const shipping = I.shipPump && s.shipOn === 1;
    const ship = shipping ? this.cal.tank.gasoline * 3.6 * 1.6 : 0;
    s.tank = Math.max(0, Math.min(100, s.tank + (h * ((rundown - ship) / 3.6)) / s.tankCap * 100));
    const lts = ["A", "B", "C"].map((k) => this.sensors[`LT-951${k}`].step(s.tank, h));
    const sorted = [...lts].sort((a, b2) => a - b2);
    v["LI-951"] = sorted[1]; // median select = 2oo3 for display
    for (const [i, k] of ["A", "B", "C"].entries()) v[`LT-951${k}`] = lts[i];
    const votes = lts.filter((x) => x > 95).length;
    if (votes >= 2 && !this.trips["I-951"]) { this.trips["I-951"] = true; this.msg("Interlock I-951 tripped (2oo3 LAHH): rundown valve XV-951 closed, rundown diverted to slop tank (conceptual demonstration)"); }
    if (I.resetTrip && this.trips["I-951"] && votes < 2) { this.trips["I-951"] = false; I.resetTrip = false; this.msg("Interlock I-951 reset (conditions healthy)"); }
    v["FI-952"] = rundown; v["FI-953"] = ship; v["XI-954"] = this.trips["I-951"] ? 1 : 0;
    this.status["P-951"] = shipping ? "running" : I.shipPump ? "standby (batch)" : "unavailable";
    this.status["XV-951"] = this.trips["I-951"] ? "closed (tripped)" : "open";
    // ======================= controller outputs as tags
    for (const [k, p] of Object.entries(P)) { v[`${k}.OP`] = p.op; v[`${k}.SP`] = p.sp; }
    for (const [k, va] of Object.entries(V)) v[`${k}.POS`] = va.pos;
    // ======================= alarms + history
    const bad: Record<string, boolean> = {};
    for (const [k, se] of Object.entries(S)) bad[k] = se.bad;
    this.alarms.scan(this.t, h, v, bad);
    this.t += h;
    this.histAcc += h;
    if (this.histAcc >= HIST_DT) { this.histAcc = 0; this.record(); }
  }

  private record() {
    const i = this.histI;
    this.histT[i] = this.t;
    for (const [k, x] of Object.entries(this.values)) {
      let a = this.hist.get(k);
      if (!a) { a = new Float32Array(HIST_N).fill(NaN); this.hist.set(k, a); }
      a[i] = x;
    }
    this.histI = (i + 1) % HIST_N; this.histCount = Math.min(HIST_N, this.histCount + 1);
  }
  /** Trend data for the given tags over the last `window` seconds. */
  trend(tags: string[], window = 3600) {
    const n = this.histCount, out: { t: number[]; series: Record<string, number[]> } = { t: [], series: {} };
    for (const k of tags) out.series[k] = [];
    for (let j = 0; j < n; j++) {
      const i = (this.histI - n + j + HIST_N) % HIST_N;
      if (this.histT[i] < this.t - window) continue;
      out.t.push(this.histT[i]);
      for (const k of tags) out.series[k].push(this.hist.get(k)?.[i] ?? NaN);
    }
    return out;
  }
  snapshot() {
    return {
      t: this.t, values: { ...this.values }, status: { ...this.status }, trips: { ...this.trips }, faults: { ...this.faults },
      pids: Object.fromEntries(Object.entries(this.pids).map(([k, p]) => [k, { mode: p.mode, sp: p.sp, op: p.op, tuning: { ...p.tuning }, direct: p.direct, pvLo: p.pvLo, pvHi: p.pvHi }])),
      valves: Object.fromEntries(Object.entries(this.valves).map(([k, va]) => [k, { pos: va.pos, fault: va.fault }])),
      sensors: Object.fromEntries(Object.entries(this.sensors).map(([k, se]) => [k, { pv: se.pv, fault: se.fault, bad: se.bad }])),
      alarms: this.alarms.summary(), alarmKpis: this.alarms.kpis(this.t), messages: this.messages.slice(-50), inputs: { ...this.inputs },
    };
  }
}
