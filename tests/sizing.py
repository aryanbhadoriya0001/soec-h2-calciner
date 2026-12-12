"""Module 4: conceptual equipment sizing. SI units (m, kg, s, Pa, K, W, mol) internally.

Every function states its equation and source. Parameters come from config/plant.yaml (section `sizing`);
almost all are [A] assumptions and are SCREENING values (about +-30 to 50 %). This is a conceptual design:
not for procurement or construction; vendor data and detailed engineering replace every [A] value.
"""
import math
import numpy as np

from .thermo import water_vapour_pressure, F
from .config import val

R = 8.314462618
M_H2 = 2.016e-3
M_H2O = 18.015e-3
RHO_WATER = 990.0          # kg/m3 near 40 C [L: standard property]
STD_DN = [15, 20, 25, 32, 40, 50, 65, 80, 100, 125, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800]


def lmtd(dt1, dt2):
    """Log-mean temperature difference [K]. LMTD = (dT1 - dT2) / ln(dT1/dT2) (Kern; any heat-transfer text)."""
    if dt1 <= 0 or dt2 <= 0:
        raise ValueError("temperature approaches must be positive (temperature cross)")
    return dt1 if abs(dt1 - dt2) < 1e-9 else (dt1 - dt2) / math.log(dt1 / dt2)


# ------------------------------------------------------------------ SOEC stacks and electrical
def stack_layout(ev, cfg):
    """Active area -> cells -> stacks -> hot boxes. Installed area = required x (1 + margin).
    Stack voltage = cells x cell voltage; stack current = j x cell area. All layout inputs are [A] (vendor-dependent)."""
    a_cell = val(cfg, "sizing.stack_layout.cell_active_area_cm2") * 1e-4          # m2
    n_per = val(cfg, "sizing.stack_layout.cells_per_stack")
    per_box = val(cfg, "sizing.stack_layout.stacks_per_hotbox")
    margin = val(cfg, "sizing.margins.stack_area")
    area_req = ev["area_m2"]
    n_cells = math.ceil(area_req * (1 + margin) / a_cell)
    n_stacks = math.ceil(n_cells / n_per)
    n_boxes = math.ceil(n_stacks / per_box)
    installed = n_stacks * n_per * a_cell
    return {"area_required_m2": area_req, "area_installed_m2": installed, "n_cells": n_stacks * n_per,
            "n_stacks": n_stacks, "n_hotboxes": n_boxes, "stack_voltage_v": n_per * ev["v_cell"],
            "stack_current_a": ev["j_A_m2"] * a_cell, "stack_power_kw": n_per * ev["v_cell"] * ev["j_A_m2"] * a_cell / 1e3,
            "operating_j_at_full_load_a_cm2": ev["i_total_cell_A"] / installed / 1e4}


def rectifier_rating(p_dc_w, cfg):
    """Rectifier/transformer DC rating = P_dc x (1 + electrical margin) [W]."""
    return p_dc_w * (1 + val(cfg, "sizing.margins.electrical"))


# ------------------------------------------------------------------ heat exchangers
def steam_heater(q_hp_w, t_sat_k, n_fresh, n_cond, t_fresh_k, t_cond_k, cfg, t_boil_k=373.15, cp_l=75.5):
    """HP-steam heater/boiler: preheat liquid to boiling, then boil. Area = sum Q_i / (U_i LMTD_i).
    Duty comes from Module 3 (HP-steam share of the heat cascade). Condensing steam at t_sat_k on the hot side."""
    if t_sat_k <= t_boil_k + 5:
        raise ValueError("HP steam saturation temperature too close to boiling point of water")
    q_pre = n_fresh * cp_l * (t_boil_k - t_fresh_k) + n_cond * cp_l * (t_boil_k - t_cond_k)
    q1 = min(q_hp_w, q_pre)
    q2 = max(q_hp_w - q1, 0.0)
    t_in = (n_fresh * t_fresh_k + n_cond * t_cond_k) / (n_fresh + n_cond)
    u1 = val(cfg, "sizing.heat_transfer_u.liquid_preheat_w_m2k")
    u2 = val(cfg, "sizing.heat_transfer_u.boiling_w_m2k")
    a1 = q1 / (u1 * lmtd(t_sat_k - t_in, t_sat_k - t_boil_k)) if q1 > 0 else 0.0
    a2 = q2 / (u2 * (t_sat_k - t_boil_k)) if q2 > 0 else 0.0
    m = 1 + val(cfg, "sizing.margins.heat_exchanger_area")
    return {"duty_w": q_hp_w, "preheat_duty_w": q1, "boiling_duty_w": q2, "area_m2": (a1 + a2) * m,
            "area_before_margin_m2": a1 + a2}


def recuperator(q_w, dt_min_k, cfg):
    """High-temperature gas-gas recuperators (bulk). Area = Q / (U x dT_eff), dT_eff = factor x dT_min.
    SCREENING ONLY: replace by composite-curve targeting (Kemp 2007) and vendor sizing."""
    u = val(cfg, "sizing.heat_transfer_u.gas_gas_w_m2k")
    dt_eff = val(cfg, "sizing.heat_transfer_u.recuperator_effective_dt_factor") * dt_min_k
    a = q_w / (u * dt_eff)
    return {"duty_w": q_w, "area_m2": a * (1 + val(cfg, "sizing.margins.heat_exchanger_area")),
            "area_before_margin_m2": a, "dt_eff_k": dt_eff}


def water_cooler(q_w, cfg):
    """Gas-to-cooling-water cooler / condenser. Area = Q / (U x dT_eff)."""
    u = val(cfg, "sizing.heat_transfer_u.gas_to_water_w_m2k")
    dt = val(cfg, "sizing.heat_transfer_u.cooler_effective_dt_k")
    a = q_w / (u * dt)
    return {"duty_w": q_w, "area_m2": a * (1 + val(cfg, "sizing.margins.heat_exchanger_area")),
            "area_before_margin_m2": a}


def electric_trim_heater(q_w, cfg):
    """Rating of the electric heater for the final superheat: duty x (1 + electrical margin)."""
    return q_w * (1 + val(cfg, "sizing.margins.electrical"))


# ------------------------------------------------------------------ gas-liquid separators
def gas_density(p_pa, t_k, molar_mass):
    """Ideal-gas density rho = P M / (R T) [kg/m3]."""
    return p_pa * molar_mass / (R * t_k)


def separator(q_gas_m3_s, rho_gas, q_liq_m3_s, cfg, rho_liq=RHO_WATER):
    """Vertical knock-out drum by Souders-Brown:  v_max = K sqrt((rho_L - rho_G)/rho_G);  D = sqrt(4 Q_G / (pi v_max)).
    Height = max(L/D x D, liquid holdup height + 2 D). K and holdup are [A]; verify against GPSA Engineering Data Book."""
    k = val(cfg, "sizing.separator.souders_brown_k_m_s")
    v = k * math.sqrt((rho_liq - rho_gas) / rho_gas)
    d = math.sqrt(4.0 * q_gas_m3_s / (math.pi * v))
    d = max(d, 0.3)
    holdup_m3 = q_liq_m3_s * val(cfg, "sizing.separator.liquid_holdup_s")
    h_liq = holdup_m3 / (math.pi * d ** 2 / 4.0)
    h = max(val(cfg, "sizing.separator.length_to_diameter") * d, h_liq + 2.0 * d)
    return {"v_max_m_s": v, "diameter_m": d, "height_m": h, "volume_m3": math.pi * d ** 2 / 4.0 * h,
            "liquid_holdup_m3": holdup_m3}


# ------------------------------------------------------------------ compressor
def compressor(n_mol_s, p_in_pa, p_out_pa, t_in_k, cfg):
    """Multi-stage intercooled H2 compression (ideal gas, constant gamma).
    Stages n = ceil(ln PR / ln PR_max), equal ratio r = PR^(1/n).
      W_stage = (gamma/(gamma-1)) n R T_in (r^((gamma-1)/gamma) - 1) / eta_is
      T_out   = T_in [1 + (r^((gamma-1)/gamma) - 1) / eta_is]
    Intercooler duty = n cp (T_out - T_cool), cp = gamma/(gamma-1) R. Shaft power; electrical = shaft/motor eff."""
    if p_out_pa <= p_in_pa:
        return {"stages": 0, "shaft_w": 0.0, "electric_w": 0.0, "cooling_w": 0.0, "stage_ratio": 1.0, "t_out_k": t_in_k}
    g = val(cfg, "sizing.compressor.gamma_h2")
    eta = val(cfg, "sizing.compressor.isentropic_efficiency")
    pr_max = val(cfg, "sizing.compressor.max_stage_ratio")
    t_cool = val(cfg, "sizing.compressor.intercooler_outlet_c") + 273.15
    pr = p_out_pa / p_in_pa
    n = max(1, math.ceil(math.log(pr) / math.log(pr_max)))
    r = pr ** (1.0 / n)
    x = r ** ((g - 1) / g) - 1.0
    w_stage = g / (g - 1) * n_mol_s * R * t_in_k * x / eta
    t_out = t_in_k * (1 + x / eta)
    cp = g / (g - 1) * R
    q_cool = n_mol_s * cp * (t_out - t_cool) * n                  # every stage cooled back to t_cool (last = aftercooler)
    shaft = n * w_stage
    return {"stages": n, "stage_ratio": r, "shaft_w": shaft, "electric_w": shaft / val(cfg, "sizing.compressor.motor_efficiency"),
            "cooling_w": q_cool, "t_out_k": t_out, "pressure_ratio": pr}


def compressor_with_margin(comp, cfg):
    return comp["electric_w"] * (1 + val(cfg, "sizing.margins.compressor_power"))


# ------------------------------------------------------------------ dryer
def dryer(n_h2_mol_s, p_pa, cfg):
    """Two-bed temperature-swing adsorption dryer (one bed regenerates). Dry the gas AFTER compression: water content
    falls as 1/P, so the dryer shrinks with pressure (y_w = p_sat(T)/P).
      water load per cycle = m_water x cycle time;  adsorbent mass = load / working capacity;  volume = mass / bulk density."""
    t = val(cfg, "sizing.dryer.inlet_temp_c") + 273.15
    y = water_vapour_pressure(t) / p_pa
    if y >= 1:
        raise ValueError("dryer inlet pressure below water vapour pressure")
    n_w = n_h2_mol_s * y / (1 - y)
    cycle_s = val(cfg, "sizing.dryer.cycle_h") * 3600.0
    load = n_w * M_H2O * cycle_s
    mass = load / val(cfg, "sizing.dryer.working_capacity_kg_per_kg")
    vol = mass / val(cfg, "sizing.dryer.bulk_density_kg_m3")
    return {"y_water": y, "water_kg_h": n_w * M_H2O * 3600.0, "adsorbent_kg_per_bed": mass,
            "bed_volume_m3": vol, "n_beds": 2, "water_per_cycle_kg": load}


# ------------------------------------------------------------------ storage
def h2_density(p_pa, t_k, cfg):
    """Real-gas H2 density with the Abel-Noble equation:  Z = 1 + b P / (R T);  rho = P M / (Z R T)."""
    b = val(cfg, "sizing.storage.abel_noble_b_m3_mol")
    z = 1.0 + b * p_pa / (R * t_k)
    return p_pa * M_H2 / (z * R * t_k)


def storage(m_buffer_kg, p_max_pa, p_min_pa, cfg):
    """Vessel volume for a usable H2 inventory between p_max and p_min:  V = m / (rho(p_max) - rho(p_min)) x (1 + margin).
    Wall thickness (ASME VIII Div. 1, UG-27 cylindrical shell):  t = P D / (2 S E - 1.2 P) + CA, with P = factor x p_max.
    Hydrogen-service material and embrittlement checks (ASME B31.12, ASME VIII Div. 3 above about 100 MPa) are OPEN."""
    t = val(cfg, "sizing.storage.temperature_c") + 273.15
    if p_max_pa <= p_min_pa:
        raise ValueError("storage pressure must exceed the minimum (burner) pressure, otherwise no usable inventory")
    drho = h2_density(p_max_pa, t, cfg) - h2_density(p_min_pa, t, cfg)
    v = m_buffer_kg / drho * (1 + val(cfg, "sizing.margins.vessel_volume"))
    d = (4.0 * v / (3.0 * math.pi)) ** (1.0 / 3.0)            # cylinder with L/D = 3
    p_des = val(cfg, "sizing.storage.design_pressure_factor") * p_max_pa
    s = val(cfg, "sizing.storage.allowable_stress_mpa") * 1e6
    e = val(cfg, "sizing.storage.joint_efficiency")
    ca = val(cfg, "sizing.storage.corrosion_allowance_mm") / 1e3
    thick = p_des * d / (2 * s * e - 1.2 * p_des) + ca
    return {"volume_m3": v, "diameter_m": d, "length_m": 3 * d, "usable_density_kg_m3": drho,
            "design_pressure_bar": p_des / 1e5, "wall_thickness_mm": thick * 1e3, "inventory_kg": m_buffer_kg}


# ------------------------------------------------------------------ water, pumps, blowers, cooling
def water_treatment(raw_kg_s, demin_kg_s, cfg):
    """Demineralisation: RO membrane area = permeate flow / flux; RO feed pump P = Q dP / eta; EDI energy per m3 permeate;
    demineralised-water tank = flow x hours."""
    flux = val(cfg, "sizing.water_treatment.ro_flux_l_m2_h")
    permeate_l_h = demin_kg_s * 3600.0 / 0.997
    dp = val(cfg, "sizing.water_treatment.ro_feed_pressure_bar") * 1e5
    eta = val(cfg, "sizing.water_treatment.pump_efficiency")
    q_feed = raw_kg_s / 997.0
    pump_w = q_feed * dp / eta
    edi_w = demin_kg_s * 3600.0 / 997.0 * val(cfg, "sizing.water_treatment.edi_kwh_per_m3") * 1e3
    tank_m3 = demin_kg_s * 3600.0 / 997.0 * val(cfg, "sizing.water_treatment.demin_tank_hours")
    return {"ro_area_m2": permeate_l_h / flux, "ro_feed_m3_h": raw_kg_s * 3600 / 997.0, "ro_pump_kw": pump_w / 1e3,
            "edi_kw": edi_w / 1e3, "demin_tank_m3": tank_m3}


def blower_power(n_mol_s, t_k, cfg, p_in_pa=1.0e5):
    """Fan/blower electric power = Q dP / eta, with Q = n R T / P."""
    q = n_mol_s * R * t_k / p_in_pa
    dp = val(cfg, "sizing.utilities.blower_dp_bar") * 1e5
    return {"flow_m3_s": q, "power_w": q * dp / val(cfg, "sizing.utilities.blower_efficiency")}


def cooling_water(q_total_w, cfg):
    """Circulation m = Q / (cp dT); pump power = m dP / (rho eta); tower fan power from a kW-per-MW allowance."""
    dt = val(cfg, "sizing.utilities.cooling_water_delta_t_k")
    m = q_total_w / (4180.0 * dt)
    dp = val(cfg, "sizing.utilities.cooling_water_pump_dp_bar") * 1e5
    pump = m / 997.0 * dp / val(cfg, "sizing.water_treatment.pump_efficiency")
    fan = val(cfg, "sizing.utilities.cooling_tower_fan_kw_per_mw") * q_total_w / 1e6 * 1e3
    return {"flow_kg_s": m, "flow_m3_h": m * 3.6, "pump_w": pump, "fan_w": fan}


def aux_bottom_up(parts_w, cfg):
    """Sum of electrical auxiliaries [W] with a margin of zero (these are expected loads, not design ratings)."""
    return sum(parts_w.values())


# ------------------------------------------------------------------ piping
def pipe_size(q_m3_s, v_m_s):
    """Inside diameter d = sqrt(4 Q / (pi v)) [m]; returns (d_required_m, next standard DN [mm])."""
    d = math.sqrt(4.0 * q_m3_s / (math.pi * v_m_s))
    dn = next((x for x in STD_DN if x / 1000.0 >= d), STD_DN[-1])
    return d, dn
