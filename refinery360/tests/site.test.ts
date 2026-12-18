import { describe, it, expect } from "vitest";
import { runRefinery, DEFAULT_CONFIG } from "../src/sim/flowsheet/refinery";
import { runSite, JAMNAGAR_CASE, SiteCase } from "../src/sim/flowsheet/site";
import { JAMNAGAR_FACTS } from "../src/sim/data/jamnagar";

describe("petcoke gasification hydrogen", () => {
  const smr = runRefinery(DEFAULT_CONFIG);
  const gas = runRefinery({ ...DEFAULT_CONFIG, h2Source: "gasification" });
  const u = gas.units["U-560"];
  it("gasifier closes mass and elements (incl. slag metals/salt)", () => {
    expect(u).toBeDefined();
    expect(u.balance!.massRel).toBeLessThan(1e-9);
    expect(u.balance!.elementRel).toBeLessThan(1e-9);
  });
  it("hydrogen yield per tonne coke is in a plausible band (illustrative, not validated)", () => {
    const y = u.kpis.spec.value; // kg H2 / t coke
    expect(y).toBeGreaterThan(80);
    expect(y).toBeLessThan(200);
  });
  it("flowsheet with gasification still closes carbon and sulphur", () => {
    expect(gas.balances.carbon.rel).toBeLessThan(1e-6);
    expect(gas.balances.sulphur.rel).toBeLessThan(1e-6);
  });
  it("gasifier displaces SMR hydrogen and reduces coke sales", () => {
    expect(gas.h2.gasifier).toBeGreaterThan(0);
    expect(gas.h2.smr).toBeLessThan(smr.h2.smr);
    const coke = (r: typeof gas) => r.products.find((p) => p.key === "coke")!.tph;
    expect(coke(gas)).toBeLessThan(coke(smr));
  });
});

describe("site model (equivalent trains)", () => {
  const base = runSite(JAMNAGAR_CASE);
  it("crude total equals the sum of public block capacities", () => {
    expect(base.totals.crudeKbpd).toBeCloseTo(1400, 6);
    for (const b of base.blocks) expect(b.k * b.trainKbpd).toBeCloseTo(b.capacityKbpd, 6);
  });
  it("modular scaling: doubling capacity doubles extensive results", () => {
    const c2: SiteCase = { ...JAMNAGAR_CASE, blocks: JAMNAGAR_CASE.blocks.map((b) => ({ ...b, capacityKbpd: 2 * b.capacityKbpd })) };
    const d = runSite(c2);
    for (const k of ["crudeTph", "co2Tph", "h2Tph", "marginUSDh"] as const) expect(d.totals[k] / base.totals[k]).toBeCloseTo(2, 9);
  });
  it("all products of both blocks meet their specifications", () => {
    for (const b of base.blocks) for (const p of Object.values(b.result.pools)) for (const s of p.specs) expect(s.ok, `${b.id} ${p.name} ${s.name}`).toBe(true);
  });
  it("every public fact carries an https source", () => {
    for (const f of JAMNAGAR_FACTS) expect(f.url).toMatch(/^https:\/\//);
  });
});
