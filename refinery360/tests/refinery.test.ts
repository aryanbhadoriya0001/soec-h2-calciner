/**
 * Plant-wide regression: the integrated flowsheet must conserve carbon and sulphur from
 * crude + natural gas to products + stack, every unit must close its element balance,
 * and the default configuration must meet the [A] product specifications.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { runRefinery, RefineryResult } from "../src/sim/flowsheet/refinery";
import { elementClosure } from "../src/sim/stream/stream";

const check = (r: RefineryResult) => {
  expect(r.balances.carbon.rel, "plant carbon").toBeLessThan(1e-8);
  expect(r.balances.sulphur.rel, "plant sulphur").toBeLessThan(1e-8);
  for (const u of Object.values(r.units)) {
    const ec = elementClosure(Object.values(u.inlets), Object.values(u.outlets));
    for (const [el, v] of Object.entries(ec.byElement)) expect(v.rel, `${u.id} ${u.name} element ${el}`).toBeLessThan(1e-8);
  }
  for (const p of r.products) expect(p.tph, p.name).toBeGreaterThanOrEqual(0);
};

let base: RefineryResult;
beforeAll(() => { base = runRefinery(); }, 120000);

describe("integrated refinery, default case", () => {
  it("closes carbon, sulphur and every unit's element balance", () => check(base));
  it("meets every fuel specification in the default case", () => {
    for (const [k, pool] of Object.entries(base.pools)) for (const s of pool.specs) expect(s.ok, `${k}: ${s.name} = ${s.value}`).toBe(true);
  });
  it("hydrogen header balances (producers + SMR = consumers + fuel)", () => {
    const prod = base.h2.producers.reduce((a, p) => a + p.tph, 0);
    const cons = base.h2.consumers.reduce((a, p) => a + p.tph, 0);
    expect(prod).toBeGreaterThanOrEqual(cons - 1e-9);
  });
  it("sulphur fates add up to the crude sulphur", () => {
    const fates = base.balances.sulphur.fates.reduce((a, f) => a + f.tph, 0);
    expect(fates / base.balances.sulphur.inTph).toBeCloseTo(1, 8);
  });
  it("emits a plausible amount of CO2 for a complex site (0.1 - 0.5 t/t crude)", () => {
    expect(base.emissions.co2PerTonneCrude).toBeGreaterThan(0.1);
    expect(base.emissions.co2PerTonneCrude).toBeLessThan(0.5);
  });
});

describe("integrated refinery, other configurations still conserve mass", () => {
  it("light sweet slate, no coker routing", () => check(runRefinery({ slate: { LSW: 1 }, route: { vrToCoker: 0 } as any })), 120000);
  it("heavy sour slate at reduced rate", () => check(runRefinery({ crudeRate: 1100, slate: { MSO: 0.4, HSO: 0.6 } })), 120000);
  it("max hydrocracking, all light naphtha to gasoline", () => check(runRefinery({ route: { hvgoToHcu: 1, lnToCracker: 0 } as any })), 120000);
});
