"""Named unit-conversion constants. SI internally; convert only at the edges.

Electrochemistry convention: current density in A/m2, area-specific resistance in ohm*m2.
Literature quotes A/cm2 and ohm*cm2, so use the helpers below when entering published values.
"""
A_PER_CM2_TO_A_PER_M2 = 1.0e4
OHM_CM2_TO_OHM_M2 = 1.0e-4
BAR_TO_PA = 1.0e5
J_PER_KWH = 3.6e6
SECONDS_PER_DAY = 86400.0
KELVIN_OFFSET = 273.15


def a_cm2(x):
    """A/cm2 -> A/m2."""
    return x * A_PER_CM2_TO_A_PER_M2


def ohm_cm2(x):
    """ohm*cm2 -> ohm*m2."""
    return x * OHM_CM2_TO_OHM_M2


def degc_to_k(t_c):
    return t_c + KELVIN_OFFSET
