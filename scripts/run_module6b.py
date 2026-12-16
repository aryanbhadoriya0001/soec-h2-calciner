"""Run Module 6B: hourly renewable supply and dispatch -> equivalent hours, grid share, LCOH (Module 6) and carbon (Module 7).
THE DEFAULT PROFILE IS SYNTHETIC (config renewables.*). Results show method and trends, not site values.
Usage: python scripts/run_module6b.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from model.config import load_config, val
from model import renewables as rn, sensitivity as sens, carbon
import flowsheet.build_module4 as b4

OUT = Path(__file__).resolve().parent.parent / "outputs"
TECHS = {"SOEC, HP steam 10 bar": "soec", "PEM": "pem", "Alkaline": "alkaline"}


def get_case(r4, cfg, name):
    comp = r4["comparison"]
    return dict(comp[(comp["storage_bar"] == val(cfg, "sizing.storage_pressure_headline_bar")) & (comp["technology"] == name)].iloc[0])


def main():
    cfg = load_config()
    r4 = b4.build(cfg)
    prof = rn.load_profile(cfg)
    label = val(cfg, "renewables.profile_source").upper()
    pd.DataFrame({"annual_mean_solar_cf": [prof.solar_cf.mean()], "annual_mean_wind_cf": [prof.wind_cf.mean()], "profile_source": [label]}).to_csv(OUT / "module6b_profile_summary.csv", index=False)
    net_kg_h = r4["net_kg_s"] * 3600.0
    rows = []
    for name, key in TECHS.items():
        c = get_case(r4, cfg, name)
        rated_kw = c["total_electric_kwh_kg"] * net_kg_h
        ml = val(cfg, f"renewables.plant_min_load_fraction.{key}")
        for s in val(cfg, "renewables.scenarios.solar_ratio"):
            for w in val(cfg, "renewables.scenarios.wind_ratio"):
                if s == 0 and w == 0:
                    continue
                for hold in val(cfg, "renewables.scenarios.hold_min_load_with_grid"):
                    d = rn.dispatch(prof, rated_kw, s, w, ml, hold)
                    h = min(d["equivalent_full_load_hours"], 8760.0)
                    if h < 500:
                        continue
                    src = "natural_gas_boiler" if c["heat_kwh_th_kg"] > 0 else None
                    e = carbon.emissions(c, r4, cfg, src, renewable_fraction=d["renewable_fraction"])
                    rows.append({"technology": name, "solar_ratio": s, "wind_ratio": w, "hold_min_load_with_grid": hold, "min_load": ml,
                                 "equivalent_full_load_hours": h, "operating_hours": d["operating_hours"], "starts_per_year": d["starts_per_year"],
                                 "grid_energy_share": d["grid_energy_share"], "renewable_fraction": d["renewable_fraction"],
                                 "curtailed_share_of_supply": d["curtailed_share_of_supply"],
                                 "lcoh_inr_kg_base_power_price": sens.lcoh_at(c, r4, cfg, "full_load_hours", h),
                                 "kgco2e_per_kg_gas_steam": e["total_kgco2e_per_kg"], "meets_2kg_limit": e["compliant"], "profile_source": label})
    df = pd.DataFrame(rows)
    df.to_csv(OUT / "module6b_dispatch_scenarios.csv", index=False)

    fig, ax = plt.subplots(figsize=(8, 4.6), dpi=150)
    soec = df[df.technology == "SOEC, HP steam 10 bar"]
    for hold, col, lab in ((False, "#257de0", "renewable only"), (True, "#f47230", "grid holds minimum load (SOEC stays hot)")):
        s = soec[soec.hold_min_load_with_grid == hold]
        ax.scatter(s.equivalent_full_load_hours, s.grid_energy_share * 100, s=36, color=col, edgecolor="white", linewidth=1, label=lab)
    ax.axhline(100 * carbon.max_grid_share(get_case(r4, cfg, "SOEC, HP steam 10 bar"), r4, cfg, "natural_gas_boiler"), color="#191919", ls="--", lw=1)
    ax.text(300, 100 * carbon.max_grid_share(get_case(r4, cfg, "SOEC, HP steam 10 bar"), r4, cfg, "natural_gas_boiler") + 0.3, "largest grid share that still meets 2 kg (SOEC, gas steam)", fontsize=7)
    ax.set_xlabel("equivalent full-load hours per year", fontsize=8); ax.set_ylabel("grid share of energy, %", fontsize=8)
    ax.set_title(f"Module 6B ({label} profile): hours versus grid share, SOEC", fontsize=10, loc="left")
    for s_ in ("top", "right"): ax.spines[s_].set_visible(False)
    ax.legend(fontsize=8, frameon=False); ax.tick_params(labelsize=8)
    fig.tight_layout(); fig.savefig(OUT / "module6b_hours_vs_grid.png"); plt.close(fig)
    print(label, "profile; mean CF solar %.3f wind %.3f" % (prof.solar_cf.mean(), prof.wind_cf.mean()))
    print(soec[["solar_ratio", "wind_ratio", "hold_min_load_with_grid", "equivalent_full_load_hours", "grid_energy_share", "lcoh_inr_kg_base_power_price", "kgco2e_per_kg_gas_steam", "meets_2kg_limit"]].round(3).to_string(index=False))


if __name__ == "__main__":
    main()
