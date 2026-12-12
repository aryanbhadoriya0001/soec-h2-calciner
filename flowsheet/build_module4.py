"""Module 4 driver: size the SOEC module and the three-technology comparison with compression, then write
stream table, equipment list, line list, trade-off tables and the PFD to outputs/.
Usage: python flowsheet/build_module4.py
"""
import math
import subprocess
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pandas as pd

from model.config import load_config, val
from model.electrolyzer import (SOECCell, PEMCell, AlkalineCell, calibrate_soec, calibrate_pem, calibrate_alkaline,
                                M_H2, M_H2O, M_O2, J_PER_KWH, LHV_H2)
from model.units import a_cm2
from model.balances import soec_plant, liquid_plant, SAT_STEAM, M_N2, Y_O2_AIR
from model.thermo import water_vapour_pressure
from model import sizing as sz

OUT = Path(__file__).resolve().parent.parent / "outputs"
K = lambda c: c + 273.15
BAR = 1e5


def build(cfg=None):
    cfg = cfg or load_config()
    soec = calibrate_soec(SOECCell(), a_cm2(0.75), 1.30)
    pem = calibrate_pem(PEMCell(), a_cm2(2.0), 2.0)
    alk = calibrate_alkaline(AlkalineCell(), a_cm2(0.4), 1.78)
    s = soec_plant(soec, a_cm2(0.75), cfg)
    st, ev, ws = s["streams_mol_s"], s["stack"], s["water"]
    n_h2 = ev["h2_mol_s"]
    loss = val(cfg, "balances.h2_loss_fraction")
    net_kg_s = s["net_kg_day"] / 86400.0
    burner = val(cfg, "sizing.burner_pressure_scenarios_bar")[1] * BAR            # headline = middle scenario [O]
    p_store = val(cfg, "sizing.storage_pressure_headline_bar") * BAR
    drop = val(cfg, "sizing.suction_pressure_drop_bar") * BAR
    p_suc = soec.pressure - drop
    t_cd = K(val(cfg, "balances.condensate_temp"))
    dt_min = val(cfg, "balances.min_approach_dt")
    hp_bar = 10
    case = s["cases"][f"HP steam {hp_bar} bar"]["cascade"]

    # ---- stack, electrical
    lay = sz.stack_layout(ev, cfg)
    rect_w = sz.rectifier_rating(ev["p_dc_W"], cfg)

    # ---- heat exchangers (Module 3 duties)
    d = case["stream_duties_w"]
    cold_total = sum(d[k] for k in ("fresh water", "condensate", "recycle H2", "sweep air"))
    q0 = case["q_stack_w"] - case["q_loss_w"]
    q_rec = cold_total - case["q_limited_w"] - case["e_high_w"] - q0
    boiler = sz.steam_heater(case["q_limited_w"], SAT_STEAM[hp_bar][0], st["steam_consumed"], st["steam_out"],
                             K(val(cfg, "balances.makeup_water_temp")), t_cd, cfg)
    recup = sz.recuperator(q_rec, dt_min, cfg)
    trim_w = sz.electric_trim_heater(case["e_high_w"], cfg)
    cooler = sz.water_cooler(case["q_cold_w"], cfg)

    # ---- knock-out drum after the cooler (SOEC cathode side, 40 C)
    y_w = water_vapour_pressure(t_cd) / p_suc
    n_vap = st["h2_out_cathode"] * y_w / (1 - y_w)
    n_gas = st["h2_out_cathode"] + n_vap
    rho_g = sz.gas_density(p_suc, t_cd, (st["h2_out_cathode"] * M_H2 + n_vap * M_H2O) / n_gas)
    q_gas = n_gas * sz.R * t_cd / p_suc
    n_condensed = st["steam_out"] - n_vap
    ko = sz.separator(q_gas, rho_g, n_condensed * M_H2O / sz.RHO_WATER, cfg)

    # ---- compression, dryer, storage (headline case)
    n_prod = n_h2                                                              # gross H2 to compressor (before losses)
    comp = sz.compressor(n_prod, p_suc, p_store, t_cd, cfg)
    dry = sz.dryer(n_prod, p_store, cfg)
    inventory = net_kg_s * 3600.0 * val(cfg, "product.storage_buffer")
    tank = sz.storage(inventory, p_store, burner, cfg)

    # ---- water, blowers, cooling
    wt = sz.water_treatment(ws["raw_kg_s"], ws["demin_kg_s"], cfg)
    air_bl = sz.blower_power(st["air_in"], K(val(cfg, "balances.makeup_water_temp")), cfg)
    rec_bl = sz.blower_power(st["h2_recycle"], t_cd, cfg, p_suc)
    q_cw = cooler["duty_w"] + comp["cooling_w"]
    cw = sz.cooling_water(q_cw, cfg)
    aux_parts = {"sweep-air blower": air_bl["power_w"], "H2 recycle blower": rec_bl["power_w"],
                 "cooling-water pump": cw["pump_w"], "cooling-tower fan": cw["fan_w"],
                 "RO feed pump": wt["ro_pump_kw"] * 1e3, "EDI": wt["edi_kw"] * 1e3,
                 "controls, HVAC, lighting (allowance)": val(cfg, "sizing.utilities.controls_hvac_lighting_kw") * 1e3}
    aux_w = sz.aux_bottom_up(aux_parts, cfg)

    # ---- three-technology comparison including compression to storage pressure
    rows = []
    liquids = {"PEM": (liquid_plant(pem, a_cm2(2.0), cfg, "pem"), pem.p_cathode - drop),
               "Alkaline": (liquid_plant(alk, a_cm2(0.4), cfg, "alkaline"), alk.p_h2 - drop)}
    for p_opt in val(cfg, "sizing.storage_pressure_options_bar"):
        p_o = p_opt * BAR
        cs = sz.compressor(n_prod, p_suc, p_o, t_cd, cfg)
        e_c = cs["electric_w"] / net_kg_s / J_PER_KWH
        tk = sz.storage(inventory, p_o, burner, cfg)
        for label, c in s["cases"].items():
            if label.startswith("HP steam 10") or label.startswith("electric"):
                rows.append({"technology": "SOEC, " + label.replace(" (all heat electric)", ""), "storage_bar": p_opt,
                             "system_ac_kwh_kg": c["system_ac_kwh_kg"], "compression_kwh_kg": e_c,
                             "total_electric_kwh_kg": c["system_ac_kwh_kg"] + e_c,
                             "heat_kwh_th_kg": c["hp_steam_heat_kwh_th_kg"], "storage_volume_m3": tk["volume_m3"],
                             "wall_mm": tk["wall_thickness_mm"], "eff_lhv_elec": LHV_H2 / J_PER_KWH / (c["system_ac_kwh_kg"] + e_c)})
        for name, (r, p_in) in liquids.items():
            cs2 = sz.compressor(n_prod, p_in, p_o, K(70), cfg)
            e2 = cs2["electric_w"] / net_kg_s / J_PER_KWH
            rows.append({"technology": name, "storage_bar": p_opt, "system_ac_kwh_kg": r["system_ac_kwh_kg"],
                         "compression_kwh_kg": e2, "total_electric_kwh_kg": r["system_ac_kwh_kg"] + e2,
                         "heat_kwh_th_kg": 0.0, "storage_volume_m3": tk["volume_m3"], "wall_mm": tk["wall_thickness_mm"],
                         "eff_lhv_elec": LHV_H2 / J_PER_KWH / (r["system_ac_kwh_kg"] + e2)})
    comparison = pd.DataFrame(rows)

    # ---- line sizes at 1 bar stack pressure and at a pressurised (10 bar) stack
    def line(name, n_mol, t_k, p_pa, v, fluid, material):
        q = n_mol * sz.R * t_k / p_pa
        dreq, dn = sz.pipe_size(q, v)
        q10 = n_mol * sz.R * t_k / (10 * p_pa)
        _, dn10 = sz.pipe_size(q10, v)
        return {"line": name, "fluid": fluid, "T_C": t_k - 273.15, "P_bar": p_pa / BAR, "flow_m3_s": q, "velocity_m_s": v,
                "d_required_mm": dreq * 1e3, "DN_mm": dn, "DN_if_10bar_stack_mm": dn10, "material_assumed": material}
    vh, vg = val(cfg, "sizing.piping.velocity_hot_gas_m_s"), val(cfg, "sizing.piping.velocity_gas_m_s")
    p1 = soec.pressure
    lines = [
        line("Steam to stack", st["steam_in"], 1023.15, p1, vh, "steam", "high-temperature alloy (vendor)"),
        line("Recycle H2 to stack", st["h2_recycle"], 1023.15, p1, vh, "H2", "high-temperature alloy (vendor)"),
        line("Sweep air to stack", st["air_in"], 1023.15, p1, vh, "air", "high-temperature alloy (vendor)"),
        line("Cathode outlet (hot)", st["h2_out_cathode"] + st["steam_out"], 1023.15, p1, vh, "H2 + steam", "high-temperature alloy (vendor)"),
        line("Anode outlet (hot)", st["o2_out_anode"] + st["n2_out_anode"], 1023.15, p1, vh, "O2-rich air", "high-temperature alloy; O2 service"),
        line("Product H2 to compressor", n_prod, t_cd, p_suc, vg, "wet H2", "316L"),
    ]
    q_h2_burner = n_prod * (1 - loss) * sz.R * t_cd / burner
    d_b, dn_b = sz.pipe_size(q_h2_burner, vg)
    lines.append({"line": "H2 to burner", "fluid": "dry H2", "T_C": 40.0, "P_bar": burner / BAR, "flow_m3_s": q_h2_burner,
                  "velocity_m_s": vg, "d_required_mm": d_b * 1e3, "DN_mm": dn_b, "DN_if_10bar_stack_mm": dn_b,
                  "material_assumed": "316L (ASME B31.12)"})
    rho_hp = SAT_STEAM[hp_bar][0]
    hp_kg_s = s["cases"][f"HP steam {hp_bar} bar"]["hp_steam_kg_h"] / 3600.0
    q_hp = hp_kg_s / (hp_bar * BAR * M_H2O / (sz.R * rho_hp))
    d_hp, dn_hp = sz.pipe_size(q_hp, val(cfg, "sizing.piping.velocity_steam_m_s"))
    lines.append({"line": "HP steam header", "fluid": "saturated steam", "T_C": rho_hp - 273.15, "P_bar": hp_bar,
                  "flow_m3_s": q_hp, "velocity_m_s": 30, "d_required_mm": d_hp * 1e3, "DN_mm": dn_hp,
                  "DN_if_10bar_stack_mm": dn_hp, "material_assumed": "carbon steel"})
    d_w, dn_w = sz.pipe_size(ws["demin_kg_s"] / 997.0, val(cfg, "sizing.piping.velocity_liquid_m_s"))
    lines.append({"line": "Demin water", "fluid": "water", "T_C": 25.0, "P_bar": 3.0, "flow_m3_s": ws["demin_kg_s"] / 997.0,
                  "velocity_m_s": 1.5, "d_required_mm": d_w * 1e3, "DN_mm": dn_w, "DN_if_10bar_stack_mm": dn_w,
                  "material_assumed": "316L or PP"})
    line_list = pd.DataFrame(lines)

    return dict(cfg=cfg, s=s, lay=lay, rect_w=rect_w, boiler=boiler, recup=recup, trim_w=trim_w, cooler=cooler, ko=ko, comp=comp,
                dry=dry, tank=tank, wt=wt, air_bl=air_bl, rec_bl=rec_bl, cw=cw, aux_parts=aux_parts, aux_w=aux_w,
                comparison=comparison, line_list=line_list, inventory=inventory, p_store=p_store, burner=burner, p_suc=p_suc,
                n_vap=n_vap, n_condensed=n_condensed, y_w=y_w, hp_bar=hp_bar, q_rec=q_rec, net_kg_s=net_kg_s, n_prod=n_prod,
                pem=pem, alk=alk, liquids=liquids)


def equipment_list(r):
    cfg, s = r["cfg"], r["s"]
    ev = s["stack"]
    rows = [
        ("W-101", "RO + EDI demineralisation", f"permeate {r['s']['water']['demin_kg_s']*3600:.0f} kg/h; RO area {r['wt']['ro_area_m2']:.0f} m2",
         "feed pump + EDI power %.1f kW" % (r["wt"]["ro_pump_kw"] + r["wt"]["edi_kw"]), "316L / FRP", "vendor package"),
        ("TK-101", "Demin water tank", f"{r['wt']['demin_tank_m3']:.1f} m3 ({val(cfg,'sizing.water_treatment.demin_tank_hours')} h)", "", "SS304/316L or lined", "API 650 / atmospheric"),
        ("PRDS-101", "HP steam pressure-reducing/desuperheating station", f"{r['s']['cases'][f'HP steam {r['hp_bar']} bar']['hp_steam_kg_h']:.0f} kg/h at {r['hp_bar']} bar (OPEN)", "", "carbon steel", "ASME B31.1/B31.3"),
        ("E-101", "HP steam heater / boiler", f"{r['boiler']['duty_w']/1e3:.0f} kW; {r['boiler']['area_m2']:.0f} m2 incl. margin", "", "316L", "ASME VIII Div. 1, TEMA"),
        ("E-102", "High-temperature recuperators (steam, H2, air)", f"{r['recup']['duty_w']/1e3:.0f} kW; {r['recup']['area_m2']:.0f} m2 incl. margin", "SCREENING +-50 %", "alloy 800H / 310S class (vendor)", "ASME VIII, vendor"),
        ("H-101", "Electric trim superheater", f"{r['trim_w']/1e3:.0f} kW", "", "high-temperature alloy", "IEC 60519"),
        ("R-101", "SOEC stacks in hot boxes", f"{r['lay']['n_stacks']} stacks, {r['lay']['n_hotboxes']} hot boxes, {r['lay']['area_installed_m2']:.0f} m2 active area",
         f"stack {r['lay']['stack_voltage_v']:.0f} V, {r['lay']['stack_current_a']:.0f} A, {r['lay']['stack_power_kw']:.0f} kW each [A]", "vendor", "ISO 22734"),
        ("RC-101", "Rectifier / transformer", f"{r['rect_w']/1e6:.2f} MW DC rating", "97 % efficiency [A]", "-", "IEC 62477-1"),
        ("E-103", "Cathode gas cooler / condenser", f"{r['cooler']['duty_w']/1e3:.0f} kW; {r['cooler']['area_m2']:.0f} m2", "", "316L", "ASME VIII, TEMA"),
        ("V-101", "Cathode knock-out drum", f"D {r['ko']['diameter_m']:.2f} m x H {r['ko']['height_m']:.2f} m, {r['ko']['volume_m3']:.1f} m3", "Souders-Brown", "316L", "ASME VIII Div. 1"),
        ("K-101", "H2 recycle blower", f"{r['rec_bl']['flow_m3_s']*3600:.0f} m3/h; {r['rec_bl']['power_w']*1.1/1e3:.1f} kW", "", "316L", "H2 service"),
        ("K-102", "Sweep-air blower", f"{r['air_bl']['flow_m3_s']*3600:.0f} m3/h; {r['air_bl']['power_w']*1.1/1e3:.1f} kW", "", "carbon steel", ""),
        ("C-101", "H2 compressor", f"{r['comp']['stages']} stages, PR {r['comp']['pressure_ratio']:.1f}, {sz.compressor_with_margin(r['comp'], cfg)/1e3:.0f} kW electric incl. margin",
         f"to {r['p_store']/BAR:.0f} bar (headline); discharge {r['comp']['t_out_k']-273.15:.0f} C/stage", "316L / H2 service", "API 618 (reciprocating)"),
        ("D-101", "H2 dryer (2-bed TSA)", f"{r['dry']['adsorbent_kg_per_bed']:.0f} kg sieve, {r['dry']['bed_volume_m3']:.2f} m3 per bed", f"{r['dry']['water_kg_h']:.1f} kg/h water at {r['p_store']/BAR:.0f} bar", "316L", "ASME VIII Div. 1"),
        ("TK-102", "H2 storage", f"{r['tank']['volume_m3']:.0f} m3, D {r['tank']['diameter_m']:.1f} m, L {r['tank']['length_m']:.1f} m; wall {r['tank']['wall_thickness_mm']:.0f} mm",
         f"{r['inventory']:.0f} kg usable between {r['p_store']/BAR:.0f} and {r['burner']/BAR:.0f} bar", "SA-516-70 / H2 service check OPEN", "ASME VIII Div. 1; B31.12"),
        ("CT-101", "Cooling tower and pumps", f"{r['cw']['flow_m3_h']:.0f} m3/h; {(r['cooler']['duty_w']+r['comp']['cooling_w'])/1e3:.0f} kW rejected",
         f"pump {r['cw']['pump_w']/1e3:.1f} kW; fan {r['cw']['fan_w']/1e3:.1f} kW", "FRP / carbon steel", "vendor"),
    ]
    return pd.DataFrame(rows, columns=["tag", "equipment", "size", "note", "material (assumed)", "code / standard (verify edition)"])


def stream_table(r):
    s, cfg = r["s"], r["cfg"]
    st, ev, ws = s["streams_mol_s"], s["stack"], s["water"]
    y, p_suc, p_store, burner = r["y_w"], r["p_suc"], r["p_store"], r["burner"]
    loss = val(cfg, "balances.h2_loss_fraction")
    n_vap = r["n_vap"]
    n_h2 = ev["h2_mol_s"]
    n_prod_dry = n_h2 * (1 - loss)

    def row(no, name, T, P, phase, **c):
        kg_h = (c.get("H2", 0) * M_H2 + c.get("H2O", 0) * M_H2O + c.get("O2", 0) * M_O2 + c.get("N2", 0) * M_N2) * 3600
        return {"stream": no, "description": name, "T_C": T, "P_bar": P, "phase": phase, "H2_mol_s": c.get("H2", 0.0),
                "H2O_mol_s": c.get("H2O", 0.0), "O2_mol_s": c.get("O2", 0.0), "N2_mol_s": c.get("N2", 0.0), "total_kg_h": kg_h}
    rows = [
        row(1, "Raw water", 25, 3.0, "liquid", H2O=ws["raw_kg_s"] / M_H2O),
        row(2, "Demin water", 25, 3.0, "liquid", H2O=ws["demin_kg_s"] / M_H2O),
        row(3, "Steam to stack", 750, 1.0, "vapour", H2O=st["steam_in"]),
        row(4, "Recycle H2 to stack", 750, 1.0, "vapour", H2=st["h2_recycle"]),
        row(5, "Cathode outlet (hot)", 750, 1.0, "vapour", H2=st["h2_out_cathode"], H2O=st["steam_out"]),
        row(6, "Cathode outlet cooled, vapour", 40, p_suc / BAR, "vapour", H2=st["h2_out_cathode"], H2O=n_vap),
        row(7, "Condensate to boiler", 40, 1.0, "liquid", H2O=r["n_condensed"]),
        row(8, "Product H2 to compressor (wet)", 40, p_suc / BAR, "vapour", H2=n_h2, H2O=n_vap * n_h2 / st["h2_out_cathode"]),
        row(9, "Compressed H2 to dryer", 40, p_store / BAR, "vapour", H2=n_h2),
        row(10, "Dry H2 to storage", 40, p_store / BAR, "vapour", H2=n_prod_dry),
        row(11, "H2 to burner", 40, burner / BAR, "vapour", H2=n_prod_dry),
        row(12, "Sweep air", 25, 1.0, "vapour", O2=Y_O2_AIR * st["air_in"], N2=(1 - Y_O2_AIR) * st["air_in"]),
        row(13, "Anode outlet (O2-rich, hot)", 750, 1.0, "vapour", O2=st["o2_out_anode"], N2=st["n2_out_anode"]),
        row(14, "H2 purge/loss (dryer, leaks)", 40, 1.0, "vapour", H2=n_h2 * loss),
    ]
    return pd.DataFrame(rows)


def write_pfd(r, path_png):
    cfg = r["cfg"]
    dot = f'''digraph PFD {{
  rankdir=LR; fontname="Inter"; nodesep=0.35; ranksep=0.55; bgcolor="white";
  node [shape=box, style="rounded,filled", fillcolor="#eef3f8", color="#2a6f97", fontname="Inter", fontsize=10];
  edge [fontname="Inter", fontsize=8, color="#555555"];
  subgraph cluster_w {{ label="Water"; color="#9aa5b1"; fontname="Inter"; fontsize=10;
    RAW [label="Raw water", shape=plaintext, fillcolor="white"];
    W101 [label="W-101\\nRO + EDI"]; TK101 [label="TK-101\\nDemin tank"]; }}
  subgraph cluster_h {{ label="SOEC hot loop (750 C)"; color="#c0392b"; fontname="Inter"; fontsize=10;
    HP [label="HP steam\\n(PRDS-101)", shape=plaintext, fillcolor="white"];
    E101 [label="E-101\\nsteam heater/boiler"]; E102 [label="E-102\\nrecuperators"]; H101 [label="H-101\\ntrim heater"];
    R101 [label="R-101\\nSOEC hot boxes", fillcolor="#fbe3df", color="#c0392b"];
    AIR [label="Sweep air", shape=plaintext, fillcolor="white"]; K102 [label="K-102\\nair blower"];
    VENT [label="O2-rich vent", shape=plaintext, fillcolor="white"]; }}
  subgraph cluster_g {{ label="H2 cooling, compression, storage"; color="#2a6f97"; fontname="Inter"; fontsize=10;
    E103 [label="E-103\\ncooler/condenser"]; V101 [label="V-101\\nknock-out drum"]; K101 [label="K-101\\nrecycle blower"];
    C101 [label="C-101\\ncompressor"]; D101 [label="D-101\\nTSA dryer"]; TK102 [label="TK-102\\nH2 storage"];
    BURN [label="To calciner burner\\n({r['burner']/BAR:.0f} bar, OPEN)", shape=plaintext, fillcolor="white"]; }}
  PWR [label="AC power", shape=plaintext, fillcolor="white"]; RC101 [label="RC-101\\nrectifier"];
  CT [label="CT-101\\ncooling water", fillcolor="#e9f5e9", color="#4c9a4c"];
  RAW -> W101 [label="1"]; W101 -> TK101 [label="2"]; TK101 -> E101 [label="2"]; HP -> E101;
  E101 -> E102 [label="steam"]; E102 -> H101 [label="3"]; H101 -> R101 [label="3"];
  K101 -> R101 [label="4"]; AIR -> K102 [label="12"]; K102 -> E102 [label="12"]; E102 -> R101 [label="air", style=dashed];
  R101 -> E102 [label="5 hot gas"]; R101 -> VENT [label="13"]; E102 -> E103 [label="cooled"]; E103 -> V101 [label="6"];
  V101 -> K101 [label="recycle"]; V101 -> E101 [label="7 condensate", style=dashed]; V101 -> C101 [label="8"];
  C101 -> D101 [label="9"]; D101 -> TK102 [label="10"]; TK102 -> BURN [label="11"];
  PWR -> RC101 -> R101 [label="DC"]; E103 -> CT; C101 -> CT [label="intercoolers"];
}}'''
    dotfile = path_png.with_suffix(".dot")
    dotfile.write_text(dot)
    subprocess.run(["dot", "-Tpng", "-Gdpi=160", str(dotfile), "-o", str(path_png)], check=True)


def main():
    r = build()
    s = r["s"]
    OUT.mkdir(exist_ok=True)
    eq = equipment_list(r)
    stt = stream_table(r)
    r["comparison"].to_csv(OUT / "module4_comparison_with_compression.csv", index=False)
    r["line_list"].to_csv(OUT / "module4_line_list.csv", index=False)
    eq.to_csv(OUT / "module4_equipment_list.csv", index=False)
    stt.to_csv(OUT / "module4_stream_table.csv", index=False)
    aux = pd.DataFrame([{"item": k, "kW": v / 1e3} for k, v in r["aux_parts"].items()])
    aux.to_csv(OUT / "module4_aux_bottom_up.csv", index=False)
    write_pfd(r, OUT / "module4_pfd.png")

    pd.set_option("display.width", 220, "display.max_colwidth", 80, "display.float_format", "{:.2f}".format)
    print("\nEQUIPMENT LIST\n", eq[["tag", "equipment", "size"]].to_string(index=False))
    print("\nSTREAMS\n", stt.to_string(index=False))
    print("\nLINES\n", r["line_list"][["line", "T_C", "P_bar", "d_required_mm", "DN_mm", "DN_if_10bar_stack_mm"]].to_string(index=False))
    print("\nCOMPARISON\n", r["comparison"].to_string(index=False))
    net = r["net_kg_s"]
    aux_kwh = r["aux_w"] / net / J_PER_KWH
    print("\nAUX bottom-up: %.0f kW = %.2f kWh/kg net (Module 3 assumed %.2f)" % (r["aux_w"] / 1e3, aux_kwh, val(r["cfg"], "balances.aux_kwh_per_kg", "soec")))
    print(aux.to_string(index=False))
    print("Stack layout:", {k: round(v, 3) for k, v in r["lay"].items()})


if __name__ == "__main__":
    main()
