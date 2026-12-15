"""Module 6 - Sensitivity analysis of the Module 5 LCOH.

Method: one-at-a-time (OAT) tornado. Each lever is moved to its low and high value (config `sensitivity`, tag [A]) with all
others at base; swing = |LCOH_high - LCOH_low| (INR/kg). Also: two-way map (SOEC CAPEX x electricity price), operating-hours sweep,
and a cumulative reduction path. Limits of OAT: ignores interactions (the two-way map and the reduction path show a few) and says
nothing about probability, because the ranges are judgement, not distributions.
Levers change a deep copy of the config or of the case; the base config is never mutated.
"""
import copy

import pandas as pd

from .config import val
from . import economics as ec

LEVERS = {
    "electricity_price_inr_per_kwh": "Electricity price",
    "sec_multiplier": "Specific energy (kWh/kg)",
    "electrolyser_capex_multiplier": "Electrolyser CAPEX",
    "stack_life_multiplier": "Stack life",
    "discount_rate_real": "Discount rate (financing)",
    "full_load_hours": "Full-load hours (capacity factor)",
    "steam_price_inr_per_gj": "HP steam price",
    "installation_factor": "Installation factor",
    "om_fraction_of_capex": "O&M fraction",
}


def set_lever(cfg, case, tech, name, x):
    """Return (cfg2, case2, kwargs) with lever `name` set to x. Never mutates the inputs.
    x is a multiplier for *_multiplier levers, otherwise the absolute value."""
    c2, k2 = copy.deepcopy(cfg), dict(case)
    e = c2["economics"]
    if name == "electricity_price_inr_per_kwh":
        e["electricity_price_inr_per_kwh"]["value"] = x
    elif name == "sec_multiplier":
        k2["system_ac_kwh_kg"] *= x
        k2["compression_kwh_kg"] *= x
    elif name == "electrolyser_capex_multiplier":
        e["system_uninstalled_usd_per_kw"][tech] *= x
    elif name == "stack_life_multiplier":
        e["stack_life_h"][tech] *= x
    elif name == "discount_rate_real":
        e["discount_rate_real"]["value"] = x
    elif name == "full_load_hours":
        c2["plant"]["full_load_hours"]["value"] = x
    elif name == "steam_price_inr_per_gj":
        e["steam_price_inr_per_gj"]["value"] = x
    elif name == "installation_factor":
        e["installation_factor"]["value"] = x
    elif name == "om_fraction_of_capex":
        e["om_fraction_of_capex"]["value"] = x
    else:
        raise KeyError(f"unknown lever '{name}'")
    return c2, k2


def lcoh_at(case, r4, cfg, name=None, x=None):
    tech = ec.TECH_KEYS[case["technology"]]
    if name is None:
        return ec.lcoh(case, r4, cfg)["lcoh_plant_gate_inr_per_kg"]
    c2, k2 = set_lever(cfg, case, tech, name, x)
    return ec.lcoh(k2, r4, c2)["lcoh_plant_gate_inr_per_kg"]


def tornado(case, r4, cfg):
    """One row per lever: LCOH at the low and high values, and the swing. Steam price is skipped for technologies without steam."""
    base = lcoh_at(case, r4, cfg)
    uses_steam = case["heat_kwh_th_kg"] > 0
    rows = []
    for name, label in LEVERS.items():
        if name == "steam_price_inr_per_gj" and not uses_steam:
            continue
        lo, hi = val(cfg, f"sensitivity.{name}", "low"), val(cfg, f"sensitivity.{name}", "high")
        a, b = lcoh_at(case, r4, cfg, name, lo), lcoh_at(case, r4, cfg, name, hi)
        rows.append({"technology": case["technology"], "lever": label, "key": name, "low_value": lo, "high_value": hi,
                     "lcoh_at_low": a, "lcoh_at_high": b, "base": base, "swing": abs(b - a)})
    return pd.DataFrame(rows).sort_values("swing", ascending=False).reset_index(drop=True)


def hours_sweep(case, r4, cfg):
    out = []
    for h in val(cfg, "sensitivity.hours_sweep"):
        out.append({"technology": case["technology"], "full_load_hours": h, "capacity_factor": h / 8760.0,
                    "lcoh_inr_kg": lcoh_at(case, r4, cfg, "full_load_hours", h)})
    return pd.DataFrame(out)


def soec_vs_alkaline_map(soec_case, alk_case, r4, cfg):
    """LCOH(SOEC) - LCOH(alkaline) over SOEC uninstalled CAPEX x electricity price (INR/kg). Negative = SOEC cheaper.
    Electricity price is applied to both; alkaline CAPEX stays at base."""
    rows = []
    for usd in val(cfg, "sensitivity.map_soec_capex_usd_per_kw"):
        for p in val(cfg, "sensitivity.map_electricity_price"):
            c2 = copy.deepcopy(cfg)
            c2["economics"]["electricity_price_inr_per_kwh"]["value"] = p
            a = copy.deepcopy(c2)
            a["economics"]["system_uninstalled_usd_per_kw"]["soec"] = usd
            rows.append({"soec_usd_per_kw": usd, "electricity_inr_per_kwh": p,
                         "lcoh_soec": lcoh_at(soec_case, r4, a), "lcoh_alkaline": lcoh_at(alk_case, r4, c2)})
    d = pd.DataFrame(rows)
    d["soec_minus_alkaline"] = d["lcoh_soec"] - d["lcoh_alkaline"]
    return d


def reduction_path(soec_case, alk_case, r4, cfg):
    """Cumulative SOEC (HP steam) reduction path, levers applied in the order of config `sensitivity.reduction_path`.
    The alkaline reference moves only with the levers that are not technology-specific (hours, electricity price)."""
    rp = "sensitivity.reduction_path."
    steps = [("Base case", None),
             ("SOEC CAPEX to DOE GW-scale value", ("soec_capex", val(cfg, rp + "soec_capex_usd_per_kw"))),
             ("Stack life to DOE interim target", ("soec_life", val(cfg, rp + "soec_stack_life_h"))),
             ("Full-load hours up", ("full_load_hours", val(cfg, rp + "full_load_hours"))),
             ("Cheaper electricity", ("electricity_price_inr_per_kwh", val(cfg, rp + "electricity_price_inr_per_kwh"))),
             ("Free waste-heat steam", ("steam_price_inr_per_gj", val(cfg, rp + "steam_price_inr_per_gj")))]
    c = copy.deepcopy(cfg)
    ca = copy.deepcopy(cfg)
    rows = []
    for label, step in steps:
        if step:
            k, x = step
            if k == "soec_capex":
                c["economics"]["system_uninstalled_usd_per_kw"]["soec"] = x
            elif k == "soec_life":
                c["economics"]["stack_life_h"]["soec"] = x
            elif k == "full_load_hours":
                c["plant"]["full_load_hours"]["value"] = x
                ca["plant"]["full_load_hours"]["value"] = x
            elif k == "electricity_price_inr_per_kwh":
                c["economics"][k]["value"] = x
                ca["economics"][k]["value"] = x
            elif k == "steam_price_inr_per_gj":
                c["economics"][k]["value"] = x
        rows.append({"step": label, "lcoh_soec_hp_steam": lcoh_at(soec_case, r4, c),
                     "lcoh_alkaline_same_hours_and_power": lcoh_at(alk_case, r4, ca)})
    d = pd.DataFrame(rows)
    d["step_change"] = d["lcoh_soec_hp_steam"].diff()
    return d
