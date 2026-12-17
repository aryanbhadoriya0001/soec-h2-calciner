import { describe, it, expect } from "vitest";
import { brent, cubicRoots, dopri5, rk4Step, luSolve, thomas, simplexMax, wegstein, latinHypercube } from "../src/sim/core/numerics";

describe("numerics", () => {
  it("brent finds sqrt(2)", () => {
    expect(brent((x) => x * x - 2, 0, 2)).toBeCloseTo(Math.SQRT2, 10);
  });
  it("cubic roots of (z-1)(z-2)(z-3)", () => {
    const r = cubicRoots(-6, 11, -6);
    expect(r[0]).toBeCloseTo(1, 10); expect(r[1]).toBeCloseTo(2, 10); expect(r[2]).toBeCloseTo(3, 10);
  });
  it("dopri5 integrates dy/dt = -y to 5 decimals", () => {
    const r = dopri5((_t, y) => Float64Array.from([-y[0]]), 0, Float64Array.from([1]), 2, { rtol: 1e-9, atol: 1e-12 });
    expect(r.y[r.y.length - 1][0]).toBeCloseTo(Math.exp(-2), 8);
  });
  it("rk4 global error is fourth order (halving h cuts error ~16x)", () => {
    const f = (_t: number, y: Float64Array) => Float64Array.from([-y[0]]);
    const run = (h: number) => { let y: Float64Array = Float64Array.from([1]); for (let t = 0; t < 1 - 1e-12; t += h) y = rk4Step(f, t, y, h); return Math.abs(y[0] - Math.exp(-1)); };
    const ratio = run(0.1) / run(0.05);
    expect(ratio).toBeGreaterThan(14); expect(ratio).toBeLessThan(18);
  });
  it("LU solve", () => {
    const x = luSolve([[2, 1, -1], [-3, -1, 2], [-2, 1, 2]], [8, -11, -3]);
    expect(x[0]).toBeCloseTo(2, 10); expect(x[1]).toBeCloseTo(3, 10); expect(x[2]).toBeCloseTo(-1, 10);
  });
  it("thomas tridiagonal", () => {
    const x = thomas([0, -1, -1], [2, 2, 2], [-1, -1, 0], [1, 0, 1]);
    x.forEach((v) => expect(v).toBeCloseTo(1, 10));
  });
  it("simplex: classic product-mix LP (max 3x+5y; x<=4; 2y<=12; 3x+2y<=18) = 36 at (2,6)", () => {
    const r = simplexMax({ c: [3, 5], Aub: [[1, 0], [0, 2], [3, 2]], bub: [4, 12, 18] });
    expect(r.status).toBe("optimal");
    expect(r.objective).toBeCloseTo(36, 8);
    expect(r.x[0]).toBeCloseTo(2, 8); expect(r.x[1]).toBeCloseTo(6, 8);
    // shadow prices: 0, 1.5, 1 (textbook values)
    expect(r.duals![0]).toBeCloseTo(0, 8); expect(r.duals![1]).toBeCloseTo(1.5, 8); expect(r.duals![2]).toBeCloseTo(1, 8);
  });
  it("simplex handles equality, bounds and infeasibility", () => {
    const r = simplexMax({ c: [1, 1], Aeq: [[1, -1]], beq: [0], lo: [1, 0], hi: [3, 10] });
    expect(r.status).toBe("optimal"); expect(r.objective).toBeCloseTo(6, 8);
    const inf = simplexMax({ c: [1], Aub: [[1]], bub: [1], lo: [2] });
    expect(inf.status).toBe("infeasible");
  });
  it("wegstein converges a contraction faster than direct substitution", () => {
    const g = (x: number[]) => [Math.cos(x[0])];
    const r = wegstein(g, [0], { tol: 1e-12 });
    expect(r.converged).toBe(true);
    expect(r.x[0]).toBeCloseTo(0.7390851332, 9);
    expect(r.iterations).toBeLessThan(15);
  });
  it("latin hypercube covers each stratum once", () => {
    const pts = latinHypercube(10, 2, 7);
    for (let j = 0; j < 2; j++) {
      const bins = new Set(pts.map((p) => Math.floor(p[j] * 10)));
      expect(bins.size).toBe(10);
    }
  });
});
