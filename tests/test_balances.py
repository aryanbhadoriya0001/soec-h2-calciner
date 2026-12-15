import pytest
import numpy as np
from model.config import load_config, val
from model.electrolyzer import (SOECCell, PEMCell, AlkalineCell, calibrate_soec, calibrate_pem,
                                calibrate_alkaline, M_H2, M_H2O)
from model.units import a_cm2
from model import thermo as th
from model import gasprops as gp
from model.heat_integration import Stream, cascade
from model.balances import (soec_plant, liquid_plant, dew_point, _hvap_water, SAT_STEAM, element_check, K)
from model.thermo import F


@pytest.fixture(scope="module")
def cfg():
    return load_config()


@pytest.fixture(scope="module")
def soec():
    return calibrate_soec(SOECCell(), a_cm2(0.75), 1.30)


@pytest.fixture(scope="module")
def pem():
    return calibrate_pem(PEMCell(), a_cm2(2.0), 2.0)


@pytest.fixture(scope="module")
def alk():
    return calibrate_alkaline(AlkalineCell(), a_cm2(0.4), 1.78)


@pytest.fixture(scope="module")
def sp(soec, cfg):
    return soec_plant(soec, a_cm2(0.75), cfg)


# ---------- gas properties vs independent JANAF data
@pytest.mark.parametrize("t", [500, 700, 800, 1000, 1023.15, 1100])
def test_shomate_matches_janaf_reaction_enthalpy(t):
    d = gp.h_gas("H2", t) + 0.5 * gp.h_gas("O2", t) - gp.h_gas("H2O", t)
    janaf = th.dh_steam(t) - th.dh_steam(298.15)
    assert d == pytest.approx(janaf, abs=30.0)          # J/mol; agreement is ~2 J/mol


def test_steam_enthalpy_at_1000K_matches_table():
    assert gp.h_gas("H2O", 1000.0) / 1e3 == pytest.approx(26.00, abs=0.05)   # kJ/mol, NIST-JANAF H-064


def test_water_enthalpy_monotonic_across_boiling():
    ts = np.linspace(300, 1000, 300)
    h = [gp.h_water_stream(t) for t in ts]
    assert all(b > a for a, b in zip(h, h[1:]))
    jump = gp.h_water_stream(373.16) - gp.h_water_stream(373.14)
    assert jump == pytest.approx(gp.H_VAP_100C, rel=0.01)


def test_latent_heat_and_dew_point():
    assert _hvap_water(373.15) == pytest.approx(40.66e3)
    td = dew_point(0.225, 1e5)
    assert th.water_vapour_pressure(td) == pytest.approx(0.225e5, rel=1e-6)
    assert dew_point(0.225, 3e5) > td                       # pressure raises the dew point


# ---------- heat cascade: textbook hand calculations
def _lin(cp, t0):
    return lambda t: cp * (t - t0)


def test_cascade_no_utility_needed():
    hot = Stream("h", 473.15, 373.15, _lin(1.0, 0), "hot")        # 100 kW
    cold = Stream("c", 293.15, 453.15, _lin(0.5, 0), "cold")      # 80 kW
    r = cascade([hot, cold], dt_min=10.0)
    assert r["e_all_w"] == pytest.approx(0.0, abs=1e-6)
    assert r["q_cold_all_w"] == pytest.approx(20.0, rel=1e-6)


def test_cascade_hand_deficit():
    hot = Stream("h", 473.15, 373.15, _lin(1.0, 0), "hot")        # 100 kW
    cold = Stream("c", 293.15, 453.15, _lin(1.2, 0), "cold")      # 192 kW
    r = cascade([hot, cold], dt_min=10.0)
    assert r["e_all_w"] == pytest.approx(92.0, rel=1e-6)
    assert r["q_cold_all_w"] == pytest.approx(0.0, abs=1e-6)


def test_cascade_energy_closes_and_dtmin_monotonic(sp):
    en = sp["cases"]["electric boiler (all heat electric)"]["cascade"]
    d = en["stream_duties_w"]
    hot = d["cathode outlet"] + d["anode outlet"]
    cold = d["fresh water"] + d["condensate"] + d["recycle H2"] + d["sweep air"]
    assert en["q_cold_all_w"] == pytest.approx(en["e_all_w"] + (en["q_stack_w"] - en["q_loss_w"]) + hot - cold,
                                               rel=1e-6, abs=1.0)


def test_limited_utility_split(sp):
    for label, c in sp["cases"].items():
        en = c["cascade"]
        assert en["e_high_w"] <= en["e_all_w"] + 1e-6
        assert en["e_high_w"] + en["q_limited_w"] >= en["e_all_w"] - 1.0
        assert en["q_limited_w"] >= 0 and en["q_cold_w"] >= -1.0


def test_higher_approach_temperature_needs_more_heat(soec, cfg):
    cfg2 = {**cfg, "balances": {**cfg["balances"], "min_approach_dt": {"value": 50, "tag": "A"}}}
    a = soec_plant(soec, a_cm2(0.75), cfg)["cases"]["electric boiler (all heat electric)"]["cascade"]["e_all_w"]
    b = soec_plant(soec, a_cm2(0.75), cfg2)["cases"]["electric boiler (all heat electric)"]["cascade"]["e_all_w"]
    assert b > a


# ---------- SOEC material balance
def test_soec_stream_relations(sp, soec, cfg):
    st = sp["streams_mol_s"]
    n_h2 = sp["stack"]["h2_mol_s"]
    assert st["steam_in"] * soec.steam_utilisation == pytest.approx(n_h2, rel=1e-12)
    assert st["steam_in"] / (st["steam_in"] + st["h2_recycle"]) == pytest.approx(soec.y_steam_in, rel=1e-12)
    y_o2 = st["o2_out_anode"] / (st["o2_out_anode"] + st["n2_out_anode"])
    assert y_o2 == pytest.approx(val(cfg, "balances.anode_outlet_o2_fraction"), rel=1e-12)


def test_soec_mass_and_element_closure(sp):
    assert sp["mass_closure_err"] < 1e-9
    assert sp["element_closure_err"] < 1e-12


def test_element_check_detects_error():
    assert element_check({"H2O": 1.0}, {"H2": 1.0, "O2": 0.5}) < 1e-12
    assert element_check({"H2O": 1.0}, {"H2": 1.0, "O2": 0.4}) > 0.05


def test_soec_water_chain(sp):
    w = sp["water"]
    gross_kg_s = sp["gross_kg_day"] / 86400.0
    assert w["theoretical_kg_s"] / gross_kg_s == pytest.approx(M_H2O / M_H2, rel=1e-6)
    assert w["raw_kg_s"] > w["demin_kg_s"] > w["theoretical_kg_s"]


def test_soec_stack_energy_identity(sp, soec):
    ev = sp["stack"]
    assert ev["q_gen_W"] == pytest.approx(ev["p_dc_W"] - th.dh_steam(soec.temperature) * ev["h2_mol_s"], rel=1e-9)


def test_net_h2_matches_basis(sp, cfg):
    prod = sp["mass_out_kg_s"]["H2 product"] * 86400.0
    assert prod == pytest.approx(val(cfg, "plant.capacity_net_h2"), rel=1e-9)


# ---------- SOEC energy: reasonableness and the key insight
def test_soec_heat_is_hidden_outside_stack(sp):
    ebl = sp["cases"]["electric boiler (all heat electric)"]
    assert 5.0 < ebl["electric_heat_kwh_kg"] < 10.0               # literature: about +8 kWh/kg (ISPT)
    assert 43.0 < ebl["system_ac_kwh_kg"] < 52.0                  # literature: about 48 all-electric
    for c in sp["cases"].values():
        assert 0 < c["eff_lhv_electric"] < 1 and 0 < c["eff_lhv_elec_plus_heat"] < 1
        assert c["eff_lhv_elec_plus_heat"] <= c["eff_lhv_electric"] + 1e-12


def test_hp_steam_case_cuts_electricity(sp):
    ebl = sp["cases"]["electric boiler (all heat electric)"]["system_ac_kwh_kg"]
    for label, c in sp["cases"].items():
        if label.startswith("HP steam"):
            assert c["system_ac_kwh_kg"] < ebl
            assert c["hp_steam_kg_h"] > 0


def test_total_energy_about_equal_either_heat_source(sp):
    ebl = sp["cases"]["electric boiler (all heat electric)"]["total_energy_kwh_kg"]
    hp = sp["cases"]["HP steam 20 bar"]["total_energy_kwh_kg"]
    assert hp == pytest.approx(ebl, rel=0.03)


def test_saturated_steam_table_sanity():
    ps = sorted(SAT_STEAM)
    assert all(SAT_STEAM[a][0] < SAT_STEAM[b][0] for a, b in zip(ps, ps[1:]))
    assert all(SAT_STEAM[a][1] > SAT_STEAM[b][1] for a, b in zip(ps, ps[1:]))


def test_modular_scaling(soec, cfg):
    a = soec_plant(soec, a_cm2(0.75), cfg, net_kg_day=2000.0)
    b = soec_plant(soec, a_cm2(0.75), cfg, net_kg_day=10000.0)
    assert b["stack"]["p_dc_W"] / a["stack"]["p_dc_W"] == pytest.approx(5.0, rel=1e-9)
    assert b["water"]["raw_kg_s"] / a["water"]["raw_kg_s"] == pytest.approx(5.0, rel=1e-9)
    ea = a["cases"]["HP steam 20 bar"]["cascade"]["q_limited_w"]
    eb = b["cases"]["HP steam 20 bar"]["cascade"]["q_limited_w"]
    assert eb / ea == pytest.approx(5.0, rel=1e-3)
    assert b["base_ac_kwh_kg"] == pytest.approx(a["base_ac_kwh_kg"], rel=1e-9)


# ---------- PEM and alkaline
def test_liquid_mass_closure_and_water(pem, alk, cfg):
    for cell, j, key in ((pem, 2.0, "pem"), (alk, 0.4, "alkaline")):
        r = liquid_plant(cell, a_cm2(j), cfg, key)
        assert r["mass_closure_err"] < 1e-12
        assert r["water"]["theoretical_kg_s"] * 86400 / r["gross_kg_day"] == pytest.approx(M_H2O / M_H2, rel=0.03)
        assert r["eff_lhv_system"] < 1.0


def test_separator_humidity_is_vapour_pressure_ratio(pem, cfg):
    r = liquid_plant(pem, a_cm2(2.0), cfg, "pem")
    ps = th.water_vapour_pressure(pem.temperature)
    assert r["y_water_in_h2_sep"] == pytest.approx(ps / pem.p_cathode, rel=1e-9)
    assert r["y_water_in_o2_sep"] == pytest.approx(ps / pem.p_anode, rel=1e-9)
    assert r["y_water_in_o2_sep"] > 10 * r["y_water_in_h2_sep"]      # atmospheric O2 side carries far more vapour


def test_pem_hydrogen_in_oxygen_below_lel(pem, alk, cfg):
    r = liquid_plant(pem, a_cm2(2.0), cfg, "pem")
    assert 0 < r["y_h2_in_o2"] < 0.04                                 # LEL of H2 in O2/air is about 4 mol%
    r2 = liquid_plant(alk, a_cm2(0.4), cfg, "alkaline")
    assert r2["y_h2_in_o2"] == 0.0                                    # parasitic current is not gas crossover


def test_cooling_duty_exceeds_stack_heat_minus_feed(pem, alk, cfg):
    for cell, j, key in ((pem, 2.0, "pem"), (alk, 0.4, "alkaline")):
        r = liquid_plant(cell, a_cm2(j), cfg, key)
        assert r["q_cooling_total_w"] >= r["q_stack_cooling_w"] > 0


def test_ranking_system_energy(sp, pem, alk, cfg):
    s = sp["cases"]["electric boiler (all heat electric)"]["system_ac_kwh_kg"]
    p = liquid_plant(pem, a_cm2(2.0), cfg, "pem")["system_ac_kwh_kg"]
    a = liquid_plant(alk, a_cm2(0.4), cfg, "alkaline")["system_ac_kwh_kg"]
    assert s < a < p


# ---------- config discipline
def test_open_parameter_raises(cfg):
    with pytest.raises(ValueError):
        val(cfg, "product.delivery_pressure")
    with pytest.raises(KeyError):
        val(cfg, "balances.does_not_exist")
