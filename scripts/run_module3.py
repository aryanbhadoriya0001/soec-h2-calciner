"""Run Module 3 balances from config/plant.yaml and write tables + figure to outputs/.
Usage: python scripts/run_module3.py
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from model.config import load_config, val
from model.electrolyzer import (SOECCell, PEMCell, AlkalineCell, calibrate_soec, calibrate_pem,
                                calibrate_alkaline, J_PER_KWH)
from model.units import a_cm2
from model.balances import soec_plant, liquid_plant

OUT = Path(__file__).resolve().parent.parent / "outputs"


def main():
    cfg = load_config()
    soec = calibrate_soec(SOECCell(), a_cm2(0.75), 1.30)     # calibration points: see docs/module2_notes.md
    pem = calibrate_pem(PEMCell(), a_cm2(2.0), 2.0)
    alk = calibrate_alkaline(AlkalineCell(), a_cm2(0.4), 1.78)
    s = soec_plant(soec, a_cm2(0.75), cfg)
    p = liquid_plant(pem, a_cm2(2.0), cfg, "pem")
    a = liquid_plant(alk, a_cm2(0.4), cfg, "alkaline")
    net = s["net_kg_day"] / 86400.0
    eta_r = val(cfg, "balances.rectifier_eff")

    # ---- table 1: mass balance, SOEC (kg/h)
    rows = [("IN", k, v * 3600) for k, v in s["mass_in_kg_s"].items()] + \
           [("OUT", k, v * 3600) for k, v in s["mass_out_kg_s"].items()]
    mb = pd.DataFrame(rows, columns=["side", "stream", "kg_per_h"])
    mb.to_csv(OUT / "module3_soec_mass_balance.csv", index=False)

    # ---- table 2: whole-plant energy per kg NET H2
    recs = []
    for label, c in s["cases"].items():
        recs.append({"case": "SOEC, " + label,
                     "stack_dc_over_rectifier": s["stack"]["p_dc_W"] / eta_r / net / J_PER_KWH,
                     "auxiliaries": s["base_ac_kwh_kg"] - s["stack"]["p_dc_W"] / eta_r / net / J_PER_KWH,
                     "electric_heat": c["electric_heat_kwh_kg"], "hp_steam_heat_th": c["hp_steam_heat_kwh_th_kg"],
                     "system_ac": c["system_ac_kwh_kg"], "total_energy": c["total_energy_kwh_kg"],
                     "eff_lhv_electric": c["eff_lhv_electric"], "eff_lhv_elec_plus_heat": c["eff_lhv_elec_plus_heat"]})
    for r, name, key in ((p, "PEM", "pem"), (a, "Alkaline", "alkaline")):
        dc = r["stack"]["p_dc_W"] / eta_r / net / J_PER_KWH
        recs.append({"case": name, "stack_dc_over_rectifier": dc, "auxiliaries": r["system_ac_kwh_kg"] - dc,
                     "electric_heat": 0.0, "hp_steam_heat_th": 0.0, "system_ac": r["system_ac_kwh_kg"],
                     "total_energy": r["system_ac_kwh_kg"], "eff_lhv_electric": r["eff_lhv_system"],
                     "eff_lhv_elec_plus_heat": r["eff_lhv_system"]})
    en = pd.DataFrame(recs)
    en.to_csv(OUT / "module3_energy_per_kg.csv", index=False)

    # ---- table 3: PEM / alkaline cooling and separator loads
    lq = pd.DataFrame([{"tech": r["technology"], "water_theoretical_kg_h": r["water"]["theoretical_kg_s"] * 3600,
                        "raw_water_kg_h": r["water"]["raw_kg_s"] * 3600, "q_stack_cooling_kW": r["q_stack_cooling_w"] / 1e3,
                        "q_condensation_kW": r["q_condensation_w"] / 1e3, "q_cooling_total_kW": r["q_cooling_total_w"] / 1e3,
                        "H2_in_O2_mol_frac": r["y_h2_in_o2"], "H2O_in_H2_sep_mol_frac": r["y_water_in_h2_sep"],
                        "H2O_in_O2_sep_mol_frac": r["y_water_in_o2_sep"]} for r in (p, a)])
    lq.to_csv(OUT / "module3_liquid_electrolysers.csv", index=False)

    pd.set_option("display.width", 200, "display.float_format", "{:.2f}".format)
    print("\nSOEC mass balance (kg/h)\n", mb.to_string(index=False))
    print("\nEnergy per kg NET H2 (kWh/kg)\n", en.to_string(index=False))
    print("\nLiquid electrolysers\n", lq.to_string(index=False))
    print("\nClosure: SOEC mass %.1e, elements %.1e" % (s["mass_closure_err"], s["element_closure_err"]))

    # ---- figure
    fig, ax = plt.subplots(1, 2, figsize=(12, 4.6), gridspec_kw={"width_ratios": [1.25, 1]})
    names = ["SOEC\nHP steam", "SOEC\nelectric boiler", "Alkaline", "PEM"]
    order = [en.iloc[2], en.iloc[0], en.iloc[5], en.iloc[4]]   # HP 20 bar, electric boiler, alkaline, PEM
    col = {"stack": "#2a6f97", "aux": "#8fb8d6", "eheat": "#e08a1e", "hp": "#c0392b"}
    bottom = [0.0] * 4
    for key, lab, c in (("stack_dc_over_rectifier", "Stack DC / rectifier", col["stack"]),
                        ("auxiliaries", "Auxiliaries (assumed)", col["aux"]),
                        ("electric_heat", "Electric heat", col["eheat"]),
                        ("hp_steam_heat_th", "HP steam heat (thermal)", col["hp"])):
        vals = [float(r[key]) for r in order]
        ax[0].bar(names, vals, bottom=bottom, label=lab, color=c, width=0.6)
        bottom = [b + v for b, v in zip(bottom, vals)]
    for i, b in enumerate(bottom):
        ax[0].text(i, b + 0.8, f"{b:.1f}", ha="center", fontsize=9)
    ax[0].set_ylabel("kWh per kg net H2"); ax[0].set_title("Whole-plant energy, one 2 TPD module")
    ax[0].legend(frameon=False, fontsize=8, loc="upper left"); ax[0].set_ylim(0, 70)
    for sp in ("top", "right"):
        ax[0].spines[sp].set_visible(False)

    c = s["cases"]["HP steam 20 bar"]["cascade"]
    d = c["stream_duties_w"]
    cold_total = sum(d[k] for k in ("fresh water", "condensate", "recycle H2", "sweep air")) / 1e3
    q0 = (c["q_stack_w"] - c["q_loss_w"]) / 1e3
    hp, el, rej = c["q_limited_w"] / 1e3, c["e_high_w"] / 1e3, c["q_cold_w"] / 1e3
    rec = cold_total - hp - el - q0
    parts = [("Recovered from hot gases", rec, "#2a6f97"), ("HP steam", hp, "#c0392b"), ("Electric trim", el, "#e08a1e")]
    left = 0.0
    for lab, v, cc in parts:
        ax[1].barh([0], [v], left=left, color=cc, label=f"{lab}: {v:.0f} kW", height=0.5)
        left += v
    ax[1].barh([1], [rej], color="#9aa5b1", height=0.5, label=f"Low-grade heat rejected: {rej:.0f} kW")
    ax[1].set_yticks([0, 1]); ax[1].set_yticklabels(["Heat the feeds need\n(%.0f kW)" % cold_total, "Heat thrown away\n(below %.0f degC)" % (c["t_dew_k"] - 273.15)])
    ax[1].set_xlabel("kW"); ax[1].set_title("Where the SOEC heat comes from (HP steam case)")
    ax[1].legend(frameon=False, fontsize=8, loc="lower right"); ax[1].invert_yaxis()
    for sp in ("top", "right"):
        ax[1].spines[sp].set_visible(False)
    fig.tight_layout()
    fig.savefig(OUT / "module3_energy_and_cascade.png", dpi=170)


if __name__ == "__main__":
    main()
