"""Run Module 6 sensitivity analysis; write tables and figures to outputs/.
Usage: python scripts/run_module6.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from model.config import load_config, val
from model import sensitivity as sens
import flowsheet.build_module4 as b4

OUT = Path(__file__).resolve().parent.parent / "outputs"
TECHS = ["SOEC, HP steam 10 bar", "SOEC, electric boiler", "PEM", "Alkaline"]
COL = {"SOEC, HP steam 10 bar": "#D55E00", "SOEC, electric boiler": "#E69F00", "PEM": "#0072B2", "Alkaline": "#009E73"}
LOW_C, HIGH_C = "#2A9D8F", "#C0392B"


def get_case(r4, cfg, name):
    comp = r4["comparison"]
    return dict(comp[(comp["storage_bar"] == val(cfg, "sizing.storage_pressure_headline_bar")) & (comp["technology"] == name)].iloc[0])


def tornado_axes(ax, t, title):
    t = t.sort_values("swing")
    base = t["base"].iloc[0]
    y = np.arange(len(t))
    for i, (_, r) in enumerate(t.iterrows()):
        lo, hi = min(r["lcoh_at_low"], r["lcoh_at_high"]), max(r["lcoh_at_low"], r["lcoh_at_high"])
        better = r["lcoh_at_low"] <= r["lcoh_at_high"]
        ax.barh(i, lo - base, left=base, color=LOW_C, height=0.62)
        ax.barh(i, hi - base, left=base, color=HIGH_C, height=0.62)
        ax.text(lo - 4, i, f"{lo:.0f}", ha="right", va="center", fontsize=8)
        ax.text(hi + 4, i, f"{hi:.0f}", ha="left", va="center", fontsize=8)
    ax.axvline(base, color="black", lw=1)
    ax.set_yticks(y)
    ax.set_yticklabels(t["lever"], fontsize=9)
    ax.set_title(f"{title}\nbase {base:.0f} INR/kg", fontsize=10)
    ax.set_xlabel("LCOH, plant gate (INR/kg H2)")
    ax.spines[["top", "right"]].set_visible(False)


def main():
    cfg = load_config()
    r4 = b4.build(cfg)
    cases = {n: get_case(r4, cfg, n) for n in TECHS}

    tor = pd.concat([sens.tornado(c, r4, cfg) for c in cases.values()], ignore_index=True)
    tor.to_csv(OUT / "module6_tornado.csv", index=False)

    hs = pd.concat([sens.hours_sweep(c, r4, cfg) for c in cases.values()], ignore_index=True)
    hs.to_csv(OUT / "module6_hours_sweep.csv", index=False)

    soec, alk = cases["SOEC, HP steam 10 bar"], cases["Alkaline"]
    mp = sens.soec_vs_alkaline_map(soec, alk, r4, cfg)
    mp.to_csv(OUT / "module6_soec_vs_alkaline_map.csv", index=False)
    path = sens.reduction_path(soec, alk, r4, cfg)
    path.to_csv(OUT / "module6_reduction_path.csv", index=False)

    # ---- figure 1: tornado, SOEC vs alkaline side by side
    fig, axs = plt.subplots(1, 2, figsize=(13, 5.2))
    tornado_axes(axs[0], tor[tor["technology"] == "SOEC, HP steam 10 bar"], "SOEC with HP steam")
    tornado_axes(axs[1], tor[tor["technology"] == "Alkaline"], "Alkaline")
    for a in axs:
        pass
    axs[0].set_xlim(450, 1200)
    axs[1].set_xlim(250, 560)
    fig.suptitle("Module 6: which lever moves LCOH most (one at a time; green = favourable end, red = unfavourable end)", fontsize=11)
    fig.tight_layout()
    fig.savefig(OUT / "module6_tornado.png", dpi=160)
    plt.close(fig)

    # ---- figure 2: hours sweep + SOEC-vs-alkaline map
    fig, axs = plt.subplots(1, 2, figsize=(13, 5.2))
    for n in TECHS:
        d = hs[hs["technology"] == n]
        axs[0].plot(d["full_load_hours"], d["lcoh_inr_kg"], marker="o", ms=4, color=COL[n], label=n)
    axs[0].axvline(val(cfg, "plant.full_load_hours"), color="grey", ls=":", lw=1)
    axs[0].text(val(cfg, "plant.full_load_hours") + 60, axs[0].get_ylim()[1] * 0.96, "base 6,000 h", fontsize=8, color="grey", va="top")
    axs[0].set_xlabel("Full-load hours per year (electricity price held at base)")
    axs[0].set_ylabel("LCOH, plant gate (INR/kg H2)")
    axs[0].set_title("Capacity factor: capital-heavy plants suffer most from idle hours", fontsize=10)
    axs[0].legend(fontsize=8)
    axs[0].spines[["top", "right"]].set_visible(False)
    pv = mp.pivot(index="soec_usd_per_kw", columns="electricity_inr_per_kwh", values="soec_minus_alkaline")
    im = axs[1].imshow(pv.values, cmap="RdBu", vmin=-360, vmax=360, aspect="auto", origin="lower")
    axs[1].set_xticks(range(len(pv.columns)))
    axs[1].set_xticklabels([f"{c:g}" for c in pv.columns])
    axs[1].set_yticks(range(len(pv.index)))
    axs[1].set_yticklabels([f"{i:g}" for i in pv.index])
    for i in range(pv.shape[0]):
        for j in range(pv.shape[1]):
            axs[1].text(j, i, f"{round(pv.values[i, j]):+d}", ha="center", va="center", fontsize=9)
    axs[1].set_xlabel("Electricity price (INR/kWh)")
    axs[1].set_ylabel("SOEC uninstalled CAPEX (USD/kW)")
    axs[1].set_title("SOEC minus alkaline LCOH (INR/kg): blue = SOEC cheaper, red = dearer", fontsize=10)
    fig.colorbar(im, ax=axs[1], shrink=0.8)
    fig.tight_layout()
    fig.savefig(OUT / "module6_hours_and_map.png", dpi=160)
    plt.close(fig)

    # ---- figure 3: reduction path
    fig, ax = plt.subplots(figsize=(10.5, 5))
    labels = path["step"].tolist()
    ax.plot(range(len(path)), path["lcoh_soec_hp_steam"], marker="o", color=COL["SOEC, HP steam 10 bar"], label="SOEC with HP steam")
    ax.plot(range(len(path)), path["lcoh_alkaline_same_hours_and_power"], marker="s", color=COL["Alkaline"],
            label="Alkaline (only hours and power price improve)")
    for i, v in enumerate(path["lcoh_soec_hp_steam"]):
        ax.text(i, v + 14, f"{v:.0f}", ha="center", fontsize=9, color=COL["SOEC, HP steam 10 bar"])
    for i, v in enumerate(path["lcoh_alkaline_same_hours_and_power"]):
        ax.text(i, v - 28, f"{v:.0f}", ha="center", fontsize=9, color=COL["Alkaline"])
    ax.set_xticks(range(len(path)))
    ax.set_xticklabels([l.replace(" to ", "\nto ").replace("Full-load hours up", "Hours to\n8,000").replace("Cheaper electricity", "Power to\n3 INR/kWh")
                        .replace("Free waste-heat steam", "Free\nsteam").replace("Base case", "Base") for l in labels], fontsize=8)
    ax.set_ylabel("LCOH, plant gate (INR/kg H2)")
    ax.set_ylim(220, 780)
    ax.set_title("Cumulative reduction path (levers added left to right; order is a choice)", fontsize=10)
    ax.legend(fontsize=9)
    ax.spines[["top", "right"]].set_visible(False)
    fig.tight_layout()
    fig.savefig(OUT / "module6_reduction_path.png", dpi=160)
    plt.close(fig)

    print(tor[tor.technology.isin(TECHS[:1] + TECHS[3:])][["technology", "lever", "lcoh_at_low", "lcoh_at_high", "swing"]].round(0).to_string())
    print(path.round(1).to_string())


if __name__ == "__main__":
    main()
