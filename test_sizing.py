import copy
import math
import pytest
from model.config import load_config, val
from model import sizing as sz
from model.sizing import R
from model.balances import M_H2O
import flowsheet.build_module4 as b4

BAR = 1e5


@pytest.fixture(scope="module")
def cfg():
    return load_config()


@pytest.fixture(scope="module")
def r(cfg):
    return b4.build(cfg)


# ---------- building blocks, hand calculations
def test_lmtd_hand_and_cross():
    assert sz.lmtd(50, 20) == pytest.approx(30 / math.log(2.5), rel=1e-12)
    assert sz.lmtd(30, 30) == 30
    with pytest.raises(ValueError):
        sz.lmtd(10, -5)


def test_pipe_size_hand_and_pressure_scaling():
    d, dn = sz.pipe_size(0.5, 20.0)
    assert d == pytest.approx(math.sqrt(4 * 0.5 / (math.pi * 20.0)), rel=1e-12)
    assert dn / 1000 >= d and sz.STD_DN[sz.STD_DN.index(dn) - 1] / 1000 < d
    d10, _ = sz.pipe_size(0.05, 20.0)                        # 10x pressure = 1/10 volume flow
    assert d10 == pytest.approx(d / math.sqrt(10), rel=1e-12)


def test_separator_souders_brown_hand(cfg):
    out = sz.separator(0.42, 0.14, 1e-4, cfg)
    v = 0.07 * math.sqrt((990.0 - 0.14) / 0.14)
    assert out["v_max_m_s"] == pytest.approx(v, rel=1e-12)
    assert out["diameter_m"] == pytest.approx(max(math.sqrt(4 * 0.42 / (math.pi * v)), 0.3), rel=1e-12)
    big = sz.separator(4.2, 0.14, 1e-4, cfg)
    assert big["diameter_m"] > out["diameter_m"]


def test_compressor_hand_single_stage(cfg):
    g, eta = 1.41, 0.75
    c = sz.compressor(1.0, 1e5, 3e5, 313.15, cfg)
    assert c["stages"] == 1
    w = g / (g - 1) * R * 313.15 * (3 ** ((g - 1) / g) - 1) / eta
    assert c["shaft_w"] == pytest.approx(w, rel=1e-12)
    assert c["electric_w"] == pytest.approx(w / 0.95, rel=1e-12)


def test_compressor_limits(cfg):
    assert sz.compressor(5.0, 30e5, 20e5, 343.15, cfg)["electric_w"] == 0.0         # letdown, no compression
    n_mol = (1.0 / 2.016e-3) / 3600.0                                               # mol/s for a flow of 1 kg/h of H2
    c = sz.compressor(n_mol, 0.9e5, 10e5, 313.15, cfg)
    kwh_kg = c["shaft_w"] / (1 / 3600) / 3.6e6                                      # per kg (flow is 1 kg/h)
    assert 0.9 < kwh_kg < 1.8
    iso = R * 313.15 * math.log(10 / 0.9) / 2.016e-3 / 3.6e6                        # isothermal lower bound
    assert kwh_kg > iso
    assert c["stage_ratio"] <= val(cfg, "sizing.compressor.max_stage_ratio") + 1e-9
    big = sz.compressor(n_mol, 0.9e5, 100e5, 313.15, cfg)
    assert big["shaft_w"] > c["shaft_w"]
    one_stage = sz.compressor(n_mol, 1e5, 9e5, 313.15, cfg)
    g = 1.41
    adiabatic_1 = g / (g - 1) * n_mol * R * 313.15 * (9 ** ((g - 1) / g) - 1) / 0.75
    assert one_stage["shaft_w"] < adiabatic_1                                         # intercooling saves work


def test_dryer_scales_inverse_with_pressure(cfg):
    d10 = sz.dryer(11.5, 10 * BAR, cfg)
    d40 = sz.dryer(11.5, 40 * BAR, cfg)
    assert d10["water_kg_h"] / d40["water_kg_h"] == pytest.approx(4.0, rel=0.02)
    assert d40["adsorbent_kg_per_bed"] == pytest.approx(
        d40["water_kg_h"] * val(cfg, "sizing.dryer.cycle_h") / val(cfg, "sizing.dryer.working_capacity_kg_per_kg"), rel=1e-9)
    with pytest.raises(ValueError):
        sz.dryer(1.0, 0.05 * BAR, cfg)


def test_h2_density_real_gas(cfg):
    t = 313.15
    ideal = lambda p: p * 2.016e-3 / (R * t)
    assert sz.h2_density(1e5, t, cfg) == pytest.approx(ideal(1e5), rel=2e-3)
    assert 6.5 < sz.h2_density(100 * BAR, t, cfg) < 8.0 and sz.h2_density(100 * BAR, t, cfg) < ideal(100 * BAR)


def test_storage_hand_wall_and_trends(cfg):
    st = sz.storage(125.0, 40 * BAR, 10 * BAR, cfg)
    d = st["diameter_m"]
    pdes = 1.10 * 40 * BAR
    t = pdes * d / (2 * 138e6 * 0.85 - 1.2 * pdes) + 1.5e-3
    assert st["wall_thickness_mm"] == pytest.approx(t * 1e3, rel=1e-9)
    assert st["volume_m3"] == pytest.approx(125.0 / (sz.h2_density(40 * BAR, 313.15, cfg) - sz.h2_density(10 * BAR, 313.15, cfg)) * 1.10, rel=1e-9)
    assert sz.storage(250.0, 40 * BAR, 10 * BAR, cfg)["volume_m3"] == pytest.approx(2 * st["volume_m3"], rel=1e-9)
    assert sz.storage(125.0, 100 * BAR, 10 * BAR, cfg)["volume_m3"] < st["volume_m3"]
    with pytest.raises(ValueError):
        sz.storage(125.0, 8 * BAR, 10 * BAR, cfg)


def test_steam_heater_scaling_and_guard(cfg):
    a = sz.steam_heater(500e3, 453.03, 11.5, 3.8, 298.15, 313.15, cfg)
    b = sz.steam_heater(1000e3, 453.03, 11.5, 3.8, 298.15, 313.15, cfg)
    assert b["area_m2"] > a["area_m2"]
    assert a["preheat_duty_w"] + a["boiling_duty_w"] == pytest.approx(500e3, rel=1e-9)
    with pytest.raises(ValueError):
        sz.steam_heater(500e3, 376.0, 11.5, 3.8, 298.15, 313.15, cfg)


def test_water_treatment_hand(cfg):
    w = sz.water_treatment(0.28, 0.21, cfg)
    assert w["ro_area_m2"] == pytest.approx(0.21 * 3600 / 0.997 / 20.0, rel=1e-9)
    assert w["demin_tank_m3"] == pytest.approx(0.21 * 3600 / 997.0 * 4, rel=1e-9)


# ---------- the assembled SOEC module
def test_stack_layout_consistent(r, cfg):
    lay = r["lay"]
    assert lay["area_installed_m2"] >= lay["area_required_m2"] * (1 + val(cfg, "sizing.margins.stack_area")) - 1e-9
    assert lay["n_stacks"] * val(cfg, "sizing.stack_layout.cells_per_stack") == lay["n_cells"]
    assert lay["n_hotboxes"] * val(cfg, "sizing.stack_layout.stacks_per_hotbox") >= lay["n_stacks"]
    assert lay["stack_voltage_v"] == pytest.approx(100 * r["s"]["stack"]["v_cell"], rel=1e-9)
    assert lay["operating_j_at_full_load_a_cm2"] < 0.75          # margin lets the stack run below the design current density
    assert r["rect_w"] > r["s"]["stack"]["p_dc_W"]


def test_stream_table_closes(r):
    t = b4.stream_table(r).set_index("stream")
    assert t.loc[5, "H2O_mol_s"] == pytest.approx(t.loc[6, "H2O_mol_s"] + t.loc[7, "H2O_mol_s"], rel=1e-9)
    assert t.loc[5, "H2_mol_s"] == pytest.approx(t.loc[6, "H2_mol_s"], rel=1e-12)
    assert t.loc[6, "H2_mol_s"] == pytest.approx(t.loc[4, "H2_mol_s"] + t.loc[8, "H2_mol_s"], rel=1e-9)
    assert t.loc[9, "H2_mol_s"] == pytest.approx(t.loc[10, "H2_mol_s"] + t.loc[14, "H2_mol_s"], rel=1e-9)
    assert t.loc[10, "total_kg_h"] == pytest.approx(r["s"]["net_kg_day"] / 24.0, rel=1e-9)
    assert t.loc[12, "total_kg_h"] + 0 > 0 and t.loc[13, "O2_mol_s"] == pytest.approx(r["s"]["streams_mol_s"]["o2_out_anode"])


def test_condensate_recovery_closes(r):
    st = r["s"]["streams_mol_s"]
    recycle_vapour = st["h2_recycle"] * r["y_w"] / (1 - r["y_w"])
    product_vapour = (st["h2_out_cathode"] - st["h2_recycle"]) * r["y_w"] / (1 - r["y_w"])
    assert r["n_condensed"] + recycle_vapour + product_vapour == pytest.approx(st["steam_out"], rel=1e-9)


def test_equipment_list_complete_and_unique(r):
    eq = b4.equipment_list(r)
    assert eq["tag"].is_unique and len(eq) >= 16
    assert {"R-101", "C-101", "TK-102", "D-101", "E-101"} <= set(eq["tag"])


def test_heat_exchanger_duties_tie_to_module3(r):
    case = r["s"]["cases"]["HP steam 10 bar"]["cascade"]
    assert r["boiler"]["duty_w"] == pytest.approx(case["q_limited_w"], rel=1e-9)
    assert r["trim_w"] > case["e_high_w"]
    assert r["q_rec"] > 0
    assert r["cw"]["flow_kg_s"] * 4180.0 * 10.0 == pytest.approx(r["cooler"]["duty_w"] + r["comp"]["cooling_w"], rel=1e-9)


def test_compression_comparison_trends(r):
    c = r["comparison"]
    for p, g in c.groupby("storage_bar"):
        soec = g[g.technology.str.contains("HP steam")].iloc[0]
        pem = g[g.technology == "PEM"].iloc[0]
        alk = g[g.technology == "Alkaline"].iloc[0]
        assert soec.compression_kwh_kg > pem.compression_kwh_kg      # SOEC starts at 1 bar, PEM at 30 bar
        assert soec.total_electric_kwh_kg < alk.total_electric_kwh_kg < pem.total_electric_kwh_kg
        assert 0 < soec.eff_lhv_elec < 1
    v = c.groupby("storage_bar").storage_volume_m3.first()
    assert v.is_monotonic_decreasing                                  # higher storage pressure, smaller vessel
    comp = c[c.technology == "PEM"].set_index("storage_bar").compression_kwh_kg
    assert comp.is_monotonic_increasing


def test_aux_bottom_up_vs_assumption(r, cfg):
    kwh_kg = r["aux_w"] / r["net_kg_s"] / 3.6e6
    assert 0.2 < kwh_kg < val(cfg, "balances.aux_kwh_per_kg", "soec")   # the Module 3 assumption was conservative


def test_hot_lines_shrink_with_pressure(r):
    ll = r["line_list"]
    hot = ll[ll.line.str.contains("hot|Steam to stack|Sweep air")]
    assert (hot.DN_if_10bar_stack_mm < hot.DN_mm).all()
    assert (ll.velocity_m_s > 0).all() and (ll.DN_mm * 1e-3 >= ll.d_required_mm * 1e-3 - 1e-12).all()


def test_modular_scaling_of_sizing(cfg):
    big = copy.deepcopy(cfg)
    big["plant"]["capacity_net_h2"]["value"] = 10000
    a, b = b4.build(cfg), b4.build(big)
    assert b["comp"]["electric_w"] / a["comp"]["electric_w"] == pytest.approx(5.0, rel=1e-9)
    assert b["tank"]["volume_m3"] / a["tank"]["volume_m3"] == pytest.approx(5.0, rel=1e-9)
    assert b["lay"]["area_required_m2"] / a["lay"]["area_required_m2"] == pytest.approx(5.0, rel=1e-9)
    assert b["lay"]["n_stacks"] / a["lay"]["n_stacks"] == pytest.approx(5.0, rel=0.03)
