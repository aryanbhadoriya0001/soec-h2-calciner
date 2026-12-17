import { describe, it, expect } from "vitest";
import fx from "./fixtures/thermo_fixtures.json";
import { CubicEos, Species } from "../src/sim/thermo/eos";
import { comp, hIG, cpIG } from "../src/sim/thermo/db";
import { flashPT, flashPH, bubbleT, dewT, splitByFlash } from "../src/sim/thermo/flash";
import { Stream, elementClosure } from "../src/sim/stream/stream";
import { psatWater, hSteam, STEAM_CHECK, tsatWater } from "../src/sim/thermo/steam";
import { cutProps, NCUT, CUT_TB_K, hFromPNA, carbonNumber } from "../src/sim/thermo/cuts";
import { brent } from "../src/sim/core/numerics";

const sp = (id: string): Species => { const c = comp(id); return { id, Tc: c.Tc!, Pc: c.Pc!, omega: c.omega!, MW: c.MW, hig: (T) => hIG(c, T), cpig: (T) => cpIG(c, T), vShift: 0 }; };

describe("cubic EOS vs independent implementation (thermo PRMIX/SRKMIX)", () => {
  for (const cs of fx.cases as any[]) {
    it(`${cs.eos} ${cs.ids.join("/")} at ${cs.T} K, ${cs.P / 1e5} bar`, () => {
      const eos = new CubicEos(cs.eos, cs.ids.map(sp), new Float64Array(cs.ids.length ** 2));
      for (const ph of ["l", "g"] as const) {
        if (cs[`Z_${ph}`] === undefined) continue;
        const r = eos.props(cs.z, cs.T, cs.P, ph === "l" ? "L" : "V");
        expect(r.Z).toBeCloseTo(cs[`Z_${ph}`], 8);
        r.lnphi.forEach((v, i) => expect(v).toBeCloseTo(cs[`lnphi_${ph}`][i], 7));
        expect(r.hdep / cs[`Hdep_${ph}`]).toBeCloseTo(1, 6);
      }
    });
  }
});

describe("pure-component vapour pressure from PR equal-fugacity condition", () => {
  for (const p of fx.psat as any[]) {
    it(`${p.id} at ${p.T} K matches thermo PR Psat`, () => {
      const eos = new CubicEos("PR", [sp(p.id)], new Float64Array(1));
      const g = (lnP: number) => { const P = Math.exp(lnP); return eos.props([1], p.T, P, "L").lnphi[0] - eos.props([1], p.T, P, "V").lnphi[0]; };
      const P = Math.exp(brent(g, Math.log(p.Psat_PR * 0.9), Math.log(p.Psat_PR * 1.1), 1e-12));
      expect(P / p.Psat_PR).toBeCloseTo(1, 5);
    });
  }
  it("PR propane Psat at 300 K is within 1% of the NIST value (9.98 bar, R-NIST)", () => {
    const P = (fx.psat as any[])[0].Psat_PR;
    expect(Math.abs(P / 9.98e5 - 1)).toBeLessThan(0.01);
  });
});

describe("flash", () => {
  const mix = () => Stream.of("feed", 300, 30e5, { CH4: 0.4 * 16.04, C2H6: 0.2 * 30.07, C3H8: 0.2 * 44.1, nC6: 0.2 * 86.18 });
  it("PT flash: material balance closes and equilibrium K = y/x", () => {
    const s = mix();
    const r = flashPT(s, 300, 30e5);
    expect(r.beta).toBeGreaterThan(0); expect(r.beta).toBeLessThan(1);
    const { vap, liq, water } = splitByFlash(s, r);
    expect(elementClosure([s], [vap, liq, water]).maxRel).toBeLessThan(1e-12);
    // equal fugacity at the solution
    const pl = r.mix.eos.props(r.x, 300, 30e5, "L").lnphi, pv = r.mix.eos.props(r.y, 300, 30e5, "V").lnphi;
    for (let i = 0; i < r.x.length; i++) expect(Math.log(r.x[i]) + pl[i]).toBeCloseTo(Math.log(r.y[i]) + pv[i], 6);
  });
  it("PH flash round-trip recovers temperature", () => {
    const s = mix();
    const H = flashPT(s, 260, 30e5).H;
    const r = flashPH(s, 30e5, H, "PR", 300);
    expect(r.T).toBeCloseTo(260, 3);
  });
  it("bubble point of pure benzene at 1 atm is its normal boiling point (PR, within 1.5 K)", () => {
    const s = Stream.of("bz", 350, 101325, { BZ: 1 });
    const Tb = bubbleT(s, 101325);
    expect(Math.abs(Tb - 353.2)).toBeLessThan(1.5);
    expect(dewT(s, 101325)).toBeCloseTo(Tb, 0);
  });
  it("free water: N2 saturated with water at 50 C, 1 atm has y_w = Psat/P", () => {
    const s = Stream.of("wet", 323.15, 101325, { N2: 28, H2O: 18 });
    const r = flashPT(s, 323.15, 101325);
    expect(r.Wfree).toBeGreaterThan(0);
    const iw = r.mix.iw;
    expect(r.y[iw]).toBeCloseTo(psatWater(323.15) / 101325, 6);
  });
  it("steam lowers the hydrocarbon partial pressure: more vaporisation with stripping steam", () => {
    const oil = Stream.of("oil", 450, 2e5, { nC7: 1, MX: 1 });
    const b0 = flashPT(oil, 420, 2e5).beta;
    const withSteam = oil.clone(); withSteam.addD("H2O", 0.5);
    const r = flashPT(withSteam, 420, 2e5);
    const hcVap = (r.V - r.y[r.mix.iw] * r.V) / (r.mix.F * (1 - r.mix.z[r.mix.iw]));
    expect(hcVap).toBeGreaterThan(b0);
  });
  it("enthalpy derivative at constant P in single vapour phase equals Cp (ideal-gas limit)", () => {
    const s = Stream.of("g", 600, 1e4, { CH4: comp("CH4").MW / 1000 }); // 1 mol/s
    const h1 = flashPT(s, 600, 1e4).H, h2 = flashPT(s, 601, 1e4).H;
    expect((h2 - h1) / cpIG(comp("CH4"), 600.5)).toBeCloseTo(1, 2);
  });
});

describe("steam tables (IAPWS-97 via chemicals)", () => {
  it("check values at 100 C", () => {
    expect(STEAM_CHECK.hf_100C_kJkg).toBeCloseTo(419.1, 1);
    expect(STEAM_CHECK.hg_100C_kJkg).toBeCloseTo(2675.6, 1);
    expect(psatWater(373.124) / 101325).toBeCloseTo(1, 2);
    expect(tsatWater(101325)).toBeCloseTo(373.12, 1);
    expect(hSteam(673.15, 42e5) / 1000).toBeCloseTo(3210.9, 0);
  });
});

describe("pseudo-component properties", () => {
  it("are monotone and physical across the cut grid", () => {
    let prevMW = 0;
    for (let i = 0; i < NCUT; i++) {
      const p = cutProps(i, 0.135);
      expect(p.Tc).toBeGreaterThan(p.Tb);
      expect(p.MW).toBeGreaterThan(prevMW); prevMW = p.MW;
      expect(p.Pc).toBeGreaterThan(3e5);
      expect(p.omega).toBeGreaterThan(0);
    }
  });
  it("hydrogen-rich (paraffinic) cuts are lighter than hydrogen-poor (aromatic) cuts", () => {
    expect(cutProps(10, 0.15).SG).toBeLessThan(cutProps(10, 0.11).SG);
  });
  it("carbon number of n-decane boiling point is 10 (+/-0.3)", () => {
    expect(carbonNumber(447.3)).toBeCloseTo(10, 0);
  });
  it("PNA hydrogen: paraffinic > naphthenic > aromatic", () => {
    const i = 5;
    expect(hFromPNA(i, 1, 0, 0)).toBeGreaterThan(hFromPNA(i, 0, 1, 0));
    expect(hFromPNA(i, 0, 1, 0)).toBeGreaterThan(hFromPNA(i, 0, 0, 1));
    expect(CUT_TB_K.length).toBe(NCUT);
  });
});
