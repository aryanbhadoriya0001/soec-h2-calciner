"""Module 7a - Carbon footprint of the hydrogen, checked against the Green Hydrogen Standard for India.

Boundary (S22, S23): well-to-gate = water treatment, electrolysis, gas purification, drying and compression of hydrogen.
Generation of the renewable electricity and capital goods are OUTSIDE the boundary. Imported heat counts only if extra fuel is
burned to replace it (draft methodology clause 11.9). Grid electricity is counted with the CEA average factor.

    E [kgCO2e/kg H2] = e_elec x EF_elec  +  q_heat x EF_heat  +  w x EF_water
    EF_elec = (1 - f_renewable) x EF_grid / (1 - T&D loss)               [kg/kWh]
    EF_heat = EF_fuel x 3.6e-3 / boiler_efficiency                       [kg per kWh_th]
    e_elec = system AC kWh/kg (auxiliaries included) + compression kWh/kg to storage, from Module 4

All factors come from config/plant.yaml (tags L/A/O). Results are CONCEPTUAL; every [A] and [O] input changes them.
"""
import logging
import math

from .config import val
from . import economics as ec

log = logging.getLogger(__name__)
GJ_PER_KWH = 3.6e-3


def _check_fraction(name, x):
    if not 0.0 <= x <= 1.0:
        raise ValueError(f"{name} must be between 0 and 1, got {x}")


def heat_source(cfg, name=None):
    """Return (name, fuel, efficiency) of a steam source from config carbon.heat_sources."""
    name = name or val(cfg, "carbon.heat_source_base")
    srcs = cfg["carbon"]["heat_sources"]
    if name not in srcs:
        raise KeyError(f"unknown heat source '{name}'; choose from {sorted(srcs)}")
    s = srcs[name]
    eta = s["boiler_efficiency"]
    if not 0.0 < eta <= 1.0:
        raise ValueError(f"boiler efficiency of '{name}' must be in (0, 1], got {eta}")
    return name, s["fuel"], eta


def heat_ef_kg_per_kwh_th(cfg, source=None):
    """kgCO2 per kWh of heat delivered by the replacement boiler. EF_heat = EF_fuel x 3.6e-3 / eta. Fuel factors: IPCC defaults (S25)."""
    _, fuel, eta = heat_source(cfg, source)
    if fuel == "none":
        return 0.0
    return val(cfg, f"emission_factors.{fuel}") * GJ_PER_KWH / eta


def electricity_ef(cfg, renewable_fraction=None):
    """kgCO2 per kWh inside the standard boundary. Dedicated renewable supply counts as zero (its generation is outside the boundary)."""
    f = val(cfg, "carbon.renewable_fraction") if renewable_fraction is None else renewable_fraction
    _check_fraction("renewable_fraction", f)
    td = val(cfg, "carbon.td_loss_fraction")
    _check_fraction("td_loss_fraction", td)
    if td >= 1.0:
        raise ValueError("td_loss_fraction must be below 1")
    return (1.0 - f) * val(cfg, "carbon.grid_ef_kgco2_per_kwh") / (1.0 - td)


def _water_m3_per_kg(case, r4):
    tech = ec.TECH_KEYS[case["technology"]]
    w = r4["s"]["water"] if tech == "soec" else r4["liquids"]["PEM" if tech == "pem" else "Alkaline"][0]["water"]
    return w["raw_kg_s"] / r4["net_kg_s"] / 1000.0


def emissions(case, r4, cfg, source=None, renewable_fraction=None, water_ef=None):
    """Well-to-gate emissions per kg net H2 for one Module 4 comparison case. Returns the components, the total and the compliance flag."""
    e_kwh = case["total_electric_kwh_kg"]
    q_kwh = case["heat_kwh_th_kg"]
    if e_kwh <= 0:
        raise ValueError("electricity per kg must be positive")
    f = val(cfg, "carbon.renewable_fraction") if renewable_fraction is None else renewable_fraction
    wef = val(cfg, "carbon.water_ef_kgco2e_per_m3") if water_ef is None else water_ef
    if wef < 0:
        raise ValueError("water emission factor must be >= 0")
    ef_e = electricity_ef(cfg, f)
    ef_h = heat_ef_kg_per_kwh_th(cfg, source)
    comp = {"electricity": e_kwh * ef_e, "heat": q_kwh * ef_h, "water": _water_m3_per_kg(case, r4) * wef}
    total = sum(comp.values())
    thr = val(cfg, "carbon.threshold_kgco2e_per_kg")
    grey = val(cfg, "emission_factors.grey_h2_smr")
    res = {"technology": case["technology"], "heat_source": heat_source(cfg, source)[0] if q_kwh > 0 else "none",
           "renewable_fraction": f, "electric_kwh_kg": e_kwh, "heat_kwh_th_kg": q_kwh,
           "components_kgco2e_per_kg": comp, "total_kgco2e_per_kg": total, "threshold": thr,
           "margin_to_threshold": thr - total, "compliant": total <= thr, "fraction_of_grey": total / grey}
    log.info("%s [%s, renewable %.2f]: %.3f kgCO2e/kg (limit %.1f)", case["technology"], res["heat_source"], f, total, thr)
    return res


def max_grid_share(case, r4, cfg, source=None):
    """Largest grid share (1 - renewable fraction) that still meets the threshold, other terms as configured. Negative means the heat alone breaks it."""
    base = emissions(case, r4, cfg, source, renewable_fraction=1.0)
    room = base["threshold"] - base["total_kgco2e_per_kg"]
    per_unit = case["total_electric_kwh_kg"] * electricity_ef(cfg, 0.0)
    return room / per_unit


def max_heat_ef_kg_per_gj_fuel(case, r4, cfg, renewable_fraction=None):
    """Largest EF of the replacement boiler (kgCO2 per GJ of boiler heat output) that still meets the threshold. SOEC with HP steam only."""
    if case["heat_kwh_th_kg"] <= 0:
        raise ValueError("case takes no steam")
    f = val(cfg, "carbon.renewable_fraction") if renewable_fraction is None else renewable_fraction
    res = emissions(case, r4, cfg, "waste_heat", renewable_fraction=f)
    room = res["threshold"] - res["total_kgco2e_per_kg"]
    return room / (case["heat_kwh_th_kg"] * GJ_PER_KWH)


def breakeven_grid_ef(case, cfg, target):
    """Grid factor (kg/kWh) at which an all-grid supply emits `target` kgCO2e/kg (electricity term only)."""
    return target / case["total_electric_kwh_kg"]


def displacement_kgco2_per_kg_h2(cfg, fuel):
    """Combustion CO2 avoided at the calciner per kg H2 when H2 replaces `fuel` on an energy basis (IPCC defaults, no upstream emissions).
    The H2 energy penalty of the end-use (config end_use.h2_penalty) means more H2 energy is needed per unit of heat."""
    pen = val(cfg, "end_use.h2_penalty")
    return val(cfg, "constants.lhv_h2") / 1000.0 / (1.0 + pen) * val(cfg, f"emission_factors.{fuel}")


def annual_totals(r4, cfg):
    """Annual H2 per module and the module count for the scale-up target (D-011)."""
    hours = val(cfg, "plant.full_load_hours")
    kg = r4["net_kg_s"] * 3600.0 * hours
    n = math.ceil(val(cfg, "carbon.scale_target_t_per_year") * 1000.0 / kg)
    return {"kg_per_module_year": kg, "modules_for_target": n}
