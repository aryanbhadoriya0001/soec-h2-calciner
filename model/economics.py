"""Module 5 - Process economics: CAPEX, OPEX, stack replacement and levelised cost of hydrogen (LCOH).

CONCEPTUAL, class 5 estimate (about -50 % / +100 %). Real (constant-money), pre-tax, no subsidies.
Every parameter comes from config/plant.yaml section `economics` (tags L / A / O). Sourced values: S18 (DOE Hydrogen Shot).
All other prices are placeholders [A] and must be replaced by vendor quotes or site data.

LCOH definition (source: standard discounted-cash-flow definition, IEA / NREL H2A style):
    LCOH = sum_t [ C_t / (1+r)^t ] / sum_t [ m_t / (1+r)^t ]
with C_t the cost in year t (CAPEX at t=0; operating cost and stack replacement for t=1..N), m_t the H2 produced (kg).
Boundary: plant gate = on-site product at burner supply pressure; delivery cost is a separate, explicit line (zero here, on-site use).
Full-load hours are taken as already including availability (no second availability factor), see decision D-016.
"""
import logging
import math

from .config import val

log = logging.getLogger(__name__)
J_PER_KWH = 3.6e6
MJ_PER_KWH = 3.6
LHV_H2_MJ_KG = 120.0
TECH_KEYS = {"SOEC, HP steam 10 bar": "soec", "SOEC, electric boiler": "soec", "PEM": "pem", "Alkaline": "alkaline"}


def _check_positive(name, x, allow_zero=True):
    if x < 0 or (x == 0 and not allow_zero):
        raise ValueError(f"{name} must be {'>= 0' if allow_zero else '> 0'}, got {x}")


# ------------------------------------------------------------------ CAPEX
def capex(case, r4, cfg):
    """Installed CAPEX (INR) for one module.  case = dict from build_module4 `comparison` (headline storage row).
      electrolyser system = DOE uninstalled USD/kW x rated AC kW x fx          [S18]
      compression         = compressor USD/kW(shaft) x shaft kW x fx            [A]
      storage             = vessel steel mass x USD/kg x fx;  steel = pi D L t rho x head factor   (D, L, t from Module 4)
      other BOP           = fraction x electrolyser system                      [A]
      installed direct    = uninstalled direct x installation factor
      total CAPEX         = installed direct x (1 + engineering/owner) x (1 + contingency)   (contingency on direct + engineering)
    Stack replacement cost (per event) = DOE stack USD/kW x rated AC kW x fx   (stack only, no installation)."""
    tech = TECH_KEYS[case["technology"]]
    fx = val(cfg, "economics.fx_inr_per_usd")
    net_kg_h = r4["net_kg_s"] * 3600.0
    kw_ac = case["system_ac_kwh_kg"] * net_kg_h
    _check_positive("rated power", kw_ac, allow_zero=False)
    elec = val(cfg, "economics.system_uninstalled_usd_per_kw", tech) * kw_ac * fx
    shaft_kw = case["compression_kwh_kg"] * net_kg_h * val(cfg, "sizing.compressor.motor_efficiency")
    comp = val(cfg, "economics.compressor_usd_per_kw_shaft") * shaft_kw * fx
    tk = r4["tank"]
    steel_kg = (math.pi * tk["diameter_m"] * tk["length_m"] * tk["wall_thickness_mm"] / 1e3
                * val(cfg, "economics.steel_density_kg_m3") * val(cfg, "economics.vessel_head_mass_factor"))
    stor = steel_kg * val(cfg, "economics.storage_usd_per_kg_steel") * fx
    bop = val(cfg, "economics.other_bop_fraction") * elec
    direct_uninst = elec + comp + stor + bop
    direct_inst = direct_uninst * val(cfg, "economics.installation_factor")
    eng = direct_inst * val(cfg, "economics.engineering_owner_fraction")
    cont = (direct_inst + eng) * val(cfg, "economics.contingency_fraction")
    total = direct_inst + eng + cont
    stack_repl = val(cfg, "economics.stack_cost_usd_per_kw", tech) * kw_ac * fx
    log.info("%s CAPEX %.1f MINR (rated %.0f kW)", case["technology"], total / 1e6, kw_ac)
    return {"rated_kw_ac": kw_ac, "electrolyser_uninstalled": elec, "compression_uninstalled": comp, "storage_uninstalled": stor,
            "storage_steel_kg": steel_kg, "other_bop_uninstalled": bop, "direct_uninstalled": direct_uninst,
            "direct_installed": direct_inst, "engineering_owner": eng, "contingency": cont, "total_capex": total,
            "stack_replacement_cost": stack_repl, "specific_capex_inr_per_kw": total / kw_ac}


# ------------------------------------------------------------------ stack replacement schedule
def replacement_years(hours_per_year, life_h, n_years):
    """Years (1..n_years-1) at whose end the stacks are replaced: when cumulative operating hours cross a multiple of life_h.
    No replacement in the final year (no residual value credited, conservative)."""
    _check_positive("hours_per_year", hours_per_year, allow_zero=False)
    _check_positive("stack life", life_h, allow_zero=False)
    years = []
    for t in range(1, n_years):
        if math.floor(t * hours_per_year / life_h) > math.floor((t - 1) * hours_per_year / life_h):
            years.append(t)
    return years


# ------------------------------------------------------------------ energy with degradation
def annual_energy_factors(hours_per_year, life_h, n_years, rate_mv_per_kh, v_ref):
    """Multiplier on the stack-related electricity in each year (index 0 = year 1) from voltage degradation.
      dV(h) = rate x h/1000 (mV -> V);  relative increase = dV / V_ref;  evaluated at mid-year operating hours since last replacement.
    The increase is reset at every replacement (see replacement_years). Linear degradation is a simplification [A]."""
    repl = set(replacement_years(hours_per_year, life_h, n_years))
    factors, h_since = [], 0.0
    for t in range(1, n_years + 1):
        h_mid = h_since + 0.5 * hours_per_year
        factors.append(1.0 + rate_mv_per_kh * 1e-3 * (h_mid / 1000.0) / v_ref)
        h_since += hours_per_year
        if t in repl:
            h_since = 0.0          # new stacks at the end of the year in which the life is exceeded
    return factors


# ------------------------------------------------------------------ LCOH
def lcoh(case, r4, cfg, capex_multiplier=1.0, electricity_price=None, discount_rate=None):
    """Levelised cost of hydrogen for one case.  Returns components in INR/kg and USD/kg (plant gate and delivered).
    Operating cost per year:
      electricity = kg x (e_base + e_stack_part x (degradation factor - 1)) x price   (e = system AC + compression, kWh/kg)
      steam       = kg x heat kWh_th/kg x 3.6 MJ/kWh x steam price / 1000 (INR/GJ)    (SOEC with HP steam only)
      water       = kg x raw water kg/kg / 1000 x price per m3
      O&M         = fraction x installed CAPEX;   labour = people x cost
    Stack replacement = event cost in the years from replacement_years().
    Stack-related electricity = system AC - auxiliaries - electric-heat share (degradation applies only to the stack part)."""
    tech = TECH_KEYS[case["technology"]]
    if val(cfg, "economics.construction_years") != 1:
        raise NotImplementedError("only single-year construction (all CAPEX at t = 0) is modelled")
    cx = capex(case, r4, cfg)
    cx_total = cx["total_capex"] * capex_multiplier
    repl_cost = cx["stack_replacement_cost"] * capex_multiplier
    n = int(val(cfg, "plant.project_life"))
    r = val(cfg, "economics.discount_rate_real") if discount_rate is None else discount_rate
    p_el = val(cfg, "economics.electricity_price_inr_per_kwh") if electricity_price is None else electricity_price
    for name, x in (("discount rate", r), ("electricity price", p_el)):
        _check_positive(name, x)
    hours = val(cfg, "plant.full_load_hours")
    if not 0 < hours <= 8760:
        raise ValueError(f"full-load hours must be in (0, 8760], got {hours}")
    net_kg_h = r4["net_kg_s"] * 3600.0
    kg_year = net_kg_h * hours
    e_total = case["system_ac_kwh_kg"] + case["compression_kwh_kg"]
    aux = val(cfg, "balances.aux_kwh_per_kg", tech)
    e_heat_el = r4["s"]["cases"]["electric boiler (all heat electric)" if "electric boiler" in case["technology"] else "HP steam 10 bar"]["electric_heat_kwh_kg"]
    e_stack = case["system_ac_kwh_kg"] - aux - e_heat_el
    if e_stack <= 0:
        raise ValueError("stack-related energy not positive; check auxiliary assumption")
    life_h = val(cfg, "economics.stack_life_h", tech)
    repl = replacement_years(hours, life_h, n)
    fac = annual_energy_factors(hours, life_h, n, val(cfg, "economics.degradation_mv_per_kh", tech),
                                val(cfg, "economics.reference_cell_voltage_v", tech))
    steam_gj_kg = case["heat_kwh_th_kg"] * MJ_PER_KWH / 1000.0
    water_m3_kg = r4["s"]["water"]["raw_kg_s"] / r4["net_kg_s"] / 1000.0
    p_steam = val(cfg, "economics.steam_price_inr_per_gj")
    p_water = val(cfg, "economics.raw_water_inr_per_m3")
    fixed_om = val(cfg, "economics.om_fraction_of_capex") * cx_total
    labour = val(cfg, "economics.operators") * val(cfg, "economics.labour_inr_per_person_year")
    comps = {"capex": 0.0, "electricity": 0.0, "steam": 0.0, "water": 0.0, "om": 0.0, "labour": 0.0, "stack_replacement": 0.0}
    pv_kg = 0.0
    comps["capex"] = cx_total
    for t in range(1, n + 1):
        d = (1 + r) ** t
        e_kg = e_total + e_stack * (fac[t - 1] - 1.0)
        comps["electricity"] += kg_year * e_kg * p_el / d
        comps["steam"] += kg_year * steam_gj_kg * p_steam / d
        comps["water"] += kg_year * water_m3_kg * p_water / d
        comps["om"] += fixed_om / d
        comps["labour"] += labour / d
        if t in repl:
            comps["stack_replacement"] += repl_cost / d
        pv_kg += kg_year / d
    fx = val(cfg, "economics.fx_inr_per_usd")
    per_kg = {k: v / pv_kg for k, v in comps.items()}
    gate = sum(per_kg.values())
    deliv = gate + val(cfg, "economics.delivery_cost_inr_per_kg")
    e_avg = e_total + e_stack * (sum(fac) / n - 1.0)
    return {"technology": case["technology"], "capex": cx, "components_inr_per_kg": per_kg, "lcoh_plant_gate_inr_per_kg": gate,
            "lcoh_delivered_inr_per_kg": deliv, "lcoh_plant_gate_usd_per_kg": gate / fx, "lcoh_delivered_usd_per_kg": deliv / fx,
            "inr_per_gj_lhv": gate / (LHV_H2_MJ_KG / 1000.0), "kg_per_year": kg_year, "replacement_years": repl,
            "energy_year1_kwh_kg": e_total + e_stack * (fac[0] - 1.0), "energy_lifetime_avg_kwh_kg": e_avg,
            "pv_kg": pv_kg}


def summary_table(r4, cfg, **kw):
    """One row per technology case at the headline storage pressure, with the LCOH split."""
    import pandas as pd
    p_head = val(cfg, "sizing.storage_pressure_headline_bar")
    rows = []
    comp = r4["comparison"]
    for _, row in comp[comp["storage_bar"] == p_head].iterrows():
        res = lcoh(dict(row), r4, cfg, **kw)
        c = res["components_inr_per_kg"]
        rows.append({"technology": res["technology"], "rated_MW_ac": res["capex"]["rated_kw_ac"] / 1e3,
                     "capex_MINR": res["capex"]["total_capex"] / 1e6, "capex_INR_per_kW": res["capex"]["specific_capex_inr_per_kw"],
                     "kwh_per_kg_y1": res["energy_year1_kwh_kg"], "kwh_per_kg_life_avg": res["energy_lifetime_avg_kwh_kg"],
                     "stack_replacements": len(res["replacement_years"]), **{f"{k}_inr_kg": v for k, v in c.items()},
                     "lcoh_gate_inr_kg": res["lcoh_plant_gate_inr_per_kg"], "lcoh_gate_usd_kg": res["lcoh_plant_gate_usd_per_kg"],
                     "lcoh_delivered_inr_kg": res["lcoh_delivered_inr_per_kg"], "inr_per_gj_lhv": res["inr_per_gj_lhv"]})
    return pd.DataFrame(rows)
