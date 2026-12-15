"""Run Module 5 economics from config/plant.yaml; write tables and a figure to outputs/.
Usage: python scripts/run_module5.py
"""
import copy
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from model.config import load_config, val
from model import economics as ec
import flowsheet.build_module4 as b4

OUT = Path(__file__).resolve().parent.parent / "outputs"
LABELS = {"capex": "CAPEX (annualised)", "electricity": "Electricity", "steam": "HP steam", "water": "Water",
          "om": "Maintenance and insurance", "labour": "Labour", "stack_replacement": "Stack replacement"}
COLORS = ["#4C78A8", "#F58518", "#E45756", "#72B7B2", "#54A24B", "#B279A2", "#9D755D"]


def soec_breakeven(r4, cfg, target_tech="Alkaline"):
    """SOEC (HP steam) uninstalled USD/kW at which its LCOH equals the target technology's (all else as in config). Bisection."""
    tgt = ec.lcoh(next_case(r4, cfg, target_tech), r4, cfg)["lcoh_plant_gate_inr_per_kg"]
    lo, hi = 0.0, 2500.0
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        c2 = copy.deepcopy(cfg)
        c2["economics"]["system_uninstalled_usd_per_kw"]["soec"] = mid
        x = ec.lcoh(next_case(r4, c2, "SOEC, HP steam 10 bar"), r4, c2)["lcoh_plant_gate_inr_per_kg"]
        lo, hi = (mid, hi) if x < tgt else (lo, mid)
    return 0.5 * (lo + hi)


def next_case(r4, cfg, name):
    comp = r4["comparison"]
    row = comp[(comp["storage_bar"] == val(cfg, "sizing.storage_pressure_headline_bar")) & (comp["technology"] == name)].iloc[0]
    return dict(row)


def main():
    cfg = load_config()
    r4 = b4.build(cfg)
    tab = ec.summary_table(r4, cfg)
    tab.to_csv(OUT / "module5_lcoh_summary.csv", index=False)

    # CAPEX breakdown (MINR) per technology
    rows = []
    for name in tab["technology"]:
        cx = ec.capex(next_case(r4, cfg, name), r4, cfg)
        rows.append({"technology": name, **{k: v / 1e6 if k not in ("rated_kw_ac", "storage_steel_kg", "specific_capex_inr_per_kw") else v
                                            for k, v in cx.items()}})
    pd.DataFrame(rows).to_csv(OUT / "module5_capex_breakdown.csv", index=False)

    # Class-5 range on CAPEX only (x0.5, x2)
    rng = []
    for name in tab["technology"]:
        c = next_case(r4, cfg, name)
        rng.append({"technology": name,
                    "lcoh_capex_x0.5": ec.lcoh(c, r4, cfg, capex_multiplier=0.5)["lcoh_plant_gate_inr_per_kg"],
                    "lcoh_base": ec.lcoh(c, r4, cfg)["lcoh_plant_gate_inr_per_kg"],
                    "lcoh_capex_x2": ec.lcoh(c, r4, cfg, capex_multiplier=2.0)["lcoh_plant_gate_inr_per_kg"]})
    pd.DataFrame(rng).to_csv(OUT / "module5_capex_class5_range.csv", index=False)

    # SOEC cost scenarios using only sourced DOE numbers (text: 2000-2500 today, about 950 at GW-scale manufacturing; Table 2 interim 500)
    scen = []
    for label, usd in [("DOE status 2500", 2500), ("DOE text low 2000", 2000), ("DOE GW-scale design analysis 950", 950), ("DOE interim target 500", 500)]:
        c2 = copy.deepcopy(cfg)
        c2["economics"]["system_uninstalled_usd_per_kw"]["soec"] = usd
        res = ec.lcoh(next_case(r4, c2, "SOEC, HP steam 10 bar"), r4, c2)
        scen.append({"scenario": label, "soec_usd_per_kw": usd, "lcoh_gate_inr_kg": res["lcoh_plant_gate_inr_per_kg"],
                     "lcoh_gate_usd_kg": res["lcoh_plant_gate_usd_per_kg"]})
    sc = pd.DataFrame(scen)
    sc.to_csv(OUT / "module5_soec_cost_scenarios.csv", index=False)
    be = soec_breakeven(r4, cfg)
    print(f"SOEC (HP steam) breaks even with alkaline at about {be:.0f} USD/kW uninstalled (DOE status 2500)")

    # Figure: stacked LCOH bars + benchmark lines
    fig, ax = plt.subplots(figsize=(11, 5.5))
    bottom = [0.0] * len(tab)
    for (k, lab), col in zip(LABELS.items(), COLORS):
        v = tab[f"{k}_inr_kg"].tolist()
        ax.bar(tab["technology"], v, bottom=bottom, label=lab, color=col)
        bottom = [b + x for b, x in zip(bottom, v)]
    for b_, t in zip(bottom, tab["technology"]):
        ax.text(t, b_ + 8, f"{b_:.0f}", ha="center", fontsize=9)
    bm = cfg["economics"]["benchmarks"]
    lo, hi = bm["sight_tender_inr_per_kg"]["value"]
    ax.axhspan(lo, hi, color="grey", alpha=0.25)
    ax.annotate("grey band: press-reported\nrefinery offtake bids\n(387-397 INR/kg)", xy=(1.01, 0.22), xycoords="axes fraction", fontsize=8, color="dimgrey")
    nghm = bm["nghm_target_usd_per_kg_2032"]["value"] * val(cfg, "economics.fx_inr_per_usd")
    ax.axhline(nghm, color="green", ls="--", lw=1.2)
    ax.annotate("green dashes: 2 USD/kg\nmission-director goal, 2032", xy=(1.01, 0.08), xycoords="axes fraction", fontsize=8, color="green")
    ax.set_ylabel("LCOH, plant gate (INR/kg H2, real)")
    ax.set_title("Module 5 LCOH, 2 TPD module, conceptual (class 5), all prices placeholders except DOE CAPEX")
    ax.title.set_fontsize(10)
    plt.xticks(rotation=10)
    ax.legend(fontsize=8, loc="center left", bbox_to_anchor=(1.01, 0.5))
    fig.tight_layout()
    fig.savefig(OUT / "module5_lcoh_breakdown.png", dpi=160)
    print(tab[["technology", "capex_MINR", "kwh_per_kg_y1", "stack_replacements", "lcoh_gate_inr_kg", "lcoh_gate_usd_kg"]].round(1).to_string())
    print(sc.round(1).to_string())


if __name__ == "__main__":
    main()
