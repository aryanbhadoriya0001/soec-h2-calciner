"""Ideal-gas sensible enthalpy and water phase-change data for the balances. SI units (J, mol, K).

Gas enthalpies use NIST Shomate equations (NIST Chemistry WebBook, gas-phase thermochemistry):
    H(T) - H(298.15 K) = A t + B t^2/2 + C t^3/3 + D t^4/4 - E/t + F - H   [kJ/mol],  t = T/1000
Constants were entered from the WebBook tables and are CROSS-CHECKED in tests against the
independent NIST-JANAF reaction enthalpies in thermo.py (temperature dependence of dH for
H2O -> H2 + 1/2 O2). Steam constants are valid 500-1700 K and are EXTRAPOLATED down to 373 K
(error of a few tenths of a percent in cp, tag [A]).
"""
import numpy as np

T_REF = 298.15
T_BOIL_1BAR = 373.15          # K, normal boiling point of water
H_VAP_100C = 40.66e3          # J/mol, latent heat of water at 100 C [L: NIST WebBook]
CP_LIQUID_WATER = 75.5        # J/(mol K), liquid water 25-100 C average [L, approx.]

# (T_low, T_high, A, B, C, D, E, F, G, H)
_SHOMATE = {
    "H2O": [(500.0, 1700.0, 30.09200, 6.832514, 6.793435, -2.534480, 0.082139, -250.8810, 223.3967, -241.8264)],
    "H2": [(298.0, 1000.0, 33.066178, -11.363417, 11.432816, -2.772874, -0.158558, -9.980797, 172.707974, 0.0),
           (1000.0, 2500.0, 18.563083, 12.257357, -2.859786, 0.268238, 1.977990, -1.147438, 156.288133, 0.0)],
    "O2": [(100.0, 700.0, 31.32234, -20.23531, 57.86644, -36.50624, -0.007374, -8.903471, 246.7945, 0.0),
           (700.0, 2000.0, 30.03235, 8.772972, -3.988133, 0.788313, -0.741599, -11.32468, 236.1663, 0.0)],
    "N2": [(298.0, 6000.0, 26.09200, 8.218801, -1.976141, 0.159274, 0.044434, -7.989230, 221.0200, 0.0)],
}
M = {"H2": 2.016e-3, "O2": 31.998e-3, "N2": 28.013e-3, "H2O": 18.015e-3}   # kg/mol


def _pick(species, t):
    sets = _SHOMATE[species]
    for s in sets:
        if s[0] <= t <= s[1]:
            return s
    return sets[0] if t < sets[0][0] else sets[-1]


def _hfun(s, t_k):
    t = t_k / 1000.0
    _, _, a, b, c, d, e, f, _, h = s
    return (a * t + b * t ** 2 / 2 + c * t ** 3 / 3 + d * t ** 4 / 4 - e / t + f - h) * 1e3


def h_gas(species, t_k):
    """Sensible enthalpy H(T) - H(298.15 K) of an ideal gas [J/mol]."""
    if not 200.0 <= t_k <= 2500.0:
        raise ValueError(f"{species}: T={t_k} K outside 200-2500 K")
    if species == "H2O":
        s = _SHOMATE["H2O"][0]
        return _hfun(s, t_k) - _hfun(s, T_REF)      # constant offset removed so H(298.15) = 0
    return _hfun(_pick(species, t_k), t_k)


def dh_gas(species, t1, t2):
    """Enthalpy change heating species from t1 to t2 [J/mol]."""
    return h_gas(species, t2) - h_gas(species, t1)


def h_liquid_water(t_k):
    """Liquid water enthalpy relative to 298.15 K [J/mol] (constant cp)."""
    return CP_LIQUID_WATER * (t_k - T_REF)


def h_water_stream(t_k):
    """Enthalpy of water relative to liquid at 298.15 K, across the phase change at 1 bar [J/mol].
    Below 373.15 K: liquid. Above: saturated vapour then ideal-gas steam (vapour at 373.15 K taken as
    liquid at 373.15 K + latent heat; ideal-gas steam sensible heat above that)."""
    if t_k <= T_BOIL_1BAR:
        return h_liquid_water(t_k)
    return (h_liquid_water(T_BOIL_1BAR) + H_VAP_100C
            + h_gas("H2O", t_k) - h_gas("H2O", T_BOIL_1BAR))
