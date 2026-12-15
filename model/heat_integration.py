"""Heat-cascade (problem-table) analysis with a utility that can only supply heat up to a limited temperature.

Method: Linnhoff problem-table algorithm (Linnhoff and Hindmarsh, Chem. Eng. Sci. 38 (1983) 745;
Kemp, Pinch Analysis and Process Integration, 2nd ed., 2007) on a fine temperature grid.

Temperature scale: the "shifted" scale is the HOT-side scale. A cold stream at actual temperature T sits
at T + dT_min on that scale, so heat can only pass from a hot stream to a cold stream if the hot temperature
is at least dT_min above the cold one. In each interval  net = Q_hot_released - Q_cold_absorbed; cascading
from the top, R_k = R_(k-1) + net_k.  A negative R means heat must be injected above that level.

Two heating utilities are modelled:
  * HIGH-TEMPERATURE utility (electric heater, any temperature)  -> injected at the top of the cascade
  * LIMITED utility (condensing HP steam at T_sat)               -> can only be injected at or below T_sat
    on the hot-side scale, i.e. it can heat a cold stream only up to T_sat - dT_min.
Heat required above that level must be recovered from hot streams or supplied electrically.
This is a CONCEPTUAL screening; exchanger-by-exchanger feasibility is detailed-engineering work.
"""
from dataclasses import dataclass
from typing import Callable
import numpy as np


@dataclass
class Stream:
    """A process stream. h(T) is the absolute enthalpy FLOW [W] at temperature T [K] (monotonic in T)."""
    name: str
    t_supply: float          # K
    t_target: float          # K
    h: Callable[[float], float]
    kind: str                # "hot" (cooled) or "cold" (heated)

    def duty(self):
        return abs(self.h(self.t_target) - self.h(self.t_supply))


def _released(stream, t_hi, t_lo):
    """Heat released/absorbed by a stream between ACTUAL temperatures t_hi > t_lo, clipped to its range."""
    lo_s, hi_s = sorted((stream.t_supply, stream.t_target))
    a, b = min(t_hi, hi_s), max(t_lo, lo_s)
    if a <= b:
        return 0.0
    return stream.h(a) - stream.h(b)


def cascade(streams, dt_min, t_limited_k=None, q0_w=0.0, step_k=1.0):
    """Run the problem table.

    streams: list of Stream. dt_min [K]. t_limited_k: saturation temperature of the limited heating utility [K]
    (None = no limited utility). q0_w: heat entering the top of the cascade [W] (e.g. stack exotherm minus losses).

    Returns dict:
      e_all_w      minimum heating if ONE utility at the top supplies everything (electric boiler/heater case)
      e_high_w     heat that must come from the high-temperature (electric) utility when the limited utility exists
      q_limited_w  heat taken from the limited utility (HP steam)
      q_cold_w     heat rejected to cooling water at the bottom
      pinch_k      actual (hot-side) pinch temperature of the all-electric case
      ts, r        shifted temperatures and cascade for plotting
    """
    hot = [s for s in streams if s.kind == "hot"]
    cold = [s for s in streams if s.kind == "cold"]
    if not hot and not cold:
        raise ValueError("no streams")
    # grid on the hot-side scale: cold streams sit dt_min higher, so extend the range to include them
    shift = {"hot": 0.0, "cold": dt_min}
    t_top = max(max(s.t_supply, s.t_target) + shift[s.kind] for s in streams)
    t_bot = min(min(s.t_supply, s.t_target) + shift[s.kind] for s in streams)
    n = int(np.ceil((t_top - t_bot) / step_k)) + 1
    ts_edges = t_top - step_k * np.arange(n + 1)        # shifted temps (hot-side scale), descending
    net = np.zeros(n)
    for k in range(n):
        hi, lo = ts_edges[k], ts_edges[k + 1]
        q_h = sum(_released(s, hi, lo) for s in hot)
        # cold streams: actual temperature = shifted - dt_min (hot-side scale), i.e. they sit dt_min lower
        q_c = sum(_released(s, hi - dt_min, lo - dt_min) for s in cold)
        net[k] = q_h - q_c
    r = q0_w + np.concatenate(([0.0], np.cumsum(net)))   # r[k] is the heat flow at the TOP edge of interval k
    e_all = max(0.0, -r.min())
    out = {"e_all_w": e_all, "ts": ts_edges, "r": r, "dt_min": dt_min}
    # pinch of the all-electric case = temperature where (r + e_all) = 0 (lowest such edge nearest the top)
    r_all = r + e_all
    idx = int(np.argmin(r_all))
    out["pinch_k"] = float(ts_edges[idx]) if idx < len(ts_edges) else float("nan")
    out["q_cold_all_w"] = float(r_all[-1])
    if t_limited_k is None:
        out.update(e_high_w=e_all, q_limited_w=0.0, q_cold_w=float(r_all[-1]))
        return out
    # limited utility: condensing steam at t_limited_k can heat cold streams up to t_limited_k - dt_min (actual cold T)
    # shifted (hot-side) temperature of that injection level:
    ts_u = t_limited_k
    above = ts_edges >= ts_u
    e_high = max(0.0, -r[above].min()) if above.any() else 0.0
    r_e = r + e_high
    below = ~above
    q_lim = max(0.0, -r_e[below].min()) if below.any() else 0.0
    out.update(e_high_w=float(e_high), q_limited_w=float(q_lim),
               q_cold_w=float(r_e[-1] + q_lim), t_limited_shifted_k=float(ts_u))
    return out
