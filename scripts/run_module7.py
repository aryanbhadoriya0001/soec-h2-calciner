"""Run Module 7 (carbon footprint and preliminary safety); write tables and figures to outputs/.
Usage: python scripts/run_module7.py
"""
import logging
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from model.config import load_config, val
from model import carbon, safety
import flowsheet.build_module4 as b4

logging.basicConfig(level=logging.WARNING)
OUT = Path(__file__).resolve().parent.parent / "outputs"
TECHS = ["SOEC, HP steam 10 bar", "SOEC, electric boiler", "PEM", "Alkaline"]
C_ELEC, C_HEAT, C_WATER = "#257de0", "#f47230", "#00b894"
INK, GREY = "#191919", "#666666"


def get_case(r4, cfg, name):
    comp = r4["comparison"]
    return dict(comp[(comp["storage_bar"] == val(cfg, "sizing.storage_pressure_headline_bar")) & (comp["technology"] == name)].iloc[0])


def main():
    cfg = load_config()
    r4 = b4.build(cfg)
    thr = val(cfg, "carbon.threshold_kgco2e_per_kg")
    grey = val(cfg, "emission_factors.grey_h2_smr")
    cases = {t: get_case(r4, cfg, t) for t in TECHS}
    sources = list(cfg["carbon"]["heat_sources"])

    # 1. emissions by case: dedicated renewables vs all grid, every steam source for the SOEC
    rows = []
    for t, c in cases.items():
        for f in (1.0, 0.0):
            for s in (sources if c["heat_kwh_th_kg"] > 0 else [None]):
                e = carbon.emissions(c, r4, cfg, s, renewable_fraction=f)
                rows.append({"technology": t, "heat_source": e["heat_source"], "renewable_fraction": f,
                             "electricity": e["components_kgco2e_per_kg"]["electricity"], "heat": e["components_kgco2e_per_kg"]["heat"],
                             "water": e["components_kgco2e_per_kg"]["water"], "total_kgco2e_per_kg": e["total_kgco2e_per_kg"],
                             "compliant": e["compliant"], "fraction_of_grey": e["fraction_of_grey"]})
    by_case = pd.DataFrame(rows)
    by_case.to_csv(OUT / "module7_carbon_by_case.csv", index=False)

    # 2. compliance envelope: largest grid share, largest boiler EF, break-even grid factor
    env = []
    for t, c in cases.items():
        d = {"technology": t, "max_grid_share_gas_steam" if c["heat_kwh_th_kg"] > 0 else "max_grid_share":
             carbon.max_grid_share(c, r4, cfg, "natural_gas_boiler" if c["heat_kwh_th_kg"] > 0 else None),
             "grid_ef_to_equal_threshold_kg_kwh": carbon.breakeven_grid_ef(c, cfg, thr),
             "grid_ef_to_equal_grey_kg_kwh": carbon.breakeven_grid_ef(c, cfg, grey)}
        if c["heat_kwh_th_kg"] > 0:
            d["max_boiler_ef_kg_per_gj_at_full_renewables"] = carbon.max_heat_ef_kg_per_gj_fuel(c, r4, cfg, 1.0)
        env.append(d)
    pd.DataFrame(env).to_csv(OUT / "module7_compliance_envelope.csv", index=False)

    # 3. grid-share sweep
    sw = []
    for t, c in cases.items():
        for f in cfg["carbon"]["renewable_fraction"]["scenarios"]:
            e = carbon.emissions(c, r4, cfg, "natural_gas_boiler" if c["heat_kwh_th_kg"] > 0 else None, renewable_fraction=f)
            sw.append({"technology": t, "renewable_fraction": f, "total_kgco2e_per_kg": e["total_kgco2e_per_kg"], "compliant": e["compliant"]})
    pd.DataFrame(sw).to_csv(OUT / "module7_grid_share_sweep.csv", index=False)

    # 4. avoided emissions at the calciner (22 kt/y scale) - displaced combustion CO2 minus production emissions, gas-boiler steam
    tot = carbon.annual_totals(r4, cfg)
    av = []
    for fuel in ("hfo", "natural_gas"):
        disp = carbon.displacement_kgco2_per_kg_h2(cfg, fuel)
        for t in ("SOEC, HP steam 10 bar", "PEM", "Alkaline"):
            c = cases[t]
            prod = carbon.emissions(c, r4, cfg, "natural_gas_boiler" if c["heat_kwh_th_kg"] > 0 else None, renewable_fraction=1.0)["total_kgco2e_per_kg"]
            av.append({"displaced_fuel": fuel, "technology": t, "displaced_kgco2_per_kg_h2": disp, "production_kgco2e_per_kg": prod,
                       "net_avoided_kgco2_per_kg_h2": disp - prod, "net_avoided_kt_per_year_at_scale": (disp - prod) * val(cfg, "carbon.scale_target_t_per_year") / 1000.0})
    pd.DataFrame(av).to_csv(OUT / "module7_avoided_emissions.csv", index=False)

    # safety tables
    leak = safety.leak_table(r4, cfg)
    leak.to_csv(OUT / "module7_leak_ventilation.csv", index=False)
    xo, xo_s = safety.pem_crossover_table(r4, cfg)
    xo.to_csv(OUT / "module7_pem_crossover_vs_load.csv", index=False)
    rc, inv = safety.relief_case(r4, cfg), safety.inventory(r4, cfg)
    summ = {**{f"relief_{k}": v for k, v in rc.items()}, **{f"inventory_{k}": v for k, v in inv.items()}, **{f"pem_{k}": v for k, v in xo_s.items()},
            "compressor_suction_bar_abs": r4["p_suc"] / 1e5}
    pd.DataFrame([summ]).T.rename(columns={0: "value"}).to_csv(OUT / "module7_safety_summary.csv")
    hz = safety.load_hazop(cfg)
    hz.to_csv(OUT / "module7_hazop.csv", index=False)

    # figure 1: stacked components, dedicated renewables, SOEC with each steam source
    fig, ax = plt.subplots(figsize=(8.5, 4.6), dpi=150)
    labels, parts = [], []
    for t in TECHS:
        c = cases[t]
        for s in (["natural_gas_boiler", "hfo_boiler", "coal_boiler"] if c["heat_kwh_th_kg"] > 0 else [None]):
            e = carbon.emissions(c, r4, cfg, s, renewable_fraction=1.0)
            labels.append(("SOEC + " + s.replace("_boiler", "").replace("natural_gas", "gas") + " steam") if s else t)
            parts.append(e["components_kgco2e_per_kg"])
    labels.append("All-grid PEM")
    parts.append(carbon.emissions(cases["PEM"], r4, cfg, renewable_fraction=0.0)["components_kgco2e_per_kg"])
    labels.append("Grey H2 (SMR)")
    parts.append({"electricity": 0, "heat": grey, "water": 0})
    ys = range(len(labels))[::-1]
    for y, p in zip(ys, parts):
        left = 0
        for k, col in (("electricity", C_ELEC), ("heat", C_HEAT), ("water", C_WATER)):
            ax.barh(y, p[k], left=left, color=col, height=0.6, edgecolor="white", linewidth=1.5)
            left += p[k]
        shown = min(left, 11.6)
        ax.text(max(shown, thr) + 0.2, y, f"{left:.2f}" + ("  (bar cut off)" if left > 12 else ""), va="center", fontsize=8, color=INK)
    ax.set_xlim(0, 14)
    ax.axvline(thr, color=INK, lw=1.2, ls="--")
    ax.text(thr + 0.1, -0.9, "limit 2 kgCO2e/kg", fontsize=8, color=INK)
    ax.set_ylim(-1.2, len(labels) - 0.4); ax.set_yticks(list(ys)); ax.set_yticklabels(labels, fontsize=8)
    ax.set_xlabel("kgCO2e per kg H2, well-to-gate (dedicated renewables unless stated; grey = fossil heat/feed)", fontsize=8, color=GREY)
    for s in ("top", "right"): ax.spines[s].set_visible(False)
    ax.legend(handles=[plt.Rectangle((0, 0), 1, 1, color=c) for c in (C_ELEC, C_HEAT, C_WATER)], labels=["electricity", "steam (replacement fuel)", "water"], fontsize=8, frameon=False, loc="center right")
    ax.set_title("Module 7: the steam source, not the electrolyser, decides compliance", fontsize=10, loc="left", color=INK)
    fig.tight_layout(); fig.savefig(OUT / "module7_carbon.png"); plt.close(fig)

    # figure 2: PEM crossover vs load, and leak release vs hole size
    fig, (a1, a2) = plt.subplots(1, 2, figsize=(9.5, 4.0), dpi=150)
    import numpy as np
    pem = r4["liquids"]["PEM"][0]
    x = np.linspace(0.05, 1.0, 200)
    y = [safety.pem_h2_in_o2(v, pem["n_o2_mol_s"], pem["n_h2_crossover_mol_s"]) * 100 for v in x]
    lfl = val(cfg, "safety.h2.lfl_vol_pct")
    a1.plot(x * 100, y, color=C_ELEC, lw=2)
    for frac, lab in ((1.0, "LFL 4%"), (val(cfg, "safety.crossover.pem_trip_fraction_of_lfl"), "trip 50% LFL"), (val(cfg, "safety.crossover.pem_alarm_fraction_of_lfl"), "alarm 25% LFL")):
        a1.axhline(lfl * frac, color=GREY, lw=0.8, ls="--"); a1.text(52, lfl * frac + 0.08, lab, fontsize=7, color=GREY)
    a1.set_xlabel("PEM load, % of rated", fontsize=8); a1.set_ylabel("H2 in O2 stream, vol%", fontsize=8)
    a1.set_title("PEM crossover limits turn-down", fontsize=9, loc="left")
    a2.bar([str(int(h)) for h in leak["hole_mm"]], leak["release_kg_h"], color=C_HEAT, width=0.5)
    for i, v in enumerate(leak["release_kg_h"]): a2.text(i, v, f"{v:.0f}", ha="center", va="bottom", fontsize=8)
    a2.set_xlabel("hole diameter, mm (40 bar storage)", fontsize=8); a2.set_ylabel("H2 release, kg/h", fontsize=8)
    a2.set_title("Release rate (module makes 83 kg/h)", fontsize=9, loc="left")
    for a in (a1, a2):
        for s in ("top", "right"): a.spines[s].set_visible(False)
        a.tick_params(labelsize=8)
    fig.tight_layout(); fig.savefig(OUT / "module7_safety.png"); plt.close(fig)

    print(by_case[by_case.renewable_fraction == 1.0][["technology", "heat_source", "total_kgco2e_per_kg", "compliant"]].round(3).to_string(index=False))
    print(pd.DataFrame(env).round(3).to_string(index=False))
    print(pd.DataFrame(av).round(2).to_string(index=False))
    print(summ)


if __name__ == "__main__":
    main()
