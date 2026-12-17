/**
 * Energy analysis.
 *
 * 1. Pinch analysis by the Problem Table Algorithm (Linnhoff & Flower 1978, R-LINNHOFF-1982) on the CDU
 *    preheat system, using the rigorous enthalpy tables of each stream (non-constant Cp and latent heat are
 *    honoured: interval heat loads are exact enthalpy differences). Shifted temperatures T* = T -/+ dTmin/2.
 *    Outputs: minimum hot/cold utility, pinch temperature, composite and grand composite curves, and the
 *    gap between the model's actual furnace/cooler duties and the targets.
 * 2. Fouling economics: per-exchanger sensitivity of furnace fuel to fouling resistance (finite differences of
 *    the preheat-network model) and an Ebert-Panchal threshold fouling rate (R-EBERT-1995) at each exchanger's
 *    film temperature. With Rf growing linearly, the extra fuel cost rate is a t, so the average cost per unit
 *    time over a cleaning cycle tau is a tau/2 + C_clean/tau, minimised at tau* = sqrt(2 C_clean / a).
 * Fouling-rate constants and cleaning cost are illustrative [A]/[O].
 */
import type { PinchStreamData } from "../units/cdu";
import { runCduVdu, RF_DESIGN, PREHEAT } from "../units/cdu";
import { foulingRate } from "../unitops/hx";
import { interp1 } from "../core/numerics";
import type { RefineryResult } from "../flowsheet/refinery";
import { P, ParamSet, reader, Overrides } from "../config/param";

const hOf = (s: PinchStreamData, T: number) => interp1(s.T, s.h, Math.min(Math.max(T, s.T[0]), s.T[s.T.length - 1]));

export function pinchAnalysis(streams: PinchStreamData[], dTmin = 20) {
  const half = dTmin / 2;
  const shift = (s: PinchStreamData, T: number) => (s.kind === "hot" ? T - half : T + half);
  const unshift = (s: PinchStreamData, Ts: number) => (s.kind === "hot" ? Ts + half : Ts - half);
  // interval boundaries: stream end points plus a 5 K grid (enthalpy curves are not linear)
  const bset = new Set<number>();
  for (const s of streams) { bset.add(shift(s, s.Ts)); bset.add(shift(s, s.Tt)); }
  const lo = Math.min(...bset), hi = Math.max(...bset);
  for (let t = Math.ceil(lo / 5) * 5; t < hi; t += 5) bset.add(t);
  const B = [...bset].sort((a, b) => b - a);
  const intervals: { Thi: number; Tlo: number; dH: number }[] = [];
  for (let i = 0; i < B.length - 1; i++) {
    const Thi = B[i], Tlo = B[i + 1];
    let dH = 0;
    for (const s of streams) {
      const a = Math.min(shift(s, s.Ts), shift(s, s.Tt)), b = Math.max(shift(s, s.Ts), shift(s, s.Tt));
      const top = Math.min(b, Thi), bot = Math.max(a, Tlo);
      if (top <= bot) continue;
      const q = s.m * (hOf(s, unshift(s, top)) - hOf(s, unshift(s, bot)));
      dH += s.kind === "hot" ? q : -q;
    }
    intervals.push({ Thi, Tlo, dH });
  }
  // heat cascade from the top
  const R: number[] = [0];
  for (const iv of intervals) R.push(R[R.length - 1] + iv.dH);
  const minR = Math.min(...R);
  const QHmin = Math.max(0, -minR);
  const cascade = R.map((r) => r + QHmin);
  const QCmin = cascade[cascade.length - 1];
  const ip = cascade.indexOf(Math.min(...cascade));
  const pinchShifted = B[ip];
  // composite curves (actual temperatures), cold composite shifted right by QCmin
  const comp = (kind: "hot" | "cold") => {
    const ss = streams.filter((s) => s.kind === kind);
    if (!ss.length) return { T: [] as number[], H: [] as number[] };
    const tmin = Math.min(...ss.map((s) => Math.min(s.Ts, s.Tt))), tmax = Math.max(...ss.map((s) => Math.max(s.Ts, s.Tt)));
    const T: number[] = [], H: number[] = [];
    for (let t = tmin; t <= tmax + 1e-9; t += Math.max(1, (tmax - tmin) / 120)) {
      T.push(t);
      H.push(ss.reduce((a, s) => { const l = Math.min(s.Ts, s.Tt), u = Math.max(s.Ts, s.Tt); return a + s.m * (hOf(s, Math.min(Math.max(t, l), u)) - hOf(s, l)); }, 0));
    }
    return { T, H };
  };
  const hot = comp("hot"), coldRaw = comp("cold");
  const cold = { T: coldRaw.T, H: coldRaw.H.map((h) => h + QCmin) };
  const gcc = { T: B, H: cascade };
  const totalHot = streams.filter((s) => s.kind === "hot").reduce((a, s) => a + s.m * Math.abs(hOf(s, s.Ts) - hOf(s, s.Tt)), 0);
  const totalCold = streams.filter((s) => s.kind === "cold").reduce((a, s) => a + s.m * Math.abs(hOf(s, s.Tt) - hOf(s, s.Ts)), 0);
  return { dTmin, QHmin, QCmin, pinchShifted, pinchHot: pinchShifted + half, pinchCold: pinchShifted - half, maxRecovery: totalCold - QHmin, totalHot, totalCold, composite: { hot, cold }, gcc, intervals };
}

/** Pinch targets vs the model's actual CDU energy use, and the target as a function of dTmin. */
export function cduEnergyTargets(r: RefineryResult, dTmin = 20) {
  const streams = r.details.cdu.pinch;
  const p = pinchAnalysis(streams, dTmin);
  const k = (label: string) => Object.values(r.details.cdu.cdu.kpis).find((x) => x.label === label)?.value ?? NaN;
  const furnace = k("CDU furnace absorbed duty") * 1e6;
  const recovered = (Object.values(r.details.cdu.preheat.kpis).find((x) => x.label === "Heat recovered by crude")?.value ?? NaN) * 1e6;
  const sweep = [5, 10, 15, 20, 25, 30, 40, 50].map((d) => { const q = pinchAnalysis(streams, d); return { dTmin: d, QHmin: q.QHmin, QCmin: q.QCmin }; });
  return { pinch: p, actual: { furnace, recovered, coolers: p.totalHot - recovered }, savingPotential: furnace - p.QHmin, sweep, streams: streams.map((s) => ({ name: s.name, kind: s.kind, m: s.m, Ts: s.Ts, Tt: s.Tt, duty: s.m * Math.abs(hOf(s, s.Ts) - hOf(s, s.Tt)) })) };
}

export const FOULING_PARAMS: ParamSet = {
  alpha: P(7.6e-7, "m2K/J", "A", "Ebert-Panchal deposition constant (set so that Rf grows ~1e-3 m2K/W per year at a 300 C film)"),
  E: P(48, "kJ/mol", "L", "Fouling activation energy for crude oil (order of published values)", 20, 100, "R-EBERT-1995"),
  gamma: P(2.04e-12, "m2K/J", "A", "Suppression (removal) constant: threshold film temperature ~ 180 C at design velocity"),
  cleanCost: P(60000, "USD", "O", "Cost of cleaning one exchanger (placeholder, not a quotation)"),
  fuelPrice: P(9, "USD/GJ", "O", "Fuel price (placeholder)"),
  co2Price: P(0, "USD/t", "O", "CO2 price (placeholder)"),
  furnaceEff: P(88, "%", "A", "Furnace efficiency used to convert absorbed to fired duty", 60, 95),
};

/** Per-exchanger fouling rate, fuel sensitivity and optimal cleaning interval. Runs the CDU/VDU model 9 times. */
export function foulingEconomics(r: RefineryResult, ov?: Overrides) {
  const p = reader(FOULING_PARAMS, ov);
  const crude = r.streams.crude, cfg = r.config;
  const baseRf = Object.fromEntries(PREHEAT.map((h) => [h.id, RF_DESIGN[h.id] ?? 0]));
  const fur = (res: ReturnType<typeof runCduVdu>) => (Object.values(res.cdu.kpis).find((x) => x.label === "CDU furnace absorbed duty")?.value ?? 0) * 1e6;
  const base = runCduVdu(crude, cfg.ov.CDU, cfg.ov.VDU, { Rf: baseRf });
  const Q0 = fur(base);
  const dRf = 5e-4;
  const fp = { alpha: p.raw("alpha"), E: p.raw("E") * 1000, gamma: p.raw("gamma"), vRef: 1 };
  const firedPerAbs = 1 / p.si("furnaceEff");
  const rows = PREHEAT.map((hx) => {
    const res = runCduVdu(crude, cfg.ov.CDU, cfg.ov.VDU, { Rf: { ...baseRf, [hx.id]: baseRf[hx.id] + dRf } });
    const dQdRf = (fur(res) - Q0) / dRf; // W per (m2K/W) of absorbed duty
    const duty = base.hx.find((d) => d.id === hx.id);
    const Tfilm = duty?.Tfilm ?? 450;
    const rate = Math.max(0, foulingRate(Tfilm, 1, fp)); // m2K/W per s
    const costPerJ = (p.raw("fuelPrice") / 1e9) + (p.raw("co2Price") * 0.056) / 1e9; // ~56 kg CO2/GJ fuel gas [A]
    const a = dQdRf * firedPerAbs * rate * costPerJ; // USD/s^2: extra cost rate grows as a t
    const tauStar = a > 0 ? Math.sqrt((2 * p.raw("cleanCost")) / a) : Infinity; // s
    const annualAtTau = a > 0 ? (a * tauStar / 2 + p.raw("cleanCost") / tauStar) * 3.156e7 : 0;
    return { id: hx.id, name: hx.name, Q: duty?.Q ?? 0, Tfilm, rateYr: rate * 3.156e7, dQdRf, tauDays: tauStar / 86400, annualCost: annualAtTau, extraFiredMWperYr: (dQdRf * firedPerAbs * rate * 3.156e7) / 1e6 };
  });
  return { rows: rows.sort((x, y) => y.annualCost - x.annualCost), params: { cleanCost: p.raw("cleanCost"), fuelPrice: p.raw("fuelPrice") } };
}

/** Refinery-wide energy summary from the steady-state result (fired duty by unit, steam, power, cooling, intensity). */
export function energySummary(r: RefineryResult) {
  const byUnit = Object.values(r.units).map((u) => ({ id: u.id, name: u.name, firedMW: u.utilities.firedDuty / 1e6, steamHP: u.utilities.steamHP * 3.6, steamMP: u.utilities.steamMP * 3.6, steamLP: u.utilities.steamLP * 3.6, powerMW: u.utilities.power / 1e6, coolingMW: u.utilities.coolingDuty / 1e6 }))
    .filter((x) => Math.abs(x.firedMW) + Math.abs(x.steamHP) + Math.abs(x.steamMP) + Math.abs(x.steamLP) + Math.abs(x.powerMW) + Math.abs(x.coolingMW) > 1e-6);
  const fuelGJperH = (r.fuel.demandMW + r.fuel.chpFuelMW + r.fuel.boilerMW) * 3.6;
  const smrFuel = r.details.smr ? (Object.values(r.details.smr.unit.kpis).find((k) => /natural gas/i.test(k.label))?.value ?? 0) : 0;
  return {
    byUnit, fuel: r.fuel, utilities: r.utilities,
    intensity: { GJperTonne: fuelGJperH / r.config.crudeRate, smrNGtph: smrFuel },
  };
}
