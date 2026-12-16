"""Module 6B - hourly renewable supply and plant dispatch.

SYNTHETIC profile by default (config renewables.*, fixed seed): illustrative only, not site data. A real profile can be read from
data/hourly_profile.csv (columns hour, solar_cf, wind_cf; 8760 rows, capacity factors between 0 and 1).

Dispatch for every hour h, rated electric power P (kW AC, from Module 4):
    supply_h = P x (solar_ratio x solar_cf_h + wind_ratio x wind_cf_h)
    load_h   = supply_h / P, capped at 1; the plant is OFF if load_h is below the minimum load
    option hold_min_load_with_grid: when supply is below minimum load, grid power tops it up to minimum load (SOEC stays hot)
Energy from the grid, renewable energy used, curtailed energy, equivalent full-load hours (sum of load_h) and renewable fraction
f = renewable used / total used feed Module 6 (hours -> LCOH) and Module 7 (renewable fraction -> kgCO2e/kg).
"""
import logging
from pathlib import Path

import numpy as np
import pandas as pd

from .config import val

log = logging.getLogger(__name__)
HOURS = 8760
ROOT = Path(__file__).resolve().parent.parent


def synthetic_profile(cfg):
    """Hourly solar and wind capacity factors (SYNTHETIC). Solar: sin-shaped day x clear-sky index (daily AR(1)) x seasonal factor.
    Wind: AR(1) Gaussian mapped to Weibull(k, scale from mean speed) then through a cubic power curve between cut-in and rated speed."""
    rng = np.random.default_rng(val(cfg, "renewables.seed"))
    d = np.arange(HOURS) // 24
    hod = np.arange(HOURS) % 24
    # solar
    rho, mu, sd = val(cfg, "renewables.solar.cloud_persistence"), val(cfg, "renewables.solar.cloud_mean"), val(cfg, "renewables.solar.cloud_sd")
    x = np.zeros(365)
    for i in range(1, 365):
        x[i] = rho * x[i - 1] + np.sqrt(1 - rho ** 2) * rng.standard_normal()
    clear = np.clip(mu + sd * x, 0.1, 1.0)
    season = 1.0 + val(cfg, "renewables.solar.seasonal_amplitude") * np.sin(2 * np.pi * (d - 80) / 365.0)
    shape = np.clip(np.sin(np.pi * (hod - 6) / 12.0), 0, None)
    solar = np.clip(val(cfg, "renewables.solar.peak_cf_clear_noon") * shape * clear[d] * season, 0, 1)
    # wind
    k, vbar = val(cfg, "renewables.wind.weibull_k"), val(cfg, "renewables.wind.mean_speed_m_s")
    from math import gamma
    scale = vbar / gamma(1 + 1 / k)
    a = val(cfg, "renewables.wind.hourly_persistence")
    z = np.zeros(HOURS)
    for i in range(1, HOURS):
        z[i] = a * z[i - 1] + np.sqrt(1 - a ** 2) * rng.standard_normal()
    from math import erf
    u = 0.5 * (1 + np.vectorize(erf)(z / np.sqrt(2)))
    v = scale * (-np.log(1 - np.clip(u, 1e-9, 1 - 1e-9))) ** (1 / k)
    ci, vr, co = (val(cfg, f"renewables.wind.{n}") for n in ("cut_in_m_s", "rated_m_s", "cut_out_m_s"))
    wind = np.where(v < ci, 0.0, np.where(v < vr, (v ** 3 - ci ** 3) / (vr ** 3 - ci ** 3), np.where(v < co, 1.0, 0.0)))
    return pd.DataFrame({"hour": np.arange(HOURS), "solar_cf": solar, "wind_cf": wind})


def load_profile(cfg, path=None):
    """Profile from config: synthetic, or read data/hourly_profile.csv when renewables.profile_source is 'csv'. Validated."""
    src = val(cfg, "renewables.profile_source")
    if src == "synthetic":
        df = synthetic_profile(cfg)
    elif src == "csv":
        df = pd.read_csv(path or ROOT / "data" / "hourly_profile.csv")
    else:
        raise ValueError(f"renewables.profile_source must be 'synthetic' or 'csv', got {src!r}")
    if len(df) != HOURS:
        raise ValueError(f"profile must have {HOURS} rows, got {len(df)}")
    for c in ("solar_cf", "wind_cf"):
        if c not in df or df[c].isna().any() or (df[c] < 0).any() or (df[c] > 1).any():
            raise ValueError(f"column {c} missing, has gaps, or is outside 0..1")
    return df


def dispatch(profile, rated_kw, solar_ratio, wind_ratio, min_load, hold_with_grid):
    """Hourly dispatch (see module docstring). Returns a dict of annual totals and the hourly load."""
    if rated_kw <= 0 or solar_ratio < 0 or wind_ratio < 0 or not 0 <= min_load < 1:
        raise ValueError("rated power must be > 0, ratios >= 0, min load in [0, 1)")
    supply = solar_ratio * profile["solar_cf"].to_numpy() + wind_ratio * profile["wind_cf"].to_numpy()   # in units of rated power
    load = np.minimum(supply, 1.0)
    on = load >= min_load
    ren_used = np.where(on, load, 0.0)
    grid = np.where(on, 0.0, min_load if hold_with_grid else 0.0)
    total = ren_used + grid
    out = {"equivalent_full_load_hours": float(total.sum()), "renewable_hours": float(ren_used.sum()),
           "operating_hours": int((total > 0).sum()), "grid_energy_share": float(grid.sum() / total.sum()) if total.sum() > 0 else 0.0,
           "curtailed_share_of_supply": float((supply - np.where(on, load, 0.0)).sum() / supply.sum()) if supply.sum() > 0 else 0.0,
           "starts_per_year": int(((total > 0)[1:] & ~(total > 0)[:-1]).sum()), "hold_hours_on_grid": int((grid > 0).sum())}
    out["renewable_fraction"] = 1.0 - out["grid_energy_share"]
    out["load"] = total
    return out
