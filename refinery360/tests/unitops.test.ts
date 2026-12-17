import { describe, it, expect } from "vitest";
import { CRUDES, buildCrude, blendCrudes } from "../src/sim/feed/crudes";
import { Stream, elementClosure } from "../src/sim/stream/stream";
import { NCUT } from "../src/sim/thermo/cuts";
import { solveColumn, fug } from "../src/sim/unitops/column";
import { fFactor12, eps12, lmtdCounter, rateHx } from "../src/sim/unitops/hx";
import { pumpOperatingPoint, pumpHead, polytropic, multiStage } from "../src/sim/unitops/rotating";
import { mixer, heater, valve, flashDrum } from "../src/sim/unitops/basic";
import { streamEnthalpy, flashStream } from "../src/sim/thermo/flash";

describe("crude assays", () => {
  for (const a of CRUDES) {
    it(`${a.id}: computed API and sulphur match the assay; mass is conserved`, () => {
      const r = buildCrude(a, 100);
      expect(Math.abs(r.apiComputed - a.apiTarget)).toBeLessThan(0.02);
      expect(Math.abs(r.stream.sulphurWt - a.sulphurWt)).toBeLessThan(1e-6 + a.sulphurWt * 1e-6 + 0.01);
      const water = r.stream.dk("H2O");
      expect(Math.abs(r.stream.mass - r.stream.salt - water - 100)).toBeLessThan(1e-9);
      // hydrogen fractions physically bounded for every cut (CH4 = 25 %, graphite = 0)
      for (let i = 0; i < NCUT; i++) if (r.stream.m[i] > 0) { const h = r.stream.hFrac(i); expect(h).toBeGreaterThan(0.08); expect(h).toBeLessThan(0.17); }
    });
  }
  it("heavier crude has more residue, more sulphur, lower H/C", () => {
    const l = buildCrude(CRUDES[0], 100).stream, h = buildCrude(CRUDES[2], 100).stream;
    const hc = (s: Stream) => s.elements().H / s.elements().C;
    expect(hc(l)).toBeGreaterThan(hc(h));
    expect(h.tbpAt(50)).toBeGreaterThan(l.tbpAt(50));
  });
  it("blend conserves every element", () => {
    const b = blendCrudes({ LSW: 0.3, MSO: 0.5, HSO: 0.2 }, 100);
    const parts = [buildCrude(CRUDES[0], 30).stream, buildCrude(CRUDES[1], 50).stream, buildCrude(CRUDES[2], 20).stream];
    expect(elementClosure(parts, [b]).maxRel).toBeLessThan(1e-12);
  });
});

describe("basic unit operations", () => {
  it("adiabatic mixer conserves enthalpy and mass", () => {
    const a = Stream.of("a", 300, 5e5, { nC6: 1 }), b = Stream.of("b", 400, 5e5, { nC6: 1 });
    const m = mixer("m", [a, b]);
    expect(Math.abs(streamEnthalpy(m) - streamEnthalpy(a) - streamEnthalpy(b))).toBeLessThan(1e-3);
    expect(m.T).toBeGreaterThan(300); expect(m.T).toBeLessThan(400);
  });
  it("valve is isenthalpic and cools a flashing liquid", () => {
    const s = Stream.of("p", 300, 20e5, { C3H8: 1 });
    flashStream(s, 300, 20e5);
    const v = valve("v", s, 2e5);
    expect(Math.abs(streamEnthalpy(v) - streamEnthalpy(s))).toBeLessThan(1e-3 * Math.abs(streamEnthalpy(s)));
    expect(v.T).toBeLessThan(260);
  });
  it("flash drum products close the element balance", () => {
    const s = buildCrude(CRUDES[1], 10).stream;
    const { vap, liq, water } = flashDrum("d", s, 600, 2e5);
    expect(elementClosure([s], [vap, liq, water]).maxRel).toBeLessThan(1e-12);
    expect(vap.mass).toBeGreaterThan(0); expect(liq.mass).toBeGreaterThan(0);
  });
  it("heater duty equals enthalpy rise", () => {
    const s = Stream.of("w", 300, 10e5, { H2O: 1 });
    const { out, Q } = heater("h", s, 350);
    expect(Math.abs(Q - (streamEnthalpy(out) - streamEnthalpy(s)))).toBeLessThan(1e-6);
    expect(Q / 50).toBeGreaterThan(4100); expect(Q / 50).toBeLessThan(4250); // cp water ~ 4.18 kJ/kg/K
  });
});

describe("rigorous column (Wang-Henke) and FUG", () => {
  const feed = Stream.of("BT", 365, 101325, { BZ: 0.5 * 78.11e-3 * 100, TOL: 0.5 * 92.14e-3 * 100 });
  const r = solveColumn({ name: "BT", nStages: 20, feeds: [{ stream: feed, stage: 10 }], Ptop: 101325, dPstage: 0, D: 50, R: 2, condenser: "total" });
  it("converges and closes the component balance", () => {
    expect(r.converged).toBe(true);
    expect(elementClosure([feed], [r.distillate, r.bottoms]).maxRel).toBeLessThan(1e-9);
  });
  it("makes a sharp benzene/toluene split with sensible temperatures", () => {
    expect(r.T[0] - 273.15).toBeGreaterThan(79); expect(r.T[0] - 273.15).toBeLessThan(82);
    expect(r.T[r.T.length - 1] - 273.15).toBeGreaterThan(105); expect(r.T[r.T.length - 1] - 273.15).toBeLessThan(111.5);
    const xD = r.distillate.dk("BZ") / 78.11 / (r.distillate.dk("BZ") / 78.11 + r.distillate.dk("TOL") / 92.14);
    expect(xD).toBeGreaterThan(0.97);
  });
  it("energy balance: Qr - Qc = H_out - H_in", () => {
    const dH = streamEnthalpy(r.distillate) + streamEnthalpy(r.bottoms) - streamEnthalpy(feed);
    expect(Math.abs(r.Qr - r.Qc - dH) / r.Qr).toBeLessThan(1e-9);
    expect(Math.abs(r.Qr - r.Qc) / r.Qr).toBeLessThan(0.1); // nearly saturated-liquid feed: Qr ~ Qc
  });
  it("FUG: Nmin from Fenske equals the hand calculation", () => {
    const f = fug([2.4, 1], [0.5, 0.5], 0, 1, 0.99, 0.99, 1, 1.3);
    expect(f.Nmin).toBeCloseTo(Math.log(99 * 99) / Math.log(2.4), 9);
    // Underwood for a binary with saturated liquid feed: Rmin = (1/(a-1)) (xD/z - a (1-xD)/(1-z))
    const xD = 0.99, a = 2.4;
    expect(f.Rmin).toBeCloseTo((1 / (a - 1)) * (xD / 0.5 - (a * (1 - xD)) / 0.5), 3);
    expect(f.N).toBeGreaterThan(f.Nmin);
  });
});

describe("heat exchanger", () => {
  it("1-2 effectiveness tends to the limits", () => {
    expect(eps12(1e-6, 0.5)).toBeLessThan(1e-5);
    expect(eps12(50, 0)).toBeCloseTo(1, 6);
    // Cr = 1, NTU large: eps -> 2/(2 + sqrt2) for the 1-2 exchanger
    expect(eps12(60, 1)).toBeCloseTo(2 / (2 + Math.SQRT2), 6);
  });
  it("F factor is 1 when one side is isothermal and below 1 otherwise", () => {
    expect(fFactor12(200, 200 - 1e-6, 100, 150)).toBeCloseTo(1, 3);
    const F = fFactor12(200, 150, 80, 120);
    expect(F).toBeGreaterThan(0.6); expect(F).toBeLessThan(1);
    expect(lmtdCounter(200, 150, 80, 120)).toBeCloseTo((80 - 70) / Math.log(80 / 70), 9);
  });
  it("rated exchanger obeys Q = UA F LMTD and fouling reduces duty", () => {
    const hot = Stream.of("h", 450, 10e5, { TOL: 5 }), cold = Stream.of("c", 300, 10e5, { nC7: 5 });
    const spec = { id: "E1", name: "E1", area: 60, Uclean: 400, RfHot: 0, RfCold: 0, dPdesignTube: 5e4, mDesignTube: 5 };
    const c = rateHx(spec, hot, cold), f = rateHx({ ...spec, RfHot: 1e-3, RfCold: 1e-3 }, hot, cold);
    expect(Math.abs(c.Q - c.UA * c.F * c.lmtd) / c.Q).toBeLessThan(0.05);
    expect(f.Q).toBeLessThan(c.Q);
    expect(Math.abs(streamEnthalpy(c.hotOut) + streamEnthalpy(c.coldOut) - streamEnthalpy(hot) - streamEnthalpy(cold)) / c.Q).toBeLessThan(1e-6);
  });
});

describe("rotating equipment", () => {
  const spec = { H0: 120, Qmax: 0.3, QBEP: 0.18, etaBEP: 0.78, npshrBEP: 4, etaCurvature: 0.8 };
  it("operating point lies on both pump and system curves", () => {
    const st = { speed: 1, wear: 1, etaWear: 1 };
    const op = pumpOperatingPoint(spec, st, 40, 800);
    expect(Math.abs(pumpHead(spec, st, op.Q) - op.H)).toBeLessThan(1e-9);
    // affinity: lower speed gives lower flow
    expect(pumpOperatingPoint(spec, { ...st, speed: 0.9 }, 40, 800).Q).toBeLessThan(op.Q);
  });
  it("polytropic compression with eta = 1 equals isentropic ideal gas", () => {
    const c = polytropic(1, 28.97, 1.4, 1, 300, 1e5, 4e5, 1, 1);
    expect(c.T2).toBeCloseTo(300 * 4 ** (0.4 / 1.4), 9);
    const cp = (1.4 / 0.4) * (8.314462618 / 0.02897);
    expect(c.head).toBeCloseTo(cp * (c.T2 - 300), 6);
  });
  it("intercooling reduces compression power", () => {
    const one = multiStage(1, 16, 1.3, 1, 310, 1e5, 30e5, 1, 0.78, 310);
    const three = multiStage(1, 16, 1.3, 1, 310, 1e5, 30e5, 3, 0.78, 310);
    expect(three.power).toBeLessThan(one.power);
  });
});
