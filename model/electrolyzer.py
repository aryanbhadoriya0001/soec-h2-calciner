"""Cell-level electrolyzer models: SOEC, PEM, alkaline. SI units internally.

V_cell = E_Nernst + eta_activation + eta_ohmic + eta_concentration
j in A/m2, ASR in ohm*m2, pressures in Pa, T in K.

PARAMETER PROVENANCE: model structures are from the literature; parameter VALUES are CALIBRATED
to stated operating points. They are NOT vendor data or fitted measurements.
"""
from dataclasses import dataclass, replace
import numpy as np
from scipy.optimize import brentq

from . import thermo as th
from .thermo import F, R

M_H2 = 2.016e-3
M_H2O = 18.015e-3
M_O2 = 31.998e-3
LHV_H2 = 120.0e6
HHV_H2 = 141.8e6
J_PER_KWH = 3.6e6


def butler_volmer_eta(j, j0, t, n=1):
    """Symmetric Butler-Volmer (alpha=0.5): eta = (2RT/nF) asinh(j / 2 j0)."""
    return 2.0 * R * t / (n * F) * np.arcsinh(j / (2.0 * j0))


@dataclass(frozen=True)
class SOECCell:
    """Steam-fed solid oxide cell: Nernst + Arrhenius ohmic ASR + Butler-Volmer (both electrodes)
    + fuel-electrode diffusion term. 0-D mean composition plus a 1-D along-channel option."""
    temperature: float = 1023.15
    pressure: float = 1.0e5
    y_steam_in: float = 0.90
    steam_utilisation: float = 0.75
    p_o2: float = 0.21e5
    asr_ohm_ref: float = 2.36e-5          # ohm*m2 at t_ref (calibrated)
    t_ref: float = 1023.15
    ea_ohm_ev: float = 0.85               # eV [A]
    j0_fuel: float = 1.0e4                # A/m2 [A]
    j0_air: float = 6.0e3                 # A/m2 [A]
    j_lim: float = 5.0e4                  # A/m2 [A]
    name: str = "SOEC"
    feed: str = "steam"

    def asr_ohm(self):
        return self.asr_ohm_ref * np.exp(self.ea_ohm_ev * F / R * (1.0 / self.temperature - 1.0 / self.t_ref))

    def _comp_mean(self):
        u, ys = self.steam_utilisation, self.y_steam_in
        return ys * (1 - u / 2.0), (1 - ys) + ys * u / 2.0

    def nernst(self, y_steam, y_h2):
        p = self.pressure
        return th.nernst_steam(self.temperature, y_h2 * p, y_steam * p, self.p_o2)

    def _eta_conc(self, j):
        x = 1.0 - j / self.j_lim
        if x <= 0:
            raise ValueError("current density at or above diffusion limit")
        return -R * self.temperature / (2 * F) * np.log(x)

    def losses(self, j, y_steam=None, y_h2=None):
        if y_steam is None:
            y_steam, y_h2 = self._comp_mean()
        e_n = self.nernst(y_steam, y_h2)
        ohm = j * self.asr_ohm()
        act = (butler_volmer_eta(j, self.j0_fuel, self.temperature)
               + butler_volmer_eta(j, self.j0_air, self.temperature))
        conc = self._eta_conc(j)
        return {"nernst": float(e_n), "ohmic": float(ohm), "activation": float(act),
                "concentration": float(conc), "voltage": float(e_n + ohm + act + conc)}

    def voltage(self, j):
        return self.losses(j)["voltage"]

    def faradaic_efficiency(self, j):
        return 1.0

    def v_thermoneutral(self):
        return th.e_tn_steam(self.temperature)

    def _j_local(self, v, y_s, y_h):
        e_n = self.nernst(y_s, y_h)
        if v <= e_n:
            return 0.0

        def f(j):
            return (e_n + j * self.asr_ohm()
                    + butler_volmer_eta(j, self.j0_fuel, self.temperature)
                    + butler_volmer_eta(j, self.j0_air, self.temperature)
                    + self._eta_conc(j)) - v
        return brentq(f, 0.0, 0.999 * self.j_lim)

    def march(self, v, j_avg, n_seg=100):
        """Co-flow march at fixed cell voltage; returns local j, steam fraction, Nernst voltage."""
        ys0, u = self.y_steam_in, self.steam_utilisation
        s = ys0
        js, ss, es = [], [], []
        for _ in range(n_seg):
            y_h = 1.0 - s
            j_i = self._j_local(v, max(s, 1e-6), max(y_h, 1e-6))
            js.append(j_i)
            ss.append(s)
            es.append(self.nernst(max(s, 1e-6), max(y_h, 1e-6)))
            s = s - (j_i / (n_seg * j_avg)) * u * ys0
        return np.array(js), np.array(ss), np.array(es)

    def voltage_1d(self, j_avg, n_seg=100):
        def g(v):
            js, _, _ = self.march(v, j_avg, n_seg)
            return js.mean() - j_avg
        return brentq(g, 0.9, 2.0, xtol=1e-6)


@dataclass(frozen=True)
class PEMCell:
    """PEM: Nernst (liquid water) + lumped anode Butler-Volmer + ohmic. Cathode kinetics and
    mass transport neglected (valid below ~2 A/cm2 at this fidelity)."""
    temperature: float = 343.15
    p_cathode: float = 30e5
    p_anode: float = 1e5
    r_ohm: float = 1.5e-5                 # ohm*m2 [A]
    j0: float = 3.5e0                     # A/m2 (calibrated)
    crossover_current: float = 50.0       # A/m2 equivalent [A]
    name: str = "PEM"
    feed: str = "liquid"

    def nernst(self):
        ps = th.water_vapour_pressure(self.temperature)
        return th.nernst_liquid(self.temperature, self.p_cathode - ps, self.p_anode - ps)

    def losses(self, j):
        e_n = self.nernst()
        ohm = j * self.r_ohm
        act = butler_volmer_eta(j, self.j0, self.temperature)
        return {"nernst": float(e_n), "ohmic": float(ohm), "activation": float(act),
                "concentration": 0.0, "voltage": float(e_n + ohm + act)}

    def voltage(self, j):
        return self.losses(j)["voltage"]

    def faradaic_efficiency(self, j):
        return max(0.0, 1.0 - self.crossover_current / j)

    def v_thermoneutral(self):
        return th.e_tn_liquid(self.temperature)


@dataclass(frozen=True)
class AlkalineCell:
    """Pressurized alkaline, Ulleberg-type form (Int. J. Hydrogen Energy 28 (2003) 21-33):
    V = E_N + r j + s log10(t j + 1);  eta_F = j_mA^2/(f1 + j_mA^2) * f2.
    Paper parameter values were not verifiable here, so r and t are CALIBRATED."""
    temperature: float = 353.15
    p_h2: float = 30e5
    p_o2: float = 30e5
    r1: float = 2.5e-5                    # ohm*m2 [A]
    s: float = 0.18                       # V [L]
    t1: float = 6.86e-2                   # m2/A (calibrated)
    f1: float = 250.0                     # mA2/cm4 [L]
    f2: float = 0.98                      # [L]
    name: str = "Alkaline"
    feed: str = "liquid"

    def nernst(self):
        ps = th.water_vapour_pressure(self.temperature)
        return th.nernst_liquid(self.temperature, self.p_h2 - ps, self.p_o2 - ps)

    def losses(self, j):
        e_n = self.nernst()
        ohm = j * self.r1
        act = self.s * np.log10(self.t1 * j + 1.0)
        return {"nernst": float(e_n), "ohmic": float(ohm), "activation": float(act),
                "concentration": 0.0, "voltage": float(e_n + ohm + act)}

    def voltage(self, j):
        return self.losses(j)["voltage"]

    def faradaic_efficiency(self, j):
        j_ma = j * 0.1
        return j_ma ** 2 / (self.f1 + j_ma ** 2) * self.f2

    def v_thermoneutral(self):
        return th.e_tn_liquid(self.temperature)


def calibrate_soec(cell, j_target, v_target):
    """Solve ohmic ASR (at t_ref) so the 0-D voltage at j_target equals v_target."""
    return replace(cell, asr_ohm_ref=brentq(
        lambda a: replace(cell, asr_ohm_ref=a).voltage(j_target) - v_target, 1e-6, 5e-4))


def calibrate_pem(cell, j_target, v_target):
    lj = brentq(lambda x: replace(cell, j0=10 ** x).voltage(j_target) - v_target, -12, 4)
    return replace(cell, j0=10 ** lj)


def calibrate_alkaline(cell, j_target, v_target):
    lt = brentq(lambda x: replace(cell, t1=10 ** x).voltage(j_target) - v_target, -6, 4)
    return replace(cell, t1=10 ** lt)


def evaluate(cell, j, h2_kg_per_day, v_scale=1.0):
    """Stack-level performance for a net H2 rate at mean current density j [A/m2].
    v_scale multiplies BOL voltage (degradation). Efficiencies are STACK-level (DC).
    q_gen = (V - V_tn) * I; negative means the stack needs heat input."""
    if j <= 0 or h2_kg_per_day <= 0:
        raise ValueError("j and h2_kg_per_day must be positive")
    v = cell.voltage(j) * v_scale
    eta_f = cell.faradaic_efficiency(j)
    n_h2 = h2_kg_per_day / 86400.0 / M_H2
    i_total = 2.0 * F * n_h2 / eta_f
    area = i_total / j
    p_dc = v * i_total
    m_h2 = n_h2 * M_H2
    return {
        "technology": cell.name, "j_A_m2": j, "v_cell": v, "faradaic_eff": eta_f,
        "i_total_cell_A": i_total, "area_m2": area, "p_dc_W": p_dc,
        "sec_stack_kWh_kg": p_dc / m_h2 / J_PER_KWH,
        "eff_stack_lhv": m_h2 * LHV_H2 / p_dc, "eff_stack_hhv": m_h2 * HHV_H2 / p_dc,
        "q_gen_W": (v - cell.v_thermoneutral()) * i_total,
        "v_tn": cell.v_thermoneutral(), "water_kg_s": n_h2 * M_H2O, "h2_mol_s": n_h2,
    }


def system_sec(sec_stack, rectifier_eff, aux_kwh_kg):
    """System AC specific energy [kWh/kg] = stack DC / rectifier efficiency + auxiliaries."""
    if not 0 < rectifier_eff <= 1:
        raise ValueError("rectifier efficiency must be in (0, 1]")
    return sec_stack / rectifier_eff + aux_kwh_kg


def eol_voltage_scale(rate_pct_per_kh, hours):
    return 1.0 + rate_pct_per_kh / 100.0 * hours / 1000.0


def life_hours(allowed_increase_pct, rate_pct_per_kh):
    return allowed_increase_pct / rate_pct_per_kh * 1000.0
