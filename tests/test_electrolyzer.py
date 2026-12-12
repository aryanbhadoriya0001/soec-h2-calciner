import pytest
from dataclasses import replace
from model.electrolyzer import (SOECCell, PEMCell, AlkalineCell, calibrate_soec, calibrate_pem,
                                calibrate_alkaline, evaluate, system_sec, eol_voltage_scale,
                                life_hours, M_H2, M_H2O, M_O2, LHV_H2)
from model.thermo import F
from model.units import a_cm2

KG = 2000.0


@pytest.fixture(scope="module")
def soec():
    return calibrate_soec(SOECCell(), a_cm2(0.75), 1.30)


@pytest.fixture(scope="module")
def pem():
    return calibrate_pem(PEMCell(), a_cm2(2.0), 2.0)


@pytest.fixture(scope="module")
def alk():
    return calibrate_alkaline(AlkalineCell(), a_cm2(0.4), 1.78)


def test_calibration_hits_targets(soec, pem, alk):
    assert soec.voltage(a_cm2(0.75)) == pytest.approx(1.30, abs=1e-6)
    assert pem.voltage(a_cm2(2.0)) == pytest.approx(2.0, abs=1e-6)
    assert alk.voltage(a_cm2(0.4)) == pytest.approx(1.78, abs=1e-6)


def test_faraday_hand_calc(soec):
    r = evaluate(soec, a_cm2(0.75), KG)
    n = 2000 / 86400 / 2.016e-3
    assert r["h2_mol_s"] == pytest.approx(n, rel=1e-9)
    assert r["i_total_cell_A"] == pytest.approx(2 * F * n, rel=1e-9)
    assert r["i_total_cell_A"] == pytest.approx(2.2157e6, rel=2e-3)


def test_faradaic_loss_raises_current(alk):
    r = evaluate(alk, a_cm2(0.4), KG)
    assert r["i_total_cell_A"] > 2 * F * r["h2_mol_s"]


def test_mass_balance(soec):
    r = evaluate(soec, a_cm2(0.75), KG)
    n = r["h2_mol_s"]
    assert r["water_kg_s"] == pytest.approx(n * M_H2 + 0.5 * n * M_O2, rel=1e-3)
    assert r["water_kg_s"] / (n * M_H2) == pytest.approx(M_H2O / M_H2, rel=1e-9)


def test_sec_equals_faraday_times_voltage(soec, pem, alk):
    for cell, j in ((soec, 0.75), (pem, 2.0), (alk, 0.4)):
        r = evaluate(cell, a_cm2(j), KG)
        assert r["sec_stack_kWh_kg"] == pytest.approx(
            2 * F / M_H2 / 3.6e6 * r["v_cell"] / r["faradaic_eff"], rel=1e-9)


def test_lhv_eff_consistent(soec):
    r = evaluate(soec, a_cm2(0.75), KG)
    assert r["eff_stack_lhv"] == pytest.approx((LHV_H2 / 3.6e6) / r["sec_stack_kWh_kg"], rel=1e-9)


def test_efficiency_below_100(pem, alk):
    for cell, j in ((pem, 2.0), (alk, 0.4)):
        r = evaluate(cell, a_cm2(j), KG)
        assert 0.3 < r["eff_stack_lhv"] < r["eff_stack_hhv"] < 1.0


def test_soec_lhv_eff_sane(soec):
    assert 0.90 < evaluate(soec, a_cm2(0.75), KG)["eff_stack_lhv"] < 1.0


def test_soec_heat_sign_flips(soec):
    low, high = evaluate(soec, a_cm2(0.2), KG), evaluate(soec, a_cm2(1.0), KG)
    assert low["v_cell"] < low["v_tn"] and low["q_gen_W"] < 0
    assert high["v_cell"] > high["v_tn"] and high["q_gen_W"] > 0


def test_low_temp_stacks_need_cooling(pem, alk):
    for cell, j in ((pem, 2.0), (alk, 0.4)):
        assert evaluate(cell, a_cm2(j), KG)["q_gen_W"] > 0


def test_energy_identity(soec):
    r = evaluate(soec, a_cm2(0.75), KG)
    assert r["p_dc_W"] - r["q_gen_W"] == pytest.approx(r["v_tn"] * r["i_total_cell_A"], rel=1e-12)


def test_voltage_monotonic(soec, pem, alk):
    for cell, js in ((soec, (0.2, 0.5, 0.75, 1.0, 1.5)), (pem, (0.2, 1.0, 2.0)), (alk, (0.1, 0.4, 0.6))):
        v = [cell.voltage(a_cm2(j)) for j in js]
        assert v == sorted(v)


def test_1d_agrees_with_0d(soec):
    v0, v1 = soec.voltage(a_cm2(0.75)), soec.voltage_1d(a_cm2(0.75))
    assert abs(v1 - v0) / v0 < 0.02


def test_soec_losses_ranking(soec):
    l = soec.losses(a_cm2(0.75))
    assert l["ohmic"] > l["concentration"] and l["activation"] > l["concentration"]


def test_temperature_effect(soec):
    hot, cold = replace(soec, temperature=1073.15), replace(soec, temperature=973.15)
    assert hot.voltage(a_cm2(0.75)) < soec.voltage(a_cm2(0.75)) < cold.voltage(a_cm2(0.75))


def test_alk_faradaic_rises_with_load(alk):
    e = [alk.faradaic_efficiency(a_cm2(j)) for j in (0.05, 0.1, 0.2, 0.4)]
    assert e == sorted(e) and e[-1] < 1.0


def test_scaling(soec):
    a, b = evaluate(soec, a_cm2(0.75), 1000.0), evaluate(soec, a_cm2(0.75), 2000.0)
    assert b["area_m2"] == pytest.approx(2 * a["area_m2"], rel=1e-12)


def test_pem_vs_hiat(pem):
    r = evaluate(pem, a_cm2(2.0), 17 * 0.0899 * 24)
    assert r["p_dc_W"] / 1e3 == pytest.approx(85.0, rel=0.08)


def test_soec_system_band(soec):
    s = system_sec(evaluate(soec, a_cm2(0.75), KG)["sec_stack_kWh_kg"], 0.97, 3.2)
    assert 38.0 < s < 44.0


def test_invalid_inputs(soec):
    with pytest.raises(ValueError):
        evaluate(soec, 0.0, 2000.0)
    with pytest.raises(ValueError):
        evaluate(soec, a_cm2(0.75), -1.0)
    with pytest.raises(ValueError):
        soec.voltage(soec.j_lim * 1.01)
    with pytest.raises(ValueError):
        system_sec(40.0, 1.2, 3.0)


def test_degradation():
    assert life_hours(9.6, 0.12) == pytest.approx(80000.0)
    assert eol_voltage_scale(0.12, 80000) == pytest.approx(1.096)
