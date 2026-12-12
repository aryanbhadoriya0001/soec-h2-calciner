"""Thermodynamics of water splitting. SI units (J, mol, K, Pa unless stated).

Data: NIST-JANAF tables (H-064 steam ideal gas; H-065 liquid water, 1 bar), formation from the
elements, H2 + 1/2 O2 -> H2O. Table values in kJ/mol. Antoine constants for water vapour pressure
from NIST Chemistry WebBook (Stull 1947 fit, 255.9-373 K). Interpolation: monotone cubic (PCHIP).
"""
import numpy as np
from scipy.interpolate import PchipInterpolator

F = 96485.33212        # C/mol (CODATA 2018)
R = 8.314462618        # J/(mol K)
P0 = 1.0e5             # Pa, standard pressure (1 bar)

_ST_T = np.array([298.15, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200.0])
_ST_H = np.array([-241.826, -241.844, -242.846, -243.826, -244.758, -245.632,
                  -246.443, -247.185, -247.857, -248.460, -248.997])
_ST_G = np.array([-228.582, -228.500, -223.901, -219.051, -214.007, -208.812,
                  -203.496, -198.083, -192.590, -187.033, -181.425])
_LQ_T = np.array([298.15, 300, 320, 340, 360.0])
_LQ_H = np.array([-285.830, -285.771, -285.137, -284.506, -283.874])
_LQ_G = np.array([-237.141, -236.839, -233.598, -230.396, -227.231])

_dh_st = PchipInterpolator(_ST_T, _ST_H, extrapolate=False)
_dg_st = PchipInterpolator(_ST_T, _ST_G, extrapolate=False)
_dh_lq = PchipInterpolator(_LQ_T, _LQ_H, extrapolate=True)
_dg_lq = PchipInterpolator(_LQ_T, _LQ_G, extrapolate=True)


def _check_range(t, lo, hi, name):
    if not (lo <= t <= hi):
        raise ValueError(f"{name}: temperature {t} K outside validated range [{lo}, {hi}] K")


def dh_steam(t):
    """Enthalpy of reaction H2O(g) -> H2 + 1/2 O2 [J/mol] (positive)."""
    _check_range(t, 298.15, 1200.0, "steam")
    return -float(_dh_st(t)) * 1e3


def dg_steam(t):
    """Gibbs energy of reaction H2O(g) -> H2 + 1/2 O2 [J/mol] (positive)."""
    _check_range(t, 298.15, 1200.0, "steam")
    return -float(_dg_st(t)) * 1e3


def dh_liquid(t):
    _check_range(t, 298.15, 373.15, "liquid")
    return -float(_dh_lq(t)) * 1e3


def dg_liquid(t):
    _check_range(t, 298.15, 373.15, "liquid")
    return -float(_dg_lq(t)) * 1e3


def e_rev_steam(t):
    return dg_steam(t) / (2 * F)


def e_tn_steam(t):
    return dh_steam(t) / (2 * F)


def e_rev_liquid(t):
    return dg_liquid(t) / (2 * F)


def e_tn_liquid(t):
    return dh_liquid(t) / (2 * F)


def water_vapour_pressure(t):
    """Saturation pressure of water [Pa]; Antoine (NIST, Stull), valid 255.9-373 K."""
    _check_range(t, 255.9, 373.0, "Antoine")
    return 10 ** (4.6543 - 1435.264 / (t - 64.848)) * 1e5


def nernst_steam(t, p_h2, p_h2o, p_o2):
    """Nernst voltage for H2O(g) electrolysis; partial pressures in Pa."""
    if min(p_h2, p_h2o, p_o2) <= 0:
        raise ValueError("partial pressures must be positive")
    return e_rev_steam(t) + R * t / (2 * F) * np.log(
        (p_h2 / P0) * np.sqrt(p_o2 / P0) / (p_h2o / P0))


def nernst_liquid(t, p_h2, p_o2, a_h2o=1.0):
    if min(p_h2, p_o2, a_h2o) <= 0:
        raise ValueError("pressures and activity must be positive")
    return e_rev_liquid(t) + R * t / (2 * F) * np.log(
        (p_h2 / P0) * np.sqrt(p_o2 / P0) / a_h2o)
