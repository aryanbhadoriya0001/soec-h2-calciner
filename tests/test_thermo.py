import pytest
from model import thermo as th


def test_liquid_standard_voltages():
    assert th.e_rev_liquid(298.15) == pytest.approx(1.2289, abs=5e-4)
    assert th.e_tn_liquid(298.15) == pytest.approx(1.4812, abs=5e-4)


def test_steam_standard_voltages():
    assert th.e_rev_steam(298.15) == pytest.approx(1.1845, abs=5e-4)
    assert th.e_tn_steam(298.15) == pytest.approx(1.2532, abs=5e-4)


def test_steam_at_1000K_matches_janaf():
    assert th.e_rev_steam(1000.0) == pytest.approx(192590 / (2 * th.F), rel=1e-9)
    assert th.e_tn_steam(1000.0) == pytest.approx(247857 / (2 * th.F), rel=1e-9)


def test_reversible_falls_thermoneutral_flat_with_T():
    assert th.e_rev_steam(1100) < th.e_rev_steam(800) < th.e_rev_steam(500)
    assert abs(th.e_tn_steam(1100) - th.e_tn_steam(800)) < 0.02


def test_tds_gap_positive():
    for t in (500, 800, 1023.15):
        assert th.e_tn_steam(t) > th.e_rev_steam(t)


def test_antoine():
    assert th.water_vapour_pressure(373.0) == pytest.approx(1.0e5, rel=0.02)
    assert th.water_vapour_pressure(353.15) == pytest.approx(4.74e4, rel=0.02)


def test_out_of_range_raises():
    with pytest.raises(ValueError):
        th.e_rev_steam(250.0)
    with pytest.raises(ValueError):
        th.e_rev_steam(1300.0)


def test_nernst_effects():
    base = th.nernst_steam(1023.15, 0.5e5, 0.5e5, 0.21e5)
    assert th.nernst_steam(1023.15, 0.1e5, 0.9e5, 0.21e5) < base
    assert th.nernst_liquid(353.15, 30e5, 30e5) > th.nernst_liquid(353.15, 1e5, 1e5)


def test_nernst_rejects_nonpositive():
    with pytest.raises(ValueError):
        th.nernst_steam(1023.15, 0.0, 1e5, 1e5)
