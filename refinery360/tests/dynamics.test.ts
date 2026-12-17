import { describe, it, expect, beforeAll } from "vitest";
import { Lag, DeadTime, Fopdt, Valve } from "../src/sim/dynamics/blocks";
import { Pid } from "../src/sim/dynamics/pid";
import { tune, simulateLoop, identifyFopdt } from "../src/sim/dynamics/tuning";
import { FccDynamic } from "../src/sim/dynamics/fccDyn";
import { AlarmManager } from "../src/sim/dynamics/alarms";
import { DynamicPlant } from "../src/sim/dynamics/plant";
import { calibrateDynamics, DynCalibration } from "../src/sim/dynamics/calibrate";
import { runRefinery, RefineryResult } from "../src/sim/flowsheet/refinery";
import { ftProbability, minimalCutSets, kOutOfN, weibullMtbf, availability } from "../src/sim/analysis/rca";
import { SCENARIOS, steadyImpact } from "../src/sim/analysis/scenarios";

describe("dynamic blocks", () => {
  it("first-order lag is the exact ZOH solution 1 - exp(-t/tau)", () => {
    const l = new Lag(30, 0);
    for (let k = 1; k <= 100; k++) { l.step(1, 1); expect(l.y).toBeCloseTo(1 - Math.exp(-k / 30), 12); }
  });
  it("dead time delays a signal by exactly theta", () => {
    const d = new DeadTime(5, 1, 0); const out: number[] = [];
    for (let k = 0; k < 10; k++) out.push(d.step(k));
    expect(out).toEqual([0, 0, 0, 0, 0, 0, 1, 2, 3, 4]);
  });
  it("equal-percentage valve: flow fraction R^(x-1)", () => {
    const v = new Valve({ char: "equal%", R: 50, strokeTime: 1, failAction: "closed" }, 50);
    expect(v.flowFraction()).toBeCloseTo(Math.pow(50, -0.5), 12);
  });
});

describe("PID control and tuning", () => {
  it("SIMC tuning on an FOPDT: no offset, small overshoot, quarter-decay for Ziegler-Nichols", () => {
    const m = { K: 1.5, tau: 60, theta: 10 };
    const simc = simulateLoop(m, tune(m, "SIMC"));
    const n = simc.pv.length, iD = simc.t.findIndex((t) => t >= 0.55 * simc.t[n - 1]);
    expect(Math.abs(simc.pv[iD - 1] - simc.sp[iD - 1])).toBeLessThan(0.05); // integral action removes offset
    expect(simc.metricsSp.overshoot).toBeLessThan(10);
    const zn = simulateLoop(m, tune(m, "ZN"));
    expect(zn.metricsSp.decayRatio).toBeGreaterThan(0.15); expect(zn.metricsSp.decayRatio).toBeLessThan(0.5);
  });
  it("bumpless MAN -> AUTO transfer and output limits under saturation (anti-windup)", () => {
    const p = new Pid("t", { Kc: 2, Ti: 10, Td: 0 }, 0, 100, 50, 40);
    p.mode = "MAN"; p.op = 37; p.step(55, 1); p.step(55, 1);
    p.mode = "AUTO"; p.pvTrack = true;
    const u = p.step(55, 1);
    expect(Math.abs(u - 37)).toBeLessThan(0.5); // SP tracked PV in MAN, so no bump
    p.sp = 100; for (let k = 0; k < 500; k++) p.step(0, 1); // huge persistent error
    expect(p.op).toBe(100);
    expect(p.I).toBeLessThan(250); // integrator does not wind up without bound
    p.sp = 50; let steps = 0; while (p.step(80, 1) > 1 && steps < 2000) steps++; // error reverses
    expect(steps).toBeLessThan(30); // without anti-windup the integrator (~1e4) would need > 1000 steps
  });
  it("two-point identification recovers an FOPDT within 3 %", () => {
    const p = new Fopdt(2, 30, 5, 0.1, 0, 0); const t: number[] = [], y: number[] = [];
    for (let k = 0; k < 4000; k++) { y.push(p.step(k * 0.1 >= 1 ? 1 : 0, 0.1)); t.push(k * 0.1); }
    const m = identifyFopdt(t, y, 1, 1);
    expect(m.K).toBeCloseTo(2, 2); expect(Math.abs(m.tau / 30 - 1)).toBeLessThan(0.03); expect(Math.abs(m.theta - 5)).toBeLessThan(0.3);
  });
});

describe("alarm state machine", () => {
  it("on-delay, deadband, acknowledge and return-to-normal", () => {
    const am = new AlarmManager([{ tag: "T", level: "H", limit: 100, priority: "high", deadband: 2, onDelay: 3, message: "T high" }]);
    am.scan(0, 1, { T: 101 }); am.scan(1, 1, { T: 101 });
    expect(am.summary().length).toBe(0); // on-delay not elapsed
    am.scan(2, 1, { T: 101 });
    expect(am.summary()[0].state).toBe("UNACK");
    am.scan(3, 1, { T: 99 }); // inside deadband: still active
    expect(am.summary()[0].active).toBe(true);
    am.ack("T.H", 4); expect(am.summary()[0].state).toBe("ACK");
    am.scan(5, 1, { T: 97 });
    expect(am.summary().length).toBe(0); // acknowledged + cleared -> normal
  });
});

describe("reliability maths", () => {
  it("fault tree OR/AND, minimal cut sets, k-out-of-n, Weibull", () => {
    const ft = { id: "top", label: "", gate: "AND" as const, children: [{ id: "a", label: "", p: 0.1 }, { id: "o", label: "", gate: "OR" as const, children: [{ id: "b", label: "", p: 0.2 }, { id: "c", label: "", p: 0.3 }] }] };
    expect(ftProbability(ft)).toBeCloseTo(0.1 * (1 - 0.8 * 0.7), 12);
    expect(minimalCutSets(ft)).toEqual([["a", "b"], ["a", "c"]]);
    expect(kOutOfN(1, 2, 0.9)).toBeCloseTo(0.99, 12);
    expect(kOutOfN(2, 3, 0.9)).toBeCloseTo(3 * 0.81 * 0.1 + 0.729, 12);
    expect(weibullMtbf(1, 1000)).toBeCloseTo(1000, 6); // exponential case
    expect(weibullMtbf(2, 1000)).toBeCloseTo(886.2269, 3); // eta * sqrt(pi)/2
    expect(availability(990, 10)).toBeCloseTo(0.99, 12);
  });
});

let base: RefineryResult; let cal: DynCalibration;
beforeAll(() => { base = runRefinery(); cal = calibrateDynamics(base); }, 120000);

describe("FCC reactor-regenerator dynamics", () => {
  it("is calibrated to reproduce the steady-state FCC exactly and stays there", () => {
    const m = new FccDynamic(cal.fcc);
    expect(m.out.ROT).toBeCloseTo(cal.fcc.ROT, 6);
    expect(m.out.Ck).toBeCloseTo(m.out.Rb, 9);
    const u = { F: cal.fcc.F, Tfeed: cal.fcc.Tfeed, G: cal.fcc.G, air: cal.fcc.air, activity: 1, ccrFactor: 1, Tair: cal.fcc.Tair };
    for (let k = 0; k < 600; k++) m.step(u, 1);
    expect(Math.abs(m.Treg - cal.fcc.Treg)).toBeLessThan(1e-6);
  });
  it("more catalyst circulation raises ROT (heat carrier) at once", () => {
    const m = new FccDynamic(cal.fcc);
    const o = m.step({ F: cal.fcc.F, Tfeed: cal.fcc.Tfeed, G: cal.fcc.G * 1.05, air: cal.fcc.air, activity: 1, ccrFactor: 1, Tair: cal.fcc.Tair }, 1);
    expect(o.ROT).toBeGreaterThan(cal.fcc.ROT + 2);
  });
});

describe("dynamic training plant", () => {
  it("holds its steady state for one hour without disturbances", () => {
    const p = new DynamicPlant(cal); const v0 = { ...p.values };
    p.step(3600);
    for (const k of ["TI-101", "TI-201", "TI-204", "PI-701", "PI-901", "XI-334", "XI-108"]) expect(Math.abs(p.values[k] - v0[k]) / (p.meta[k].hi - p.meta[k].lo), k).toBeLessThan(0.01);
    expect(p.alarms.summary().length).toBe(0);
  });
  it("hydrogen constraint propagates: header pressure falls, diesel sulphur rises, alarms raised", () => {
    const p = new DynamicPlant(cal); p.step(300); const s0 = p.values["XI-334"];
    p.setFault("h2Constraint", 1); p.step(3 * 3600);
    expect(p.values["PI-701"]).toBeLessThan(19);
    expect(p.values["XI-334"]).toBeGreaterThan(s0);
    expect(p.alarms.summary().some((a) => a.tag === "PI-701")).toBe(true);
  });
  it("2oo3 voting: one failed-high transmitter does not trip, two do", () => {
    const p = new DynamicPlant(cal); p.step(10);
    p.setSensorFault("LT-951A", "failHigh"); p.step(30);
    expect(p.trips["I-951"]).toBe(false);
    p.setSensorFault("LT-951B", "failHigh"); p.step(30);
    expect(p.trips["I-951"]).toBe(true);
  });
  it("a biased reactor thermocouple hides a real temperature drop from the panel", () => {
    const p = new DynamicPlant(cal); p.step(300);
    p.setFault("reactorTdev", 1); p.step(7200);
    expect(Math.abs(p.values["TI-331"] - p.pids["TIC-331"].sp)).toBeLessThan(0.5);
    expect(p.values["XI-338"]).toBeLessThan(p.pids["TIC-331"].sp - 8);
  });
});

describe("scenario steady-state impact", () => {
  it("column flooding costs throughput and margin", () => {
    const im = steadyImpact(base, SCENARIOS.find((s) => s.id === "flooding")!)!;
    const row = (k: string) => im.table.find((r) => r.key === k)!;
    expect(row("crude").delta).toBeLessThan(0);
    expect(row("margin").delta).toBeLessThan(0);
  }, 60000);
  it("hydrogen constraint is reported as a shortfall with an economic penalty", () => {
    const im = steadyImpact(base, SCENARIOS.find((s) => s.id === "h2Constraint")!)!;
    expect(im.result.h2.shortfall).toBeGreaterThan(0);
    expect(im.result.economics.h2ShortfallPenalty).toBeGreaterThan(0);
  }, 60000);
});
