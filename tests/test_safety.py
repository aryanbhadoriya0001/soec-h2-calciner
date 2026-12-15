import math
import pytest
from model.config import load_config, val
from model import safety as sf
import flowsheet.build_module4 as b4


@pytest.fixture(scope="module")
def cfg():
    return load_config()


@pytest.fixture(scope="module")
def r4(cfg):
    return b4.build(cfg)


def test_choked_flow_hand_calculation():
    # ideal gas, Z=1: W = Cd A P sqrt(g M/(R T) (2/(g+1))^((g+1)/(g-1)))
    g, t, p, d = 1.41, 300.0, 4.0e6, 3e-3
    a = math.pi * d * d / 4
    expect = 0.62 * a * p * math.sqrt(g * sf.M_H2 / (sf.R * t) * (2 / (g + 1)) ** ((g + 1) / (g - 1)))
    assert sf.leak_mass_flow(p, t, d, 0.62, g, 0.0) == pytest.approx(expect, rel=1e-12)


def test_leak_scales_with_area_and_pressure():
    a = sf.leak_mass_flow(4e6, 300, 1e-3, 0.62, 1.41, 15.84e-6)
    assert sf.leak_mass_flow(4e6, 300, 2e-3, 0.62, 1.41, 15.84e-6) == pytest.approx(4 * a, rel=1e-12)
    assert sf.leak_mass_flow(8e6, 300, 1e-3, 0.62, 1.41, 0.0) > a


def test_not_choked_raises():
    with pytest.raises(ValueError):
        sf.leak_mass_flow(1.5e5, 300, 1e-3, 0.62, 1.41, 0.0)


def test_relief_area_round_trip():
    g, t, b = 1.41, 300.0, 15.84e-6
    w = sf.leak_mass_flow(4.84e6, t, 5e-3, 0.975, g, b)
    area = sf.relief_area_m2(w, 4.84e6, t, 0.975, g, b)
    assert area == pytest.approx(math.pi * 25e-6 / 4, rel=1e-9)


def test_dilution_air_hand_calculation():
    w, t, x = 0.001, 300.0, 0.01
    q_h2 = w * sf.R * t / (101325 * sf.M_H2)
    assert sf.dilution_air_m3_s(w, t, x) == pytest.approx(q_h2 * 99.0, rel=1e-12)


def test_pem_crossover_limits():
    assert sf.pem_h2_in_o2(1.0, 5.784, 0.0289) == pytest.approx(0.0289 / (5.784 + 0.0289), rel=1e-12)
    lo = sf.pem_min_load(0.01, 5.784, 0.0289)
    assert sf.pem_h2_in_o2(lo, 5.784, 0.0289) == pytest.approx(0.01, rel=1e-9)
    with pytest.raises(ValueError):
        sf.pem_h2_in_o2(0.0, 5.784, 0.0289)


def test_pem_table_monotonic_and_trip_flag(cfg, r4):
    df, s = sf.pem_crossover_table(r4, cfg)
    assert df["h2_in_o2_vol_pct"].is_monotonic_decreasing
    assert df.iloc[0]["above_trip"] and not df.iloc[-1]["above_alarm"]
    assert 0 < s["min_load_for_trip_level"] < s["min_load_for_alarm_level"] < 1


def test_leak_table_and_relief(cfg, r4):
    t = sf.leak_table(r4, cfg)
    assert list(t["hole_mm"]) == [1, 3, 10]
    assert t["release_kg_s"].is_monotonic_increasing
    rc = sf.relief_case(r4, cfg)
    assert rc["relieving_pressure_bar"] == pytest.approx(48.4)
    assert rc["required_area_mm2"] < rc["smallest_standard_orifice_mm2"]


def test_inventory_vs_seveso(cfg, r4):
    inv = sf.inventory(r4, cfg)
    assert inv["full_inventory_kg"] > inv["usable_inventory_kg"]
    assert inv["single_module_fraction_of_lower_tier"] < 1 < inv["scale_total_fraction_of_lower_tier"]


def test_hazop_valid_and_complete(cfg):
    df = sf.load_hazop(cfg)
    assert len(df) == 37 and df["id"].is_unique
    assert set(df["node"]) == {f"N{i}" for i in range(1, 12)}
    assert df["risk"].eq(df["severity"] * df["likelihood"]).all()
    assert set(df["band"]) <= {"low", "medium", "high"}
    assert df.loc[df["id"] == "H-17", "band"].iloc[0] == "high"


def test_hazop_rejects_bad_row(tmp_path):
    p = tmp_path / "h.yaml"
    p.write_text("nodes: [{id: N1, name: x}]\nrows: [{id: a, node: N1, guideword: g, deviation: d, causes: c, consequences: q, safeguards: s, actions: a, severity: 9, likelihood: 2}]\n")
    with pytest.raises(ValueError):
        sf.load_hazop(path=p)
