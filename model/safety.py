"""Module 7b - Preliminary, parametric safety calculations for the hydrogen plant (conceptual, NOT a consequence or SIL study).

What is calculated (all inputs from config/plant.yaml `safety`, tags L/A/O):
  1. Release rate of H2 through a hole (choked flow) and the dilution air needed to keep the cloud below a fraction of the LFL.
  2. Relief area for the blocked-outlet case of the storage vessel (gas, critical flow).
  3. PEM H2-in-O2 level against electrolyser load (why turn-down is limited), compared with LFL fractions.
  4. H2 inventory of the storage vessel, compared with the Seveso III qualifying quantity.
  5. The preliminary HAZOP table (config/hazop.yaml) with its risk ranking.

Choked mass flow through an orifice of area A at upstream absolute pressure P (isentropic nozzle, ideal gas with compressibility Z):
    W = Cd A P sqrt( gamma M / (Z R T) x (2/(gamma+1))^((gamma+1)/(gamma-1)) )          [kg/s]
The same expression solved for A gives the relief area (API 520 / ISO 4126-1 critical-flow form, with Kd in place of Cd).
Not calculated (OPEN, see docs/module7_notes.md): fire-case relief, separation distances, jet/explosion consequence, SIL targets.
"""
import logging
import math
from pathlib import Path

import pandas as pd
import yaml

from .config import val
from . import sizing as sz

log = logging.getLogger(__name__)
R = 8.314462618          # J/(mol K)
P_ATM = 101325.0         # Pa
M_H2 = sz.M_H2           # kg/mol


def z_abel_noble(p_pa, t_k, b):
    """Compressibility of H2, Z = 1 + b P/(R T) (Abel-Noble, covolume b from config sizing.storage.abel_noble_b_m3_mol; S17)."""
    return 1.0 + b * p_pa / (R * t_k)


def critical_pressure_ratio(gamma):
    """Downstream/upstream absolute pressure ratio below which the flow is choked."""
    return (2.0 / (gamma + 1.0)) ** (gamma / (gamma - 1.0))


def choked_flux_per_pa(gamma, z, t_k, molar_mass=M_H2):
    """Mass flux per unit upstream pressure at choked conditions [kg/(s m2 Pa)]."""
    return math.sqrt(gamma * molar_mass / (z * R * t_k) * (2.0 / (gamma + 1.0)) ** ((gamma + 1.0) / (gamma - 1.0)))


def _check_choked(p_pa, p_back_pa, gamma):
    if p_pa <= 0 or p_back_pa <= 0:
        raise ValueError("pressures must be positive (absolute)")
    if p_back_pa / p_pa >= critical_pressure_ratio(gamma):
        raise ValueError("flow is not choked at this pressure ratio; the choked formula does not apply")


def leak_mass_flow(p_pa, t_k, d_m, cd, gamma, b, p_back_pa=P_ATM):
    """Choked H2 release rate through a hole of diameter d_m [kg/s]. W = Cd A P sqrt(...)  (see module docstring)."""
    if d_m <= 0 or not 0.0 < cd <= 1.0:
        raise ValueError("hole diameter must be > 0 and Cd in (0, 1]")
    _check_choked(p_pa, p_back_pa, gamma)
    z = z_abel_noble(p_pa, t_k, b)
    return cd * math.pi * d_m ** 2 / 4.0 * p_pa * choked_flux_per_pa(gamma, z, t_k)


def dilution_air_m3_s(w_kg_s, t_k, target_vol_fraction, p_amb_pa=P_ATM):
    """Air flow that dilutes a steady H2 release to `target_vol_fraction` (volume of H2 per volume of mixture).
    q_air = q_H2 (1/x - 1), q_H2 = W / rho_H2 at ambient conditions."""
    if not 0.0 < target_vol_fraction < 1.0:
        raise ValueError("target fraction must be in (0, 1)")
    q_h2 = w_kg_s * R * t_k / (p_amb_pa * M_H2)
    return q_h2 * (1.0 / target_vol_fraction - 1.0)


def relief_area_m2(w_kg_s, p_relieving_pa, t_k, kd, gamma, b, p_back_pa=P_ATM):
    """Required relief orifice area for a gas at critical flow, A = W / (Kd P1 sqrt(...)). Blocked-outlet case only."""
    if w_kg_s <= 0 or not 0.0 < kd <= 1.0:
        raise ValueError("relief load must be > 0 and Kd in (0, 1]")
    _check_choked(p_relieving_pa, p_back_pa, gamma)
    z = z_abel_noble(p_relieving_pa, t_k, b)
    return w_kg_s / (kd * p_relieving_pa * choked_flux_per_pa(gamma, z, t_k))


def pem_h2_in_o2(load, n_o2_full, n_cross):
    """H2 mole fraction in the O2 product at a load fraction, with the crossover flux held constant (set by pressure, not current):
    y = n_cross / (load x n_o2_full + n_cross)."""
    if not 0.0 < load <= 1.0:
        raise ValueError("load must be in (0, 1]")
    return n_cross / (load * n_o2_full + n_cross)


def pem_min_load(y_limit, n_o2_full, n_cross):
    """Lowest load fraction at which H2-in-O2 stays at or below y_limit (inverse of pem_h2_in_o2)."""
    if not 0.0 < y_limit < 1.0:
        raise ValueError("y_limit must be in (0, 1)")
    return (n_cross / y_limit - n_cross) / n_o2_full


def leak_table(r4, cfg):
    """Release rate and dilution air for each representative hole size at the storage pressure."""
    gamma = val(cfg, "sizing.compressor.gamma_h2")
    b = val(cfg, "sizing.storage.abel_noble_b_m3_mol")
    p = r4["p_store"]
    t = val(cfg, "safety.leak.ambient_temp_c") + 273.15
    cd = val(cfg, "safety.leak.discharge_coefficient")
    t_iso = val(cfg, "safety.leak.isolation_time_s")
    x = val(cfg, "safety.h2.lfl_vol_pct") / 100.0 * val(cfg, "safety.leak.dilution_target_fraction_of_lfl")
    prod_kg_h = r4["net_kg_s"] * 3600.0
    rows = []
    for d_mm in val(cfg, "safety.leak.hole_diameters_mm"):
        w = leak_mass_flow(p, t, d_mm / 1e3, cd, gamma, b)
        rows.append({"hole_mm": d_mm, "release_kg_s": w, "release_kg_h": w * 3600.0,
                     "release_as_fraction_of_module_output": w * 3600.0 / prod_kg_h,
                     "dilution_air_m3_h": dilution_air_m3_s(w, t, x) * 3600.0,
                     "h2_released_before_isolation_kg": w * t_iso})
    return pd.DataFrame(rows)


def relief_case(r4, cfg):
    """Blocked-outlet relief of the storage vessel: compressor keeps running into a closed inlet. Fire case is OPEN."""
    gamma = val(cfg, "sizing.compressor.gamma_h2")
    b = val(cfg, "sizing.storage.abel_noble_b_m3_mol")
    t = val(cfg, "sizing.storage.temperature_c") + 273.15
    margin = val(cfg, "safety.relief.load_margin")
    w = r4["n_prod"] * M_H2 * (1.0 + margin)
    p_set = r4["tank"]["design_pressure_bar"] * 1e5
    p_rel = p_set * (1.0 + val(cfg, "safety.relief.overpressure_fraction"))
    a = relief_area_m2(w, p_rel, t, val(cfg, "safety.relief.kd"), gamma, b)
    smallest = val(cfg, "safety.relief.smallest_standard_orifice_mm2")
    return {"relief_load_kg_s": w, "set_pressure_bar": p_set / 1e5, "relieving_pressure_bar": p_rel / 1e5,
            "required_area_mm2": a * 1e6, "smallest_standard_orifice_mm2": smallest,
            "governed_by_smallest_orifice": a * 1e6 < smallest}


def pem_crossover_table(r4, cfg):
    """PEM H2-in-O2 against load, from the Module 3 crossover flux (an [A] value, see Module 3), with alarm and trip levels as fractions of the LFL."""
    pem = r4["liquids"]["PEM"][0]
    n_o2, n_x = pem["n_o2_mol_s"], pem["n_h2_crossover_mol_s"]
    lfl = val(cfg, "safety.h2.lfl_vol_pct") / 100.0
    alarm = val(cfg, "safety.crossover.pem_alarm_fraction_of_lfl")
    trip = val(cfg, "safety.crossover.pem_trip_fraction_of_lfl")
    rows = []
    for load in val(cfg, "safety.crossover.load_points"):
        y = pem_h2_in_o2(load, n_o2, n_x)
        rows.append({"load": load, "h2_in_o2_vol_pct": y * 100.0, "fraction_of_lfl": y / lfl,
                     "above_alarm": y / lfl > alarm, "above_trip": y / lfl > trip})
    summary = {"min_load_for_alarm_level": pem_min_load(alarm * lfl, n_o2, n_x),
               "min_load_for_trip_level": pem_min_load(trip * lfl, n_o2, n_x)}
    return pd.DataFrame(rows), summary


def inventory(r4, cfg):
    """H2 held in the full storage vessel (Abel-Noble density at storage pressure) and the scale-up total against Seveso III."""
    tk = r4["tank"]
    t = val(cfg, "sizing.storage.temperature_c") + 273.15
    rho = sz.h2_density(r4["p_store"], t, cfg)
    full = tk["volume_m3"] * rho
    lhv = val(cfg, "constants.lhv_h2")
    from . import carbon
    n = carbon.annual_totals(r4, cfg)["modules_for_target"]
    lower = val(cfg, "safety.inventory.seveso_lower_tier_t")
    upper = val(cfg, "safety.inventory.seveso_upper_tier_t")
    return {"full_inventory_kg": full, "usable_inventory_kg": tk["inventory_kg"], "energy_gj_lhv": full * lhv / 1000.0,
            "modules_at_scale": n, "scale_total_t": full * n / 1000.0, "seveso_lower_tier_t": lower, "seveso_upper_tier_t": upper,
            "single_module_fraction_of_lower_tier": full / 1000.0 / lower,
            "scale_total_fraction_of_lower_tier": full * n / 1000.0 / lower}


REQUIRED_HAZOP_FIELDS = ("id", "node", "guideword", "deviation", "causes", "consequences", "safeguards", "actions", "severity", "likelihood")


def load_hazop(cfg=None, path=None):
    """Read and validate the preliminary HAZOP (config/hazop.yaml); return a DataFrame with risk = severity x likelihood and a band."""
    path = Path(path) if path else Path(__file__).resolve().parent.parent / "config" / "hazop.yaml"
    with open(path) as fh:
        doc = yaml.safe_load(fh)
    nodes = {n["id"]: n["name"] for n in doc["nodes"]}
    rows = doc["rows"]
    ids = [r["id"] for r in rows]
    if len(ids) != len(set(ids)):
        raise ValueError("duplicate HAZOP row ids")
    for r in rows:
        missing = [f for f in REQUIRED_HAZOP_FIELDS if f not in r or r[f] in (None, "")]
        if missing:
            raise ValueError(f"HAZOP row {r.get('id')} missing {missing}")
        if r["node"] not in nodes:
            raise ValueError(f"HAZOP row {r['id']} refers to unknown node {r['node']}")
        for k in ("severity", "likelihood"):
            if not isinstance(r[k], int) or not 1 <= r[k] <= 5:
                raise ValueError(f"HAZOP row {r['id']}: {k} must be an integer 1-5")
    hi = val(cfg, "safety.hazop.risk_high_from") if cfg else 15
    med = val(cfg, "safety.hazop.risk_medium_from") if cfg else 8
    df = pd.DataFrame(rows)
    df.insert(2, "node_name", df["node"].map(nodes))
    df["risk"] = df["severity"] * df["likelihood"]
    df["band"] = df["risk"].apply(lambda x: "high" if x >= hi else ("medium" if x >= med else "low"))
    return df
