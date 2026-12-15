"""Audit tests added at the Module 1-5 review: required validation case and config/code consistency."""
import pytest
from model.config import load_config, val
from model import thermo, electrolyzer as el, sizing as sz
from model.units import a_cm2
from model.electrolyzer import PEMCell, calibrate_pem, evaluate


@pytest.fixture(scope="module")
def cfg():
    return load_config()


def test_config_constants_match_code(cfg):
    """Config constants are not read by the code (they are hard-coded in model/), so they must not drift apart."""
    assert val(cfg, "constants.faraday") == pytest.approx(thermo.F, rel=1e-6)
    assert val(cfg, "constants.lhv_h2") * 1e6 == pytest.approx(el.LHV_H2, rel=1e-12)
    assert val(cfg, "constants.hhv_h2") * 1e6 == pytest.approx(el.HHV_H2, rel=1e-12)
    assert val(cfg, "constants.molar_mass_h2") / 1e3 == pytest.approx(el.M_H2, rel=1e-12)
    assert val(cfg, "constants.molar_mass_h2o") / 1e3 == pytest.approx(el.M_H2O, rel=1e-12)
    assert sz.M_H2 == el.M_H2 and sz.M_H2O == el.M_H2O


def test_rio_tinto_yarwun_pem_validation(cfg):
    """Required validation (CLAUDE.md): 2.5 MW PEM versus the Yarwun stated capacity of 250-300 t/y (S8, ARENA project page:
    a DESIGN capacity, not a measured output). A 2.5 MW PEM running 8,760 h must be able to make at least that much, and the implied
    average load factor must be physically plausible. This is a ONE-SIDED, weak validation; the primary commissioning report is not yet read."""
    pem = calibrate_pem(PEMCell(), a_cm2(2.0), 2.0)
    rated_w = val(cfg, "technology.pem_validation_case.rated_power")
    kg = 1000.0
    r = evaluate(pem, a_cm2(2.0), kg)                          # stack DC power for 1,000 kg/day
    sec_stack = r["p_dc_W"] / (kg / 24.0) / 1e3                # kWh/kg at the stack (W / (kg/h) = Wh/kg)
    assert 45.0 < sec_stack < 56.0
    max_t_per_year = rated_w / 1e3 / sec_stack * 8760 / 1000.0   # kg/h x h/y / 1000 = t/y
    for published in (250.0, 300.0):
        assert max_t_per_year > published
        assert 0.5 < published / max_t_per_year < 1.0          # implied average load factor


def test_no_numeric_strings_in_config(cfg):
    """PyYAML reads 2.5e6 or 1.0e6 (no exponent sign) as TEXT. Catch any such value."""
    import re

    def walk(d, path=""):
        for k, v in d.items():
            if isinstance(v, dict):
                yield from walk(v, path + k + ".")
            elif isinstance(v, str) and re.fullmatch(r"[-+]?\d[\d.]*[eE][-+]?\d+", v):
                yield path + k
    assert list(walk(cfg)) == []
