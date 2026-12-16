import numpy as np
import pandas as pd
import pytest
from model import renewables as rn
from model.config import load_config


@pytest.fixture(scope="module")
def cfg():
    return load_config()


@pytest.fixture(scope="module")
def prof(cfg):
    return rn.load_profile(cfg)


def test_profile_shape_range_and_reproducible(cfg, prof):
    assert len(prof) == 8760 and prof[["solar_cf", "wind_cf"]].min().min() >= 0 and prof[["solar_cf", "wind_cf"]].max().max() <= 1
    pd.testing.assert_frame_equal(prof, rn.synthetic_profile(cfg))
    assert 0.10 < prof.solar_cf.mean() < 0.30 and 0.10 < prof.wind_cf.mean() < 0.45
    assert prof.solar_cf[prof.hour % 24 == 0].max() == 0.0          # no sun at midnight


def test_dispatch_hand_case():
    p = pd.DataFrame({"hour": range(8760), "solar_cf": 0.0, "wind_cf": 0.0})
    p.loc[:99, "wind_cf"] = 0.5      # 100 h at half power
    p.loc[100:199, "wind_cf"] = 0.2  # 100 h below the 0.3 minimum load
    d = rn.dispatch(p, 1000.0, 0.0, 1.0, 0.3, False)
    assert d["equivalent_full_load_hours"] == pytest.approx(50.0) and d["operating_hours"] == 100 and d["grid_energy_share"] == 0.0
    d2 = rn.dispatch(p, 1000.0, 0.0, 1.0, 0.3, True)
    assert d2["hold_hours_on_grid"] == 8760 - 100
    assert d2["grid_energy_share"] == pytest.approx((8660 * 0.3) / (8660 * 0.3 + 50.0))


def test_dispatch_never_exceeds_rated_and_energy_adds_up(prof):
    d = rn.dispatch(prof, 1.0, 3.0, 2.0, 0.3, True)
    assert d["load"].max() <= 1.0 + 1e-12
    assert d["renewable_fraction"] + d["grid_energy_share"] == pytest.approx(1.0)


def test_more_renewables_more_hours_and_less_grid(prof):
    a = rn.dispatch(prof, 1.0, 1.0, 0.0, 0.3, True)
    b = rn.dispatch(prof, 1.0, 3.0, 2.0, 0.3, True)
    assert b["equivalent_full_load_hours"] > a["equivalent_full_load_hours"] and b["grid_energy_share"] < a["grid_energy_share"]


def test_validation(prof, cfg):
    with pytest.raises(ValueError):
        rn.dispatch(prof, 0.0, 1, 1, 0.3, False)
    with pytest.raises(ValueError):
        rn.dispatch(prof, 1.0, 1, 1, 1.0, False)
    bad = prof.copy(); bad.loc[5, "solar_cf"] = 1.5
    with pytest.raises(ValueError):
        import copy
        c = copy.deepcopy(cfg); c["renewables"]["profile_source"]["value"] = "csv"
        bad.to_csv("/tmp/bad_profile.csv", index=False); rn.load_profile(c, "/tmp/bad_profile.csv")
    with pytest.raises(ValueError):
        import copy
        c = copy.deepcopy(cfg); c["renewables"]["profile_source"]["value"] = "magic"; rn.load_profile(c)
