"""Module 3: steady-state material and energy balances for ONE 2 TPD module.

Conventions: SI internally (mol/s, kg/s, W, K, Pa). Net H2 is the product delivered after drying and purification;
GROSS H2 is what the stack makes (net + losses). Efficiencies: always stack/system, LHV/HHV stated.

Sources (ids in docs/references.md): thermodynamics S-JANAF via thermo.py; gas enthalpies NIST Shomate (gasprops.py);
heat cascade Linnhoff and Hindmarsh 1983. All numeric assumptions come from config/plant.yaml, section `balances`.
"""
from dataclasses import replace
import numpy as np
from scipy.optimize import brentq

from . import thermo as th
from . import gasprops as gp
from .electrolyzer import evaluate, M_H2, M_H2O, M_O2, LHV_H2, HHV_H2, J_PER_KWH
from .heat_integration import Stream, cascade
from .config import val
from .thermo import F

M_N2 = 28.013e-3
Y_O2_AIR = 0.21

# Saturated steam, IAPWS-IF97 values rounded (verify against official tables before reporting):
# pressure bar -> (T_sat [K], h_fg [J/kg])
SAT_STEAM = {10: (453.03, 2.015e6), 20: (485.57, 1.891e6), 40: (523.55, 1.714e6)}

K = lambda c: c + 273.15


def _hvap_water(t_k):
    """Latent heat of water [J/mol], linear between 25 C (43.99 kJ/mol) and 100 C (40.66 kJ/mol) [L: NIST WebBook]."""
    return 43.99e3 + (40.66e3 - 43.99e3) * (t_k - 298.15) / 75.0


def dew_point(y_water, p_total):
    """Dew-point temperature [K] of a gas with water mole fraction y at total pressure [Pa]."""
    target = y_water * p_total
    return brentq(lambda t: th.water_vapour_pressure(t) - target, 280.0, 372.0)


# ---------------------------------------------------------------- common: water supply chain
def water_supply(n_h2_gross, cfg, extra_fraction):
    """Actual water requirement from consumption: theoretical -> demin -> raw.
    extra_fraction: boiler blowdown (SOEC) or loop purge (PEM/alkaline) as fraction of consumed water."""
    consumed = n_h2_gross * M_H2O                                   # kg/s, theoretical (stoichiometric)
    demin = consumed * (1.0 + extra_fraction)
    raw = demin / val(cfg, "balances.ro_recovery")
    return {"theoretical_kg_s": consumed, "demin_kg_s": demin, "raw_kg_s": raw,
            "blowdown_or_purge_kg_s": demin - consumed, "ro_reject_kg_s": raw - demin}


# ---------------------------------------------------------------- SOEC
def soec_streams(cell, n_h2, cfg):
    """Molar flows [mol/s] around one SOEC stack. n_h2 = gross H2 produced by the stack.
    Cathode feed = steam + recycled H2 (inlet steam fraction y); steam utilisation u.
        n_steam_in = n_h2 / u                  (u = fraction of fed steam converted)
        n_h2_recycle = n_steam_in (1-y)/y      (so the inlet is y mol/mol steam)
    Anode: O2 = n_h2/2 plus sweep air sized for an outlet O2 fraction y_o2:  F = n_O2 (1-y_o2)/(y_o2 - 0.21).
    """
    u, y = cell.steam_utilisation, cell.y_steam_in
    y_o2 = val(cfg, "balances.anode_outlet_o2_fraction")
    if y_o2 <= Y_O2_AIR:
        raise ValueError("anode outlet O2 fraction must exceed air (0.21)")
    n_s = n_h2 / u
    n_r = n_s * (1.0 - y) / y
    n_o2 = 0.5 * n_h2
    n_air = n_o2 * (1.0 - y_o2) / (y_o2 - Y_O2_AIR)
    return {"steam_in": n_s, "h2_recycle": n_r, "steam_out": n_s - n_h2, "h2_out_cathode": n_h2 + n_r,
            "o2_produced": n_o2, "air_in": n_air, "o2_out_anode": n_o2 + Y_O2_AIR * n_air,
            "n2_out_anode": (1 - Y_O2_AIR) * n_air, "steam_consumed": n_h2}


def element_check(inflows, outflows):
    """Atom balances for H, O, N (mol/s). Each flow: dict species -> mol/s. Returns max relative imbalance."""
    comp = {"H2": (2, 0, 0), "H2O": (2, 1, 0), "O2": (0, 2, 0), "N2": (0, 0, 2)}
    def tot(flows):
        t = np.zeros(3)
        for sp, n in flows.items():
            t += n * np.array(comp[sp])
        return t
    tin, tout = tot(inflows), tot(outflows)
    return float(np.max(np.abs(tin - tout) / np.maximum(tin, 1e-30)))


def soec_energy(cell, ev, st, cfg, t_hp_k=None, steam_basis=None):
    """Heat cascade for the SOEC hot loop. Returns dict of duties [W] and the cascade.
    Cold streams: fresh water, condensate, recycle H2, sweep air -> stack temperature.
    Hot streams: cathode outlet (with steam condensation), anode outlet -> condensate temperature.
    Stack exotherm (V - V_tn) I minus hot-box loss enters at the top of the cascade."""
    t_st = cell.temperature
    t_mk, t_cd = K(val(cfg, "balances.makeup_water_temp")), K(val(cfg, "balances.condensate_temp"))
    n_cond = st["steam_out"]                          # unreacted steam, condensed and returned
    n_fresh = st["steam_consumed"]
    p = cell.pressure

    y_w_out = st["steam_out"] / (st["steam_out"] + st["h2_out_cathode"])
    t_dew = dew_point(y_w_out, p)

    def h_cathode_out(t):
        """Hot cathode-outlet stream enthalpy flow [W], including condensation of unreacted steam below dew point."""
        h = st["h2_out_cathode"] * gp.h_gas("H2", t)
        if t >= t_dew:
            h += st["steam_out"] * gp.h_gas("H2O", t)
        else:
            h += st["steam_out"] * (gp.h_gas("H2O", t_dew) - _hvap_water(t_dew) + gp.CP_LIQUID_WATER * (t - t_dew))
        return h

    def h_anode_out(t):
        return (st["o2_out_anode"] * gp.h_gas("O2", t) + st["n2_out_anode"] * gp.h_gas("N2", t))

    streams = [
        Stream("fresh water", t_mk, t_st, lambda t: n_fresh * gp.h_water_stream(t), "cold"),
        Stream("condensate", t_cd, t_st, lambda t: n_cond * gp.h_water_stream(t), "cold"),
        Stream("recycle H2", t_cd, t_st, lambda t: st["h2_recycle"] * gp.h_gas("H2", t), "cold"),
        Stream("sweep air", t_mk, t_st,
               lambda t: st["air_in"] * ((1 - Y_O2_AIR) * gp.h_gas("N2", t) + Y_O2_AIR * gp.h_gas("O2", t)), "cold"),
        Stream("cathode outlet", t_st, t_cd, h_cathode_out, "hot"),
        Stream("anode outlet", t_st, t_cd, h_anode_out, "hot"),
    ]
    q_loss = val(cfg, "balances.hotbox_loss_fraction") * ev["p_dc_W"]
    q0 = ev["q_gen_W"] - q_loss                       # heat available at stack temperature (negative = extra duty)
    dt = val(cfg, "balances.min_approach_dt")
    res = cascade(streams, dt, t_limited_k=t_hp_k, q0_w=q0)
    res.update(q_stack_w=ev["q_gen_W"], q_loss_w=q_loss, t_dew_k=t_dew,
               stream_duties_w={s.name: s.duty() for s in streams})
    return res


def soec_plant(cell, j, cfg, net_kg_day=None, v_scale=1.0):
    """Full SOEC module: Module 2 stack numbers + material balance + energy balance + whole-plant kWh/kg."""
    net = net_kg_day if net_kg_day is not None else val(cfg, "plant.capacity_net_h2")
    loss = val(cfg, "balances.h2_loss_fraction")
    gross = net / (1.0 - loss)
    ev = evaluate(cell, j, gross, v_scale)
    n_h2 = ev["h2_mol_s"]
    st = soec_streams(cell, n_h2, cfg)
    ws = water_supply(n_h2, cfg, val(cfg, "balances.steam_blowdown_fraction"))

    # ---- overall plant mass balance (kg/s) ----
    air = st["air_in"] * (Y_O2_AIR * M_O2 + (1 - Y_O2_AIR) * M_N2)
    out = {"H2 product": n_h2 * (1 - loss) * M_H2, "H2 loss": n_h2 * loss * M_H2,
           "anode vent (O2 + N2)": st["o2_out_anode"] * M_O2 + st["n2_out_anode"] * M_N2,
           "boiler blowdown": ws["blowdown_or_purge_kg_s"], "RO reject": ws["ro_reject_kg_s"]}
    inn = {"raw water": ws["raw_kg_s"], "sweep air": air}
    mass_err = abs(sum(inn.values()) - sum(out.values())) / sum(inn.values())
    elem_err = element_check(
        {"H2O": st["steam_in"], "H2": st["h2_recycle"], "O2": Y_O2_AIR * st["air_in"], "N2": (1 - Y_O2_AIR) * st["air_in"]},
        {"H2O": st["steam_out"], "H2": st["h2_out_cathode"], "O2": st["o2_out_anode"], "N2": st["n2_out_anode"]})

    # ---- energy ----
    rows = {}
    for label, t_hp in [("electric boiler (all heat electric)", None)] + \
            [(f"HP steam {p} bar", SAT_STEAM[p][0]) for p in val(cfg, "balances.hp_header_scenarios_bar")]:
        en = soec_energy(cell, ev, st, cfg, t_hp_k=t_hp)
        rows[label] = en
    m_net = net / 86400.0
    eta_rect, eta_heat = val(cfg, "balances.rectifier_eff"), val(cfg, "balances.electric_heater_eff")
    aux = val(cfg, "balances.aux_kwh_per_kg", "soec")
    base_ac_kwh_kg = ev["p_dc_W"] / eta_rect / m_net / J_PER_KWH + aux * gross / net   # AC per kg NET
    cases = {}
    for label, en in rows.items():
        e_heat_kwh = en["e_high_w"] / eta_heat / m_net / J_PER_KWH
        hp_kwh = en["q_limited_w"] / m_net / J_PER_KWH
        hp_kg_h = None
        if label.startswith("HP steam"):
            bar = int(label.split()[2])
            hp_kg_h = en["q_limited_w"] / SAT_STEAM[bar][1] * 3600.0
        sec_el = base_ac_kwh_kg + e_heat_kwh
        cases[label] = {
            "electric_heat_kwh_kg": e_heat_kwh, "hp_steam_heat_kwh_th_kg": hp_kwh, "hp_steam_kg_h": hp_kg_h,
            "system_ac_kwh_kg": sec_el, "total_energy_kwh_kg": sec_el + hp_kwh,
            "eff_lhv_electric": LHV_H2 / J_PER_KWH / sec_el, "eff_lhv_elec_plus_heat": LHV_H2 / J_PER_KWH / (sec_el + hp_kwh),
            "cooling_rejected_kw": en["q_cold_w"] / 1e3, "cascade": en}
    return {"technology": "SOEC", "net_kg_day": net, "gross_kg_day": gross, "stack": ev, "streams_mol_s": st,
            "water": ws, "mass_in_kg_s": inn, "mass_out_kg_s": out, "mass_closure_err": mass_err,
            "element_closure_err": elem_err, "base_ac_kwh_kg": base_ac_kwh_kg, "cases": cases}


# ---------------------------------------------------------------- PEM / alkaline (liquid-water electrolysers)
def liquid_plant(cell, j, cfg, tech_key, net_kg_day=None, v_scale=1.0):
    """PEM or alkaline module. Water consumed, gas production, separator humidity, cooling duty, system kWh/kg.

    PEM: H2 permeating to the anode appears in the O2 stream (explicit crossover); O2 = I/(4F).
    Alkaline: the Faradaic efficiency in the Ulleberg form represents parasitic (shunt) current, NOT gas crossover,
    so O2 = n_H2/2 and no H2 is added to the O2 stream. (Mixing these up would wrongly show >4 % H2 in O2.)
    """
    net = net_kg_day if net_kg_day is not None else val(cfg, "plant.capacity_net_h2")
    loss = val(cfg, "balances.h2_loss_fraction")
    gross = net / (1.0 - loss)
    ev = evaluate(cell, j, gross, v_scale)
    n_h2 = ev["h2_mol_s"]
    i_tot = ev["i_total_cell_A"]
    t = cell.temperature
    if cell.name == "PEM":
        n_o2 = i_tot / (4 * F)
        n_h2_cross = i_tot / (2 * F) - n_h2
        p_h2, p_o2 = cell.p_cathode, cell.p_anode
    else:
        n_o2 = 0.5 * n_h2
        n_h2_cross = 0.0
        p_h2, p_o2 = cell.p_h2, cell.p_o2
    n_h2_cross = max(n_h2_cross, 0.0)

    ps = th.water_vapour_pressure(t)
    y_w_h2, y_w_o2 = ps / p_h2, ps / p_o2
    n_w_h2 = n_h2 * y_w_h2 / (1 - y_w_h2)                         # water vapour leaving H2 separator
    n_w_o2 = (n_o2 + n_h2_cross) * y_w_o2 / (1 - y_w_o2)          # water vapour leaving O2 separator
    consumed = n_h2 + n_h2_cross                                  # each H2 made (incl. permeated) consumed one H2O
    ws = water_supply(consumed, cfg, val(cfg, "balances.demin_purge_fraction"))

    t_mk = K(val(cfg, "balances.makeup_water_temp"))
    q_feed = consumed * gp.CP_LIQUID_WATER * (t - t_mk)          # sensible heat to bring makeup water to stack T
    q_cool_stack = max(ev["q_gen_W"] - q_feed, 0.0)
    t_cd = K(val(cfg, "balances.condensate_temp"))
    q_cond = (n_w_h2 + n_w_o2) * _hvap_water(0.5 * (t + t_cd))   # latent heat removed in gas coolers (to condensate temp)
    q_gas = (n_h2 * (gp.h_gas("H2", t) - gp.h_gas("H2", t_cd)) +
             (n_o2) * (gp.h_gas("O2", t) - gp.h_gas("O2", t_cd)))
    q_cool_total = q_cool_stack + q_cond + q_gas

    eta_rect = val(cfg, "balances.rectifier_eff")
    aux = val(cfg, "balances.aux_kwh_per_kg", tech_key)
    m_net = net / 86400.0
    sec_sys = ev["p_dc_W"] / eta_rect / m_net / J_PER_KWH + aux * gross / net

    # mass closure: consumed water (+ purge etc. via supply chain) = H2 made + O2 made (both counted from the stack)
    stack_in = consumed * M_H2O
    stack_out = (n_h2 + n_h2_cross) * M_H2 + n_o2 * M_O2
    mass_err = abs(stack_in - stack_out) / stack_in
    return {"technology": cell.name, "net_kg_day": net, "gross_kg_day": gross, "stack": ev,
            "n_o2_mol_s": n_o2, "n_h2_crossover_mol_s": n_h2_cross,
            "y_h2_in_o2": n_h2_cross / (n_o2 + n_h2_cross), "y_water_in_h2_sep": y_w_h2, "y_water_in_o2_sep": y_w_o2,
            "water_vapour_h2_mol_s": n_w_h2, "water_vapour_o2_mol_s": n_w_o2, "water": ws,
            "q_stack_cooling_w": q_cool_stack, "q_gas_cooling_w": q_gas, "q_condensation_w": q_cond,
            "q_cooling_total_w": q_cool_total, "system_ac_kwh_kg": sec_sys, "mass_closure_err": mass_err,
            "eff_lhv_system": LHV_H2 / J_PER_KWH / sec_sys}
