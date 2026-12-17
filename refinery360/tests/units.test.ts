/**
 * Regression tests for the conversion units. They check what the engine guarantees
 * (exact element conservation, physical trend directions, equilibrium constants from the
 * component database). They do not prove the models are industrially accurate.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { blendCrudes } from "../src/sim/feed/crudes";
import { runCduVdu, CduVduResult } from "../src/sim/units/cdu";
import { runHdt } from "../src/sim/units/hdt";
import { runFcc } from "../src/sim/units/fcc";
import { runHcu } from "../src/sim/units/hcu";
import { runCcr } from "../src/sim/units/reformer";
import { runCoker } from "../src/sim/units/coker";
import { runSmr, smrEquilibrium } from "../src/sim/units/h2plant";
import { runSulphur } from "../src/sim/units/sulphur";
import { runCracker } from "../src/sim/units/cracker";
import { runAromatics, xyleneEquilibrium, pygasHT } from "../src/sim/units/aromatics";
import { runPolymers, peGrade, ppGrade } from "../src/sim/units/polymers";
import { isomerise, alkylate } from "../src/sim/units/light";
import { cetaneIndexD976 } from "../src/sim/units/pools";
import { Stream, elementClosure } from "../src/sim/stream/stream";
import { UnitResult } from "../src/sim/unitops/types";

const kv = (u: UnitResult, label: string) => {
  const k = Object.values(u.kpis).find((x) => x.label === label);
  if (!k) throw new Error(`KPI '${label}' not found in ${u.id}`);
  return k.value;
};
const closes = (u: UnitResult, tol = 1e-9) => {
  const ec = elementClosure(Object.values(u.inlets), Object.values(u.outlets));
  for (const [el, v] of Object.entries(ec.byElement)) expect(v.rel, `${u.id} element ${el}`).toBeLessThan(tol);
  expect(u.balance!.massRel, `${u.id} mass`).toBeLessThan(tol);
};

let cdu: CduVduResult;
beforeAll(() => { cdu = runCduVdu(blendCrudes({ LSW: 0.3, MSO: 0.5, HSO: 0.2 }, 416.67)); });

describe("FCC", () => {
  it("conserves every element and raises conversion with riser outlet temperature", () => {
    const feed = runHdt("VGOHT", "VGOHT", cdu.products.lvgo).product;
    const lo = runFcc(feed, { ROT: 515 }), hi = runFcc(feed, { ROT: 545 });
    closes(lo.unit); closes(hi.unit);
    expect(hi.conversion).toBeGreaterThan(lo.conversion);
    expect(hi.yields.dryGas ?? kv(hi.unit, "Dry gas (incl. H2S)")).toBeGreaterThan(lo.yields.dryGas ?? kv(lo.unit, "Dry gas (incl. H2S)"));
  });
});

describe("Hydrocracker", () => {
  it("closes elements through the Wegstein recycle loop and converts heavy oil", () => {
    const feed = cdu.products.hvgo.clone(); feed.scale(0.5);
    const r = runHcu(feed);
    closes(r.unit, 1e-8);
    expect(r.overallConversion).toBeGreaterThan(0.9);
    expect(r.h2Makeup).toBeGreaterThan(0);
  });
});

describe("CCR reformer", () => {
  const feed = () => runHdt("NHT", "NHT", cdu.products.hn).product;
  it("conserves elements; higher WAIT gives more octane and less liquid", () => {
    const f = feed();
    const a = runCcr(f, { WAIT: 500 }), b = runCcr(f, { WAIT: 530 });
    closes(a.unit); closes(b.unit);
    expect(b.RON).toBeGreaterThan(a.RON);
    expect(kv(b.unit, "C5+ reformate yield")).toBeLessThan(kv(a.unit, "C5+ reformate yield"));
    expect(b.h2Make).toBeGreaterThan(a.h2Make);
  });
  it("lower pressure favours dehydrogenation (more H2)", () => {
    const f = feed();
    expect(runCcr(f, { Preactor: 3 }).h2Make).toBeGreaterThan(runCcr(f, { Preactor: 8 }).h2Make);
  });
});

describe("Delayed coker", () => {
  it("conserves elements; coke yield rises with feed Conradson carbon", () => {
    const r = runCoker(cdu.products.vr);
    closes(r.unit);
    const lsw = runCduVdu(blendCrudes({ LSW: 1 }, 200)).products.vr;
    const r2 = runCoker(lsw);
    closes(r2.unit);
    expect(kv(r.unit, "Feed Conradson carbon")).toBeGreaterThan(kv(r2.unit, "Feed Conradson carbon"));
    expect(kv(r.unit, "Coke yield")).toBeGreaterThan(kv(r2.unit, "Coke yield"));
  });
});

describe("Steam methane reformer", () => {
  it("equilibrium satisfies the atom balance and higher T converts more methane", () => {
    const n0 = { CH4: 1, H2O: 3, CO: 0, CO2: 0, H2: 0.02, N2: 0.01 } as Record<string, number>;
    const a = smrEquilibrium(n0 as any, 1073.15, 25), b = smrEquilibrium(n0 as any, 1173.15, 25);
    const C = (g: any) => g.CH4 + g.CO + g.CO2, H = (g: any) => 4 * g.CH4 + 2 * g.H2O + 2 * g.H2, O = (g: any) => g.H2O + g.CO + 2 * g.CO2;
    for (const g of [a, b]) { expect(C(g)).toBeCloseTo(C(n0), 10); expect(H(g)).toBeCloseTo(H(n0), 10); expect(O(g)).toBeCloseTo(O(n0), 10); }
    expect((b as any).CH4).toBeLessThan((a as any).CH4);
  });
  it("whole plant conserves elements", () => { closes(runSmr(1).unit); });
});

describe("Sulphur recovery (Claus + TGU)", () => {
  const g = () => Stream.of("g", 313, 8e5, { H2: 1, CH4: 5, C2H6: 2, H2S: 3, CO2: 0.1 });
  const w = () => Stream.of("w", 313, 3e5, { H2O: 50, H2S: 0.3, NH3: 0.2 });
  it("conserves elements; recovery: thermal < 3 beds < with TGU", () => {
    const r = runSulphur([g()], [w()]);
    closes(r.unit);
    expect(r.stageConv[0].conv).toBeLessThan(r.clausRecovery);
    expect(r.recovery).toBeGreaterThan(r.clausRecovery);
    expect(r.recovery).toBeLessThan(1);
  });
  it("cooler last converter gives higher Claus recovery (exothermic equilibrium)", () => {
    const hot = runSulphur([g()], [w()], { Tc3: 240, tgu: 0 }), cold = runSulphur([g()], [w()], { Tc3: 205, tgu: 0 });
    expect(cold.clausRecovery).toBeGreaterThan(hot.clausRecovery);
  });
});

describe("Steam cracker", () => {
  it("conserves elements; ethane recycle converges; ethylene is the main product", () => {
    const ln = cdu.products.ln.clone(); ln.scale(0.7);
    const r = runCracker([ln]);
    closes(r.unit, 1e-8);
    expect(r.products.ethylene.mass).toBeGreaterThan(r.products.propylene.mass);
    expect(r.products.ethylene.dk("C2H4") / r.products.ethylene.mass).toBeGreaterThan(0.999);
  });
  it("higher severity raises ethylene and lowers P/E", () => {
    const ln = cdu.products.ln.clone(); ln.scale(0.7);
    const lo = runCracker([ln.clone()], { COT: 815 }), hi = runCracker([ln.clone()], { COT: 855 });
    expect(kv(hi.unit, "Propylene / ethylene ratio")).toBeLessThan(kv(lo.unit, "Propylene / ethylene ratio"));
    expect(hi.products.ethylene.mass).toBeGreaterThan(lo.products.ethylene.mass);
  });
});

describe("Aromatics complex", () => {
  it("xylene equilibrium from DB Gibbs energies sums to 1 and is MX-rich (~52 %)", () => {
    const x = xyleneEquilibrium(653.15);
    expect(x.PX + x.MX + x.OX).toBeCloseTo(1, 12);
    expect(x.MX).toBeGreaterThan(0.45); expect(x.MX).toBeLessThan(0.6);
    expect(x.PX).toBeGreaterThan(0.18); expect(x.PX).toBeLessThan(0.27);
  });
  it("conserves elements and makes high-purity PX", () => {
    const feed = Stream.of("ref", 313, 5e5, { BZ: 2, TOL: 8, EB: 2, PX: 2.5, MX: 5, OX: 2, nC6: 3, nC7: 3 });
    const r = runAromatics([feed]);
    closes(r.unit, 1e-8);
    expect(r.products.px.dk("PX") / r.products.px.mass).toBeGreaterThan(0.995);
  });
  it("pygas hydrotreater saturates styrene and conserves elements", () => {
    const raw = Stream.of("pg", 313, 5e5, { BZ: 3, TOL: 2, SM: 0.5, "1C6=": 0.4, nC6: 1 });
    const r = pygasHT(raw);
    closes(r.unit);
    expect(r.product.dk("SM")).toBeLessThan(1e-9);
    expect(r.h2).toBeGreaterThan(0);
  });
});

describe("Polymers", () => {
  it("conserve elements for PE, PP and SM/GPPS", () => {
    const r = runPolymers(Stream.of("e", 243, 19e5, { C2H4: 10, C2H6: 0.005 }), Stream.of("p", 313, 19e5, { C3H6: 5, C3H8: 0.03 }), Stream.of("b", 313, 3e5, { BZ: 3 }));
    for (const u of [r.pe.unit, r.pp.unit, r.sm!.unit]) closes(u);
  });
  it("more hydrogen (chain transfer) gives lower Mw and higher melt flow index", () => {
    const a = peGrade(0.1, 0.6, 85), b = peGrade(0.6, 0.6, 85);
    expect(b.Mw).toBeLessThan(a.Mw); expect(b.MFI).toBeGreaterThan(a.MFI);
    expect(ppGrade(0.03).MFI).toBeGreaterThan(ppGrade(0.004).MFI);
    // MFI ~ Mw^-3.4 power law (zero-shear viscosity scaling)
    expect(Math.log(b.MFI / a.MFI) / Math.log(b.Mw / a.Mw)).toBeCloseTo(-3.4, 6);
  });
});

describe("Light-ends upgrading", () => {
  it("isomerisation and alkylation conserve elements", () => {
    const ln = cdu.products.ln.clone(); ln.scale(0.3);
    const iso = isomerise(runHdt("NHT", "LNHT", ln).product);
    closes(iso.unit);
    expect(iso.ronBoost).toBeGreaterThan(0);
    const alky = alkylate(Stream.of("o", 313, 10e5, { C3H6: 0.2, "1C4=": 1, "iC4=": 0.5, nC4: 0.3 }), Stream.of("i", 313, 10e5, { iC4: 3 }));
    closes(alky.unit);
  });
});

describe("ASTM D976 cetane index", () => {
  it("matches a hand calculation", () => {
    // D = 0.85 g/mL, B = 270 C: 454.74 - 1641.416*0.85 + 774.74*0.7225 - 0.554*270 + 97.803*(log10 270)^2
    const hand = 454.74 - 1641.416 * 0.85 + 774.74 * 0.85 ** 2 - 0.554 * 270 + 97.803 * Math.log10(270) ** 2;
    expect(cetaneIndexD976(0.85, 270)).toBeCloseTo(hand, 12);
    expect(hand).toBeGreaterThan(40); expect(hand).toBeLessThan(60);
  });
});
