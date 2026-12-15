import copy
import pytest
from model.config import load_config, val
from model import carbon
import flowsheet.build_module4 as b4


@pytest.fixture(scope="module")
def cfg():
    return load_config()


@pytest.fixture(scope="module")
def r4(cfg):
    return b4.build(cfg)


def _case(r4, cfg, name):
    comp = r4["comparison"]
    return dict(comp[(comp["storage_bar"] == val(cfg, "sizing.storage_pressure_headline_bar")) & (comp["technology"] == name)].iloc[0])


def test_heat_factor_hand_calculation(cfg):
    # natural gas: 56.1 kg/GJ x 3.6e-3 GJ/kWh / 0.90 = 0.22440 kg/kWh_th
    assert carbon.heat_ef_kg_per_kwh_th(cfg, "natural_gas_boiler") == pytest.approx(56.1 * 3.6e-3 / 0.90, rel=1e-12)
    assert carbon.heat_ef_kg_per_kwh_th(cfg, "waste_heat") == 0.0


def test_soec_gas_steam_hand_calculation(cfg, r4):
    c = _case(r4, cfg, "SOEC, HP steam 10 bar")
    e = carbon.emissions(c, r4, cfg, "natural_gas_boiler", renewable_fraction=1.0, water_ef=0.0)
    assert e["total_kgco2e_per_kg"] == pytest.approx(c["heat_kwh_th_kg"] * 56.1 * 3.6e-3 / 0.90, rel=1e-9)
    assert e["compliant"] and e["total_kgco2e_per_kg"] < 2.0


def test_coal_steam_fails_even_with_full_renewables(cfg, r4):
    c = _case(r4, cfg, "SOEC, HP steam 10 bar")
    assert not carbon.emissions(c, r4, cfg, "coal_boiler", renewable_fraction=1.0)["compliant"]


def test_grid_electricity_hand_calculation(cfg, r4):
    c = _case(r4, cfg, "PEM")
    e = carbon.emissions(c, r4, cfg, renewable_fraction=0.0, water_ef=0.0)
    assert e["total_kgco2e_per_kg"] == pytest.approx(c["total_electric_kwh_kg"] * 0.71, rel=1e-9)
    assert not e["compliant"]


def test_linear_in_grid_share_and_max_share_consistent(cfg, r4):
    c = _case(r4, cfg, "Alkaline")
    share = carbon.max_grid_share(c, r4, cfg)
    e = carbon.emissions(c, r4, cfg, renewable_fraction=1.0 - share, water_ef=0.0)
    assert e["total_kgco2e_per_kg"] == pytest.approx(2.0, rel=1e-9)
    assert 0 < share < 0.1


def test_max_heat_ef_consistent(cfg, r4):
    c = _case(r4, cfg, "SOEC, HP steam 10 bar")
    lim = carbon.max_heat_ef_kg_per_gj_fuel(c, r4, cfg, renewable_fraction=1.0)
    assert c["heat_kwh_th_kg"] * lim * 3.6e-3 == pytest.approx(2.0, rel=1e-9)


def test_td_loss_raises_grid_factor(cfg):
    c2 = copy.deepcopy(cfg)
    c2["carbon"]["td_loss_fraction"]["value"] = 0.2
    assert carbon.electricity_ef(c2, 0.0) == pytest.approx(0.71 / 0.8, rel=1e-12)


def test_validation_errors(cfg, r4):
    with pytest.raises(ValueError):
        carbon.electricity_ef(cfg, 1.5)
    with pytest.raises(KeyError):
        carbon.heat_source(cfg, "nuclear_boiler")
    c = _case(r4, cfg, "PEM")
    with pytest.raises(ValueError):
        carbon.emissions(c, r4, cfg, water_ef=-1.0)
    with pytest.raises(ValueError):
        carbon.max_heat_ef_kg_per_gj_fuel(c, r4, cfg)


def test_water_term_is_small_even_at_upper_bound(cfg, r4):
    c = _case(r4, cfg, "PEM")
    ub = cfg["carbon"]["water_ef_kgco2e_per_m3"]["upper_bound_check"]
    e = carbon.emissions(c, r4, cfg, water_ef=ub)
    assert e["components_kgco2e_per_kg"]["water"] < 0.02


def test_grey_is_above_green_with_gas_steam(cfg, r4):
    c = _case(r4, cfg, "SOEC, HP steam 10 bar")
    assert carbon.emissions(c, r4, cfg, "natural_gas_boiler")["fraction_of_grey"] < 0.2


def test_displacement_and_scale(cfg, r4):
    assert carbon.displacement_kgco2_per_kg_h2(cfg, "natural_gas") == pytest.approx(120 / 1000 / 1.03 * 56.1, rel=1e-9)
    assert carbon.annual_totals(r4, cfg)["modules_for_target"] == 44
