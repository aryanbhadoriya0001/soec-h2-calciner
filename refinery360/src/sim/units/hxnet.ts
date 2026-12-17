/**
 * Fast heat-exchanger-network solver for preheat trains and dynamic fouling studies.
 *
 * Each stream gets an enthalpy table h(T) (J/kg) built from rigorous PT flashes at its pressure on a 10 K grid;
 * exchangers are rated by the 1-2 shell epsilon-NTU relation with the effective heat-capacity flow taken from
 * the table over the predicted temperature range (iterated), so latent heat and real Cp are honoured without
 * repeated flashes. Exchanger duty is optionally capped (pumparounds cannot be cooled below their return
 * temperature: the remainder goes to the trim cooler).
 *
 *   1/U = 1/U_clean + Rf ;  NTU = UA/C_min ;  eps = eps_12(NTU, Cr) ;  Q = min(eps C_min (Th,in - Tc,in), Q_cap)
 */
import { Stream } from "../stream/stream";
import { flashPT } from "../thermo/flash";
import { eps12, lmtdCounter, fFactor12 } from "../unitops/hx";
import { SimError } from "../core/errors";

export class HTable {
  readonly T: number[] = [];
  readonly h: number[] = [];
  constructor(s: Stream, readonly P: number, Tlo: number, Thi: number, dT = 10) {
    if (s.mass <= 0) throw new SimError("HTable", `empty stream ${s.name}`);
    const m = s.mass;
    for (let T = Tlo; T <= Thi + 1e-9; T += dT) { this.T.push(T); this.h.push(flashPT(s, T, P).H / m); }
    for (let i = 1; i < this.h.length; i++) if (this.h[i] <= this.h[i - 1]) this.h[i] = this.h[i - 1] + 1e-3; // enforce monotone
  }
  hAt(T: number): number {
    const t = this.T, h = this.h, n = t.length;
    if (T <= t[0]) return h[0] + ((h[1] - h[0]) / (t[1] - t[0])) * (T - t[0]);
    if (T >= t[n - 1]) return h[n - 1] + ((h[n - 1] - h[n - 2]) / (t[n - 1] - t[n - 2])) * (T - t[n - 1]);
    const i = Math.min(n - 2, Math.floor((T - t[0]) / (t[1] - t[0])));
    return h[i] + ((h[i + 1] - h[i]) * (T - t[i])) / (t[i + 1] - t[i]);
  }
  TAt(hv: number): number {
    const t = this.T, h = this.h, n = t.length;
    if (hv <= h[0]) return t[0] + ((t[1] - t[0]) / (h[1] - h[0])) * (hv - h[0]);
    if (hv >= h[n - 1]) return t[n - 1] + ((t[n - 1] - t[n - 2]) / (h[n - 1] - h[n - 2])) * (hv - h[n - 1]);
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (h[mid] <= hv) lo = mid; else hi = mid; }
    return t[lo] + ((t[hi] - t[lo]) * (hv - h[lo])) / (h[hi] - h[lo]);
  }
}

export interface NetStream { id: string; name: string; m: number; Tin: number; table: HTable; Tmin?: number }
export interface NetHx { id: string; name: string; hot: string; area: number; Uclean: number; Rf: number; dPdesign?: number }
export interface HxDuty {
  id: string; name: string; hot: string; Q: number; U: number; UA: number; NTU: number; eps: number;
  ThIn: number; ThOut: number; TcIn: number; TcOut: number; lmtd: number; F: number; capped: boolean; Tfilm: number;
}

/** Rate one exchanger between hot stream state (Th, m, table) and cold (Tc, m, table). */
export function rateTable(hx: NetHx, hot: { m: number; T: number; tab: HTable; Tmin?: number }, cold: { m: number; T: number; tab: HTable }): HxDuty {
  const U = 1 / (1 / hx.Uclean + hx.Rf);
  const UA = U * hx.area;
  const dT = hot.T - cold.T;
  const base: HxDuty = { id: hx.id, name: hx.name, hot: hx.hot, Q: 0, U, UA, NTU: 0, eps: 0, ThIn: hot.T, ThOut: hot.T, TcIn: cold.T, TcOut: cold.T, lmtd: NaN, F: NaN, capped: false, Tfilm: cold.T };
  if (dT <= 0.05 || hot.m <= 0 || cold.m <= 0) return base;
  let ThOut = hot.T - 0.5 * dT, TcOut = cold.T + 0.5 * dT, Q = 0, eps = 0, NTU = 0;
  for (let k = 0; k < 6; k++) {
    const Ch = (hot.m * (hot.tab.hAt(hot.T) - hot.tab.hAt(ThOut))) / Math.max(0.01, hot.T - ThOut);
    const Cc = (cold.m * (cold.tab.hAt(TcOut) - cold.tab.hAt(cold.T))) / Math.max(0.01, TcOut - cold.T);
    const Cmin = Math.min(Ch, Cc), Cmax = Math.max(Ch, Cc);
    NTU = UA / Cmin; eps = eps12(NTU, Cmin / Cmax);
    Q = eps * Cmin * dT;
    ThOut = hot.tab.TAt(hot.tab.hAt(hot.T) - Q / hot.m);
    TcOut = cold.tab.TAt(cold.tab.hAt(cold.T) + Q / cold.m);
  }
  let capped = false;
  if (hot.Tmin !== undefined && ThOut < hot.Tmin) {
    capped = true;
    Q = hot.m * (hot.tab.hAt(hot.T) - hot.tab.hAt(hot.Tmin));
    ThOut = hot.Tmin; TcOut = cold.tab.TAt(cold.tab.hAt(cold.T) + Q / cold.m);
  }
  const lm = lmtdCounter(hot.T, ThOut, cold.T, TcOut);
  return { ...base, Q, NTU, eps, ThOut, TcOut, lmtd: lm, F: fFactor12(hot.T, ThOut, cold.T, TcOut), capped, Tfilm: 0.5 * (cold.T + TcOut) + 0.3 * (0.5 * (hot.T + ThOut) - 0.5 * (cold.T + TcOut)) };
}
