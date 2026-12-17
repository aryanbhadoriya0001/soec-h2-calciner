/**
 * Basic unit operations: adiabatic mixer, heater/cooler, valve, splitter, flash drum.
 * Energy balances use the formation-basis enthalpy of the thermo engine, so they close exactly.
 */
import { Stream } from "../stream/stream";
import { flashPT, flashPH, streamEnthalpy, splitByFlash, FlashResult } from "../thermo/flash";
import { SimError } from "../core/errors";

/** Adiabatic mixing at the lowest inlet pressure (or P). H_out = sum H_in.  */
export function mixer(name: string, inlets: Stream[], P?: number): Stream {
  const live = inlets.filter((s) => s.mass > 1e-12);
  const out = new Stream(name);
  if (live.length === 0) return out;
  let H = 0;
  for (const s of live) { out.addFlows(s); H += streamEnthalpy(s); }
  const Pout = P ?? Math.min(...live.map((s) => s.P));
  const Tguess = live.reduce((a, s) => a + s.T * s.mass, 0) / live.reduce((a, s) => a + s.mass, 0);
  out.T = Tguess;
  if (live.length === 1 && Math.abs(live[0].P - Pout) < 1) { out.T = live[0].T; out.P = Pout; out.vf = live[0].vf; out.phase = live[0].phase; return out; }
  flashPH(out, Pout, H, "PR", Tguess);
  return out;
}

/** Heat or cool to Tout at P (default inlet P). Returns outlet and duty Q (W, + = heat added). */
export function heater(name: string, inlet: Stream, Tout: number, P = inlet.P): { out: Stream; Q: number; flash: FlashResult } {
  const Hin = streamEnthalpy(inlet);
  const out = inlet.clone(name);
  const r = flashPT(out, Tout, P);
  out.T = Tout; out.P = P; out.vf = r.beta; out.phase = r.phase;
  return { out, Q: r.H - Hin, flash: r };
}

/** Heat with a given duty Q (W). */
export function heaterQ(name: string, inlet: Stream, Q: number, P = inlet.P): Stream {
  const out = inlet.clone(name);
  flashPH(out, P, streamEnthalpy(inlet) + Q, "PR", inlet.T + Q / Math.max(1, inlet.mass * 2500));
  return out;
}

/** Isenthalpic valve to Pout. */
export function valve(name: string, inlet: Stream, Pout: number): Stream {
  if (Pout > inlet.P + 1) throw new SimError(name, "valve outlet pressure above inlet pressure");
  const out = inlet.clone(name);
  flashPH(out, Pout, streamEnthalpy(inlet), "PR", inlet.T);
  return out;
}

/** Split a stream into fractions (must sum to 1). */
export function splitter(inlet: Stream, fractions: Record<string, number>): Record<string, Stream> {
  const tot = Object.values(fractions).reduce((a, b) => a + b, 0);
  if (Math.abs(tot - 1) > 1e-9) throw new SimError("splitter", `split fractions sum to ${tot}, not 1`);
  const out: Record<string, Stream> = {};
  for (const [k, f] of Object.entries(fractions)) out[k] = inlet.clone(k).scale(Math.max(0, f));
  return out;
}

/** Two-/three-phase flash drum at (T, P): returns vapour, hydrocarbon liquid and free water. */
export function flashDrum(name: string, inlet: Stream, T: number, P: number) {
  const r = flashPT(inlet, T, P);
  const { vap, liq, water } = splitByFlash(inlet, r);
  vap.name = `${name} vapour`; liq.name = `${name} liquid`; water.name = `${name} water`;
  return { vap, liq, water, flash: r };
}
