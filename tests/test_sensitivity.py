import copy
import pytest
from model.config import load_config, val
from model import economics as ec
from model import sensitivity as sens
import flowsheet.build_module4 as b4


@pytest.fixture(scope="module")
def cfg():
    return load_config()


@pytest.fixture(scope="module")
def r4(cfg):
    return b4.build(cfg)


def case(r4, cfg, name):
    comp = r4["comparison"]
    return dict(comp[(comp["storage_bar"] == 40) & (comp["technology"] == name)].iloc[0])


SOEC, ALK = "SOEC, HP steam 10 bar", "Alkaline"


def test_set_lever_does_not_mutate_inputs(r4, cfg):
    c0, k0 = copy.deepcopy(cfg), dict(case(r4, cfg, SOEC))
    k = dict(k0)
    for name in sens.LEVERS:
        sens.set_lever(cfg, k, "soec", name, 1.5)
    assert cfg == c0 and k == k0


def test_base_values_reproduce_base_lcoh(r4, cfg):
    k = case(r4, cfg, SOEC)
    base = sens.lcoh_at(k, r4, cfg)
    same = {"electricity_price_inr_per_kwh": 4.0, "sec_multiplier": 1.0, "electrolyser_capex_multiplier": 1.0,
            "stack_life_multiplier": 1.0, "discount_rate_real": 0.10, "full_load_hours": 6000,
            "steam_price_inr_per_gj": 800, "installation_factor": 1.4, "om_fraction_of_capex": 0.03}
    assert set(same) == set(sens.LEVERS)
    for name, x in same.items():
        assert sens.lcoh_at(k, r4, cfg, name, x) == pytest.approx(base, rel=1e-12), name


def test_unknown_lever_raises(r4, cfg):
    with pytest.raises(KeyError):
        sens.lcoh_at(case(r4, cfg, SOEC), r4, cfg, "nonsense", 1.0)


def test_electricity_swing_matches_energy_times_price_change(r4, cfg):
    k = case(r4, cfg, ALK)
    res = ec.lcoh(k, r4, cfg)
    dp = 6.0 - 2.5
    d = sens.lcoh_at(k, r4, cfg, "electricity_price_inr_per_kwh", 6.0) - sens.lcoh_at(k, r4, cfg, "electricity_price_inr_per_kwh", 2.5)
    assert res["energy_year1_kwh_kg"] * dp <= d <= res["energy_lifetime_avg_kwh_kg"] * dp + 1e-9


def test_capex_multiplier_is_linear(r4, cfg):
    k = case(r4, cfg, SOEC)
    lo, mid, hi = (sens.lcoh_at(k, r4, cfg, "electrolyser_capex_multiplier", m) for m in (0.7, 1.0, 1.3))
    assert mid == pytest.approx(0.5 * (lo + hi), rel=1e-9)
    assert lo < mid < hi


def test_directions_of_levers(r4, cfg):
    k = case(r4, cfg, SOEC)
    f = lambda n, x: sens.lcoh_at(k, r4, cfg, n, x)
    assert f("discount_rate_real", 0.06) < f("discount_rate_real", 0.14)
    assert f("stack_life_multiplier", 2.0) < f("stack_life_multiplier", 0.5)
    assert f("sec_multiplier", 0.95) < f("sec_multiplier", 1.10)
    assert f("installation_factor", 1.2) < f("installation_factor", 2.0)
    assert f("steam_price_inr_per_gj", 0) < f("steam_price_inr_per_gj", 1600)


def test_hours_sweep_monotonic_and_bounded(r4, cfg):
    d = sens.hours_sweep(case(r4, cfg, ALK), r4, cfg)
    assert d["lcoh_inr_kg"].is_monotonic_decreasing
    assert d["full_load_hours"].max() <= 8760
    with pytest.raises(ValueError):
        sens.lcoh_at(case(r4, cfg, ALK), r4, cfg, "full_load_hours", 9000)


def test_tornado_structure(r4, cfg):
    t = sens.tornado(case(r4, cfg, SOEC), r4, cfg)
    assert t["swing"].is_monotonic_decreasing
    assert (t["swing"] == (t["lcoh_at_high"] - t["lcoh_at_low"]).abs()).all()
    assert "HP steam price" in set(t["lever"])
    assert "HP steam price" not in set(sens.tornado(case(r4, cfg, ALK), r4, cfg)["lever"])
    assert len(t) == 9


def test_capital_dominates_soec_energy_dominates_alkaline(r4, cfg):
    """Finding, as a regression test: the capital-related levers outrank electricity for the SOEC but not for alkaline."""
    ts = sens.tornado(case(r4, cfg, SOEC), r4, cfg).set_index("key")["swing"]
    ta = sens.tornado(case(r4, cfg, ALK), r4, cfg).set_index("key")["swing"]
    assert ts["electrolyser_capex_multiplier"] > ts["electricity_price_inr_per_kwh"]
    assert ta["electricity_price_inr_per_kwh"] > ta["electrolyser_capex_multiplier"]


def test_map_breakeven_near_500_usd(r4, cfg):
    m = sens.soec_vs_alkaline_map(case(r4, cfg, SOEC), case(r4, cfg, ALK), r4, cfg)
    row = m[(m["soec_usd_per_kw"] == 500) & (m["electricity_inr_per_kwh"] == 4.0)].iloc[0]
    assert abs(row["soec_minus_alkaline"]) < 10.0                    # Module 5 break-even about 500 USD/kW at 4 INR/kWh
    col = m[m["electricity_inr_per_kwh"] == 4.0].sort_values("soec_usd_per_kw")["soec_minus_alkaline"]
    assert col.is_monotonic_increasing
    # base corner equals Module 5 numbers
    base = m[(m["soec_usd_per_kw"] == 2500) & (m["electricity_inr_per_kwh"] == 4.0)].iloc[0]
    assert base["lcoh_soec"] == pytest.approx(ec.lcoh(case(r4, cfg, SOEC), r4, cfg)["lcoh_plant_gate_inr_per_kg"], rel=1e-12)


def test_reduction_path(r4, cfg):
    p = sens.reduction_path(case(r4, cfg, SOEC), case(r4, cfg, ALK), r4, cfg)
    base = ec.lcoh(case(r4, cfg, SOEC), r4, cfg)["lcoh_plant_gate_inr_per_kg"]
    assert p["lcoh_soec_hp_steam"].iloc[0] == pytest.approx(base, rel=1e-12)
    assert p["lcoh_soec_hp_steam"].is_monotonic_decreasing
    # SOEC-only levers do not move the alkaline reference
    assert p["lcoh_alkaline_same_hours_and_power"].iloc[1] == p["lcoh_alkaline_same_hours_and_power"].iloc[0]
    assert p["lcoh_alkaline_same_hours_and_power"].iloc[2] == p["lcoh_alkaline_same_hours_and_power"].iloc[0]
    h = sens.lcoh_at(case(r4, cfg, ALK), r4, cfg, "full_load_hours", 8000)
    assert p["lcoh_alkaline_same_hours_and_power"].iloc[3] == pytest.approx(h, rel=1e-12)
