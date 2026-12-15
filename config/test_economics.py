import copy
import math
import pytest
from model.config import load_config, val
from model import economics as ec
import flowsheet.build_module4 as b4


@pytest.fixture(scope="module")
def cfg():
    return load_config()


@pytest.fixture(scope="module")
def r4(cfg):
    return b4.build(cfg)


def _case(r4, cfg, name):
    comp = r4["comparison"]
    row = comp[(comp["storage_bar"] == val(cfg, "sizing.storage_pressure_headline_bar")) & (comp["technology"] == name)].iloc[0]
    return dict(row)


def test_capex_hand_calculation_pem(r4, cfg):
    case = _case(r4, cfg, "PEM")
    cx = ec.capex(case, r4, cfg)
    fx = 85.0
    kw = case["system_ac_kwh_kg"] * 2000 / 24.0
    elec = 1000 * kw * fx
    assert cx["electrolyser_uninstalled"] == pytest.approx(elec, rel=1e-9)
    direct = (elec + cx["compression_uninstalled"] + cx["storage_uninstalled"] + 0.10 * elec) * 1.4
    total = direct * 1.15 * 1.20
    assert cx["total_capex"] == pytest.approx(total, rel=1e-9)
    assert cx["stack_replacement_cost"] == pytest.approx(450 * kw * fx, rel=1e-9)


def test_storage_steel_mass_matches_geometry(r4, cfg):
    cx = ec.capex(_case(r4, cfg, "PEM"), r4, cfg)
    tk = r4["tank"]
    shell = math.pi * tk["diameter_m"] * tk["length_m"] * tk["wall_thickness_mm"] / 1e3 * 7850
    assert cx["storage_steel_kg"] == pytest.approx(shell * 1.15, rel=1e-9)
    assert 20e3 < cx["storage_steel_kg"] < 80e3          # Module 4 vessel: tens of tonnes


def test_replacement_years_hand():
    # 6000 h/y, 20000 h life: cumulative 18000 (y3) -> 24000 (y4) crosses 20000; 42000 (y7) crosses 40000 ...
    assert ec.replacement_years(6000, 20000, 25)[:3] == [4, 7, 10]
    assert len(ec.replacement_years(6000, 20000, 25)) == 7
    assert ec.replacement_years(6000, 60000, 25) == [10, 20]
    assert ec.replacement_years(6000, 1e9, 25) == []
    with pytest.raises(ValueError):
        ec.replacement_years(0, 20000, 25)


def test_degradation_factor_hand():
    f = ec.annual_energy_factors(6000, 20000, 25, 6.4, 1.30)
    assert f[0] == pytest.approx(1 + 6.4e-3 * 3.0 / 1.30, rel=1e-12)          # mid-year 3000 h
    assert f[1] == pytest.approx(1 + 6.4e-3 * 9.0 / 1.30, rel=1e-12)
    assert f[4] == pytest.approx(f[0], rel=1e-12)                              # year 5: replaced at end of year 4
    assert max(f) < 1.20                                                         # voltage rise stays physically plausible


def test_components_sum_to_total_and_delivered(r4, cfg):
    res = ec.lcoh(_case(r4, cfg, "Alkaline"), r4, cfg)
    assert sum(res["components_inr_per_kg"].values()) == pytest.approx(res["lcoh_plant_gate_inr_per_kg"], rel=1e-12)
    assert res["lcoh_delivered_inr_per_kg"] == res["lcoh_plant_gate_inr_per_kg"] + val(cfg, "economics.delivery_cost_inr_per_kg")
    assert res["lcoh_plant_gate_usd_per_kg"] == pytest.approx(res["lcoh_plant_gate_inr_per_kg"] / 85.0)
    assert res["inr_per_gj_lhv"] == pytest.approx(res["lcoh_plant_gate_inr_per_kg"] / 0.120, rel=1e-12)


def test_zero_discount_no_degradation_equals_simple_average(r4, cfg):
    """r = 0, no degradation: LCOH = (CAPEX + N x annual opex + replacements x stack cost) / (N x kg per year)."""
    c2 = copy.deepcopy(cfg)
    c2["economics"]["degradation_mv_per_kh"]["alkaline"] = 0.0
    case = _case(r4, c2, "Alkaline")
    res = ec.lcoh(case, r4, c2, discount_rate=0.0)
    cx = res["capex"]
    n, kg = 25, 2000 / 24.0 * 6000
    e = case["system_ac_kwh_kg"] + case["compression_kwh_kg"]
    opex = (kg * e * 4.0 + 0.03 * cx["total_capex"] + 6 * 1e6
            + kg * r4["s"]["water"]["raw_kg_s"] / r4["net_kg_s"] / 1000.0 * 40)
    total = cx["total_capex"] + n * opex + len(ec.replacement_years(6000, 60000, 25)) * cx["stack_replacement_cost"]
    assert res["lcoh_plant_gate_inr_per_kg"] == pytest.approx(total / (n * kg), rel=1e-9)


def test_electricity_sensitivity_slope_is_energy_per_kg(r4, cfg):
    case = _case(r4, cfg, "SOEC, HP steam 10 bar")
    a = ec.lcoh(case, r4, cfg, electricity_price=4.0)
    b = ec.lcoh(case, r4, cfg, electricity_price=5.0)
    slope = b["lcoh_plant_gate_inr_per_kg"] - a["lcoh_plant_gate_inr_per_kg"]
    assert a["energy_year1_kwh_kg"] <= slope <= a["energy_lifetime_avg_kwh_kg"] + 1e-9   # PV-weighted average sits between year 1 and the lifetime mean


def test_energy_above_thermodynamic_minimum(r4, cfg):
    for name in ("SOEC, HP steam 10 bar", "SOEC, electric boiler", "PEM", "Alkaline"):
        res = ec.lcoh(_case(r4, cfg, name), r4, cfg)
        assert res["energy_year1_kwh_kg"] > 120.0 / 3.6 / 1.0 * 0.6                        # sanity floor 20 kWh/kg
        assert res["energy_lifetime_avg_kwh_kg"] >= res["energy_year1_kwh_kg"]


def test_capex_multiplier_raises_cost_but_not_energy(r4, cfg):
    case = _case(r4, cfg, "PEM")
    base = ec.lcoh(case, r4, cfg)
    big = ec.lcoh(case, r4, cfg, capex_multiplier=2.0)
    assert big["components_inr_per_kg"]["capex"] == pytest.approx(2 * base["components_inr_per_kg"]["capex"], rel=1e-12)
    assert big["components_inr_per_kg"]["electricity"] == pytest.approx(base["components_inr_per_kg"]["electricity"], rel=1e-12)


def test_input_validation(r4, cfg):
    case = _case(r4, cfg, "PEM")
    with pytest.raises(ValueError):
        ec.lcoh(case, r4, cfg, electricity_price=-1.0)
    with pytest.raises(ValueError):
        ec.lcoh(case, r4, cfg, discount_rate=-0.01)
    c2 = copy.deepcopy(cfg)
    c2["economics"]["steam_price_inr_per_gj"]["value"] = None
    with pytest.raises(ValueError):
        ec.lcoh(case, r4, c2)


def test_summary_table_has_four_cases(r4, cfg):
    t = ec.summary_table(r4, cfg)
    assert len(t) == 4 and (t["lcoh_gate_inr_kg"] > 0).all()
