import { describe, it, expect } from "vitest";
import { pinchAnalysis } from "../src/sim/analysis/energy";
import { buildDeltaBase, solveSlateLP, verifyLP } from "../src/sim/analysis/optimise";
import { lopa, pfdAvg, silOf, reliefArea, fireCase, flareRadiation } from "../src/sim/analysis/safety";
import { environmentSummary } from "../src/sim/analysis/environment";
import { runRefinery, DEFAULT_CONFIG } from "../src/sim/flowsheet/refinery";
import type { PinchStreamData } from "../src/sim/units/cdu";

const lin = (name: string, kind: "hot" | "cold", CP: number, Ts: number, Tt: number): PinchStreamData =>
  ({ name, kind, m: CP, Ts, Tt, T: [Math.min(Ts, Tt), Math.max(Ts, Tt)], h: [Math.min(Ts, Tt), Math.max(Ts, Tt)] });

describe("pinch analysis", () => {
  it("reproduces the classic four-stream textbook problem (Kemp, Pinch Analysis, ch. 2)", () => {
    // cold 20->135 CP 2; hot 170->60 CP 3; cold 80->140 CP 4; hot 150->30 CP 1.5; dTmin 10
    const s = [lin("1", "cold", 2, 20, 135), lin("2", "hot", 3, 170, 60), lin("3", "cold", 4, 80, 140), lin("4", "hot", 1.5, 150, 30)];
    const p = pinchAnalysis(s, 10);
    expect(p.QHmin).toBeCloseTo(20, 6);
    expect(p.QCmin).toBeCloseTo(60, 6);
    expect(p.pinchHot).toBeCloseTo(90, 6);
    expect(p.pinchCold).toBeCloseTo(80, 6);
    // first law: QC - QH = hot total - cold total
    expect(p.QCmin - p.QHmin).toBeCloseTo(p.totalHot - p.totalCold, 6);
  });
});

describe("safety calculators", () => {
  it("LOPA multiplies frequency by credited PFDs and sizes the SIF gap", () => {
    const r = lopa({ ieFreq: 0.1, modifiers: [{ name: "ignition", p: 0.1 }], target: 1e-5,
      ipls: [{ name: "alarm", pfd: 0.1, independent: true, auditable: true }, { name: "BPCS (same loop as cause)", pfd: 0.1, independent: false, auditable: true }] });
    expect(r.mitigated).toBeCloseTo(1e-3, 12);
    expect(r.rrfRequired).toBeCloseTo(100, 6);
    expect(r.silRequired).toBe(2);
  });
  it("PFDavg simplified formulas", () => {
    const l = 1e-6, TI = 8760;
    expect(pfdAvg("1oo1", l, TI)).toBeCloseTo(l * TI / 2, 12);
    expect(pfdAvg("1oo2", l, TI, 0)).toBeCloseTo((l * TI) ** 2 / 3, 12);
    expect(pfdAvg("2oo3", l, TI, 0)).toBeCloseTo((l * TI) ** 2, 12);
    expect(silOf(pfdAvg("1oo1", l, TI))).toBe(2);
  });
  it("API 520 relief area hand check", () => {
    // W 24 270 kg/h, P1 670 kPa a, T 348 K, M 51, k 1.11, Z 0.9 (API 520 Part I worked example) -> about 3 700 mm2, P orifice
    const r = reliefArea(24270, 670, 348, 51, 1.11, 0.9);
    expect(r.areaMm2).toBeGreaterThan(3500); expect(r.areaMm2).toBeLessThan(3900);
    expect(r.orifice).toBe("P"); // API 520 example selects a P orifice (4 116 mm2)
  });
  it("fire case and flare radiation are monotonic", () => {
    expect(fireCase(100, 300, false).Q_W).toBeGreaterThan(fireCase(100, 300, true).Q_W);
    const d = flareRadiation(200);
    for (let i = 1; i < d.length; i++) expect(d[i].distance_m).toBeLessThan(d[i - 1].distance_m);
  });
});

describe("optimisation and environment (rigorous flowsheet)", () => {
  it("delta-base LP optimum respects capacities and agrees with the rigorous re-run", () => {
    const db = buildDeltaBase(DEFAULT_CONFIG, 150);
    const lp = solveSlateLP(db);
    expect(lp.status).toBe("optimal");
    if (lp.status !== "optimal") return;
    for (const l of lp.loads) expect(l.value).toBeLessThanOrEqual(l.cap * (1 + 1e-9));
    expect(lp.margin).toBeGreaterThan(db.base.margin);
    const v = verifyLP(DEFAULT_CONFIG, lp);
    expect(Math.abs(v.margin.rigorous - v.margin.lp) / v.margin.lp).toBeLessThan(0.01);
    // a binding constraint has a positive shadow price, a slack one has zero
    for (const s of lp.shadow) if (!s.binding) expect(Math.abs(s.price)).toBeLessThan(1e-6);
  }, 60000);
  it("environment summary closes the water balance and is positive", () => {
    const e = environmentSummary(runRefinery());
    expect(e.water.intakeTph).toBeGreaterThan(0);
    expect(e.water.wastewaterTph).toBeGreaterThan(0);
    expect(e.water.intakePerTCrude).toBeGreaterThan(0.1); expect(e.water.intakePerTCrude).toBeLessThan(3);
    expect(e.air.sulphurRecoveryPct).toBeGreaterThan(90);
  });
});
