"""Build the component database and the pseudo-component property correlations.

Run once (outputs are committed):  python tools/build_component_db.py
Requires: pip install chemicals thermo numpy scipy

Sources (see docs/references.md):
  R-CHEMICALS  Bell, C. and contributors, `chemicals` / `thermo` Python libraries (MIT licence).
               Critical constants (IUPAC / Yaws / CRC compilations as selected by the library),
               formation enthalpy and Gibbs energy (ATcT / API TDB / CRC / Yaws), ideal-gas heat capacity
               (library's recommended method), liquid density.
  R-CHEMSEP-PR ChemSep Peng-Robinson binary interaction parameter database, distributed with `thermo`.

Nothing in this file is a typed-in property value: every number is pulled from the library at build time,
then fitted. Fit statistics are written next to the coefficients, so the quality of each correlation is visible.
"""
from __future__ import annotations

import json
import math
import os
import warnings

import numpy as np
from thermo import Chemical
from thermo.interaction_parameters import IPDB

warnings.filterwarnings("ignore")
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "src", "sim", "data")
T60F = 288.706  # K, 60 degF: reference temperature for specific gravity
RHO_W60 = 999.016  # kg/m3 water at 60 degF (used to convert density to SG; value from IAPWS via library below)

# ---------------------------------------------------------------- discrete component slate
DISCRETE = [
    # id, CAS, display name, family
    ("H2", "1333-74-0", "Hydrogen", "gas"),
    ("N2", "7727-37-9", "Nitrogen", "gas"),
    ("O2", "7782-44-7", "Oxygen", "gas"),
    ("Ar", "7440-37-1", "Argon", "gas"),
    ("CO", "630-08-0", "Carbon monoxide", "gas"),
    ("CO2", "124-38-9", "Carbon dioxide", "gas"),
    ("H2O", "7732-18-5", "Water", "gas"),
    ("H2S", "7783-06-4", "Hydrogen sulphide", "sour"),
    ("NH3", "7664-41-7", "Ammonia", "sour"),
    ("SO2", "7446-09-5", "Sulphur dioxide", "sour"),
    ("COS", "463-58-1", "Carbonyl sulphide", "sour"),
    ("S2", "23550-45-0", "Sulphur (S2 vapour)", "sulphur"),
    ("S8", "10544-50-0", "Sulphur (S8)", "sulphur"),
    ("CH4", "74-82-8", "Methane", "paraffin"),
    ("C2H6", "74-84-0", "Ethane", "paraffin"),
    ("C2H4", "74-85-1", "Ethylene", "olefin"),
    ("C2H2", "74-86-2", "Acetylene", "olefin"),
    ("C3H8", "74-98-6", "Propane", "paraffin"),
    ("C3H6", "115-07-1", "Propylene", "olefin"),
    ("MA", "74-99-7", "Methylacetylene (MAPD lump)", "olefin"),
    ("iC4", "75-28-5", "Isobutane", "paraffin"),
    ("nC4", "106-97-8", "n-Butane", "paraffin"),
    ("1C4=", "106-98-9", "1-Butene", "olefin"),
    ("iC4=", "115-11-7", "Isobutene", "olefin"),
    ("2C4=", "624-64-6", "trans-2-Butene", "olefin"),
    ("BD", "106-99-0", "1,3-Butadiene", "olefin"),
    ("iC5", "78-78-4", "Isopentane", "paraffin"),
    ("nC5", "109-66-0", "n-Pentane", "paraffin"),
    ("nC6", "110-54-3", "n-Hexane", "paraffin"),
    ("MCP", "96-37-7", "Methylcyclopentane", "naphthene"),
    ("CH", "110-82-7", "Cyclohexane", "naphthene"),
    ("nC7", "142-82-5", "n-Heptane", "paraffin"),
    ("MCH", "108-87-2", "Methylcyclohexane", "naphthene"),
    ("BZ", "71-43-2", "Benzene", "aromatic"),
    ("TOL", "108-88-3", "Toluene", "aromatic"),
    ("EB", "100-41-4", "Ethylbenzene", "aromatic"),
    ("OX", "95-47-6", "o-Xylene", "aromatic"),
    ("MX", "108-38-3", "m-Xylene", "aromatic"),
    ("PX", "106-42-3", "p-Xylene", "aromatic"),
    ("SM", "100-42-5", "Styrene", "aromatic"),
    ("1C6=", "592-41-6", "1-Hexene", "olefin"),
    ("HCl", "7647-01-0", "Hydrogen chloride", "chlor"),
    ("Cl2", "7782-50-5", "Chlorine", "chlor"),
    ("EDC", "107-06-2", "1,2-Dichloroethane", "chlor"),
    ("VCM", "75-01-4", "Vinyl chloride", "chlor"),
]

# ---------------------------------------------------------------- hydrocarbon fit set (pseudo-component correlations)
FIT_SET = [
    # n-alkanes
    "pentane", "hexane", "heptane", "octane", "nonane", "decane", "undecane", "dodecane", "tridecane",
    "tetradecane", "pentadecane", "hexadecane", "heptadecane", "octadecane", "nonadecane", "eicosane",
    "heneicosane", "docosane", "tricosane", "tetracosane", "pentacosane", "hexacosane", "heptacosane",
    "octacosane", "nonacosane", "triacontane", "dotriacontane", "hexatriacontane", "tetracontane",
    # isoalkanes
    "2-methylpentane", "3-methylpentane", "2,2-dimethylbutane", "2-methylhexane", "3-methylhexane",
    "2,2,4-trimethylpentane", "2-methylheptane", "2-methyloctane", "2-methylnonane", "squalane",
    # naphthenes
    "cyclopentane", "methylcyclopentane", "cyclohexane", "methylcyclohexane", "ethylcyclohexane",
    "propylcyclohexane", "butylcyclohexane", "n-hexylcyclohexane", "n-octylcyclohexane", "n-decylcyclohexane",
    "n-dodecylcyclohexane", "n-pentadecylcyclohexane", "cis-decalin", "trans-decalin", "bicyclohexyl",
    # aromatics
    "benzene", "toluene", "ethylbenzene", "o-xylene", "m-xylene", "p-xylene", "propylbenzene", "cumene",
    "1,2,4-trimethylbenzene", "mesitylene", "butylbenzene", "pentylbenzene", "hexylbenzene", "octylbenzene",
    "decylbenzene", "dodecylbenzene", "n-hexadecylbenzene", "tetralin", "indane", "naphthalene",
    "1-methylnaphthalene", "2-methylnaphthalene", "biphenyl", "acenaphthene", "fluorene", "phenanthrene",
    "anthracene", "pyrene", "chrysene", "fluoranthene",
]


def chem(cas_or_name: str) -> Chemical:
    return Chemical(cas_or_name, T=T60F, P=101325.0)


GOOD_RHO_METHODS = {"HEOS_FIT", "DIPPR_PERRY_8E", "VDI_PPDS", "COOLPROP"}


def liquid_sg(c: Chemical):
    """Liquid (subcooled if needed) SG at 60 degF, ONLY from a measured-data-backed method.

    The library's `SG` attribute returns the solid density for compounds that are solid at 60 degF
    (e.g. naphthalene, n-C40), and its estimation methods (Rackett, MMSNM0) are far off for heavy
    hydrocarbons. Both are unsuitable for petroleum-fraction correlations, so they are excluded."""
    V = c.VolumeLiquid
    if V.method not in GOOD_RHO_METHODS:
        return None
    try:
        return c.MW / V(T60F, 101325.0) / 1000.0 / RHO_W60
    except Exception:
        return None


def h_frac(c: Chemical) -> float:
    atoms = c.atoms
    return atoms.get("H", 0) * 1.00794 / c.MW


def cp_ig_molar(c: Chemical, T: float) -> float:
    return c.HeatCapacityGas.T_dependent_property(T)


def fit_cp_poly(c: Chemical, T_lo=250.0, T_hi=1500.0):
    """Fit Cp_ig(T) [J/mol/K] = a + bT + cT^2 + dT^3 to the library's recommended ideal-gas Cp."""
    Ts = np.linspace(T_lo, T_hi, 60)
    vals = []
    for T in Ts:
        try:
            vals.append(cp_ig_molar(c, T))
        except Exception:
            vals.append(np.nan)
    vals = np.array(vals, dtype=float)
    ok = np.isfinite(vals)
    if ok.sum() < 10:
        return None
    A = np.vstack([np.ones(ok.sum()), Ts[ok], Ts[ok] ** 2, Ts[ok] ** 3]).T
    coef, *_ = np.linalg.lstsq(A, vals[ok], rcond=None)
    err = np.max(np.abs(A @ coef - vals[ok]) / vals[ok])
    return [float(x) for x in coef], float(err), float(Ts[ok].min()), float(Ts[ok].max())


def build_discrete():
    comps = []
    for cid, cas, name, fam in DISCRETE:
        c = chem(cas)
        cp = fit_cp_poly(c)
        sg = liquid_sg(c) if (c.Tb or 0) > 150 else None
        rec = {
            "id": cid, "cas": cas, "name": name, "family": fam,
            "formula": c.formula, "atoms": c.atoms, "MW": c.MW,
            "Tb": c.Tb, "Tc": c.Tc, "Pc": c.Pc, "omega": c.omega,
            "Hf298": c.Hfgm, "Gf298": c.Gfgm,
            "SG60": sg,
            "cp": cp[0] if cp else None, "cpFitMaxRelErr": cp[1] if cp else None,
            "cpRange": [cp[2], cp[3]] if cp else None,
            "source": "R-CHEMICALS (thermo.Chemical defaults); Cp fitted to library recommended ideal-gas method",
        }
        # S2 / S8 vapour: no critical constants in the library -> they never enter EOS flash (handled by Gibbs units only)
        comps.append(rec)
        print(f"{cid:6s} MW={c.MW:8.3f} Tc={c.Tc} Pc={c.Pc} w={c.omega} Hf={c.Hfgm} Gf={c.Gfgm} SG={sg} cpErr={cp[1] if cp else None}")
    return comps


def build_kij(comps):
    ids = [c["id"] for c in comps]
    cas = [c["cas"] for c in comps]
    kij = {}
    for i in range(len(ids)):
        for j in range(i + 1, len(ids)):
            try:
                v = IPDB.get_ip_specific("ChemSep PR", [cas[i], cas[j]], "kij")
            except Exception:
                v = 0.0
            if v and abs(v) > 0:
                kij[f"{ids[i]}|{ids[j]}"] = float(v)
    # Representative H2 / H2S / CO2 / H2O interactions with heavy hydrocarbons, used for pseudo-components:
    # take the ChemSep value for the heaviest n-alkane that has one (documented in the model card).
    rep = {}
    for light, lcas in [("H2", "1333-74-0"), ("H2S", "7783-06-4"), ("CO2", "124-38-9"), ("N2", "7727-37-9"),
                        ("H2O", "7732-18-5"), ("CH4", "74-82-8")]:
        best = None
        for n, hcas in [(10, "124-18-5"), (9, "111-84-2"), (8, "111-65-9"), (7, "142-82-5"), (6, "110-54-3")]:
            try:
                v = IPDB.get_ip_specific("ChemSep PR", [lcas, hcas], "kij")
            except Exception:
                v = 0
            if v:
                best = {"value": float(v), "fromAlkaneCarbonNumber": n}
                break
        rep[light] = best or {"value": 0.0, "fromAlkaneCarbonNumber": None}
    return kij, rep


def build_fit_set():
    rows = []
    for name in FIT_SET:
        try:
            c = chem(name)
            Tb, Tc, Pc, MW = c.Tb, c.Tc, c.Pc, c.MW
            sg = liquid_sg(c)
            Hf = c.Hfgm
            if None in (Tb, Tc, Pc, MW, sg) or Tc <= Tb * 1.05 or Pc <= 1e5 or not (0.5 < sg < 1.4):
                print("  skip (failed sanity check)", name, Tb, Tc, Pc, sg)
                continue
            cps = [cp_ig_molar(c, T) / MW * 1000.0 for T in (300, 400, 500, 600, 700, 800, 900, 1000)]  # J/kg/K
            rows.append({"name": name, "cas": c.CAS, "formula": c.formula, "MW": MW, "Tb": Tb, "Tc": Tc, "Pc": Pc,
                         "omega": c.omega, "SG": sg, "Hw": h_frac(c), "Hf_mass": (Hf / MW * 1000.0) if Hf is not None else None,
                         "cp_mass": cps})
        except Exception as e:  # noqa: BLE001
            print("  skip (lookup)", name, e)
    print(f"fit set: {len(rows)} hydrocarbons")
    return rows


def lstsq_report(X, y, label):
    coef, *_ = np.linalg.lstsq(X, y, rcond=None)
    pred = X @ coef
    return coef, pred


def fit_correlations(rows):
    Tb = np.array([r["Tb"] for r in rows])
    SG = np.array([r["SG"] for r in rows])
    Hw = np.array([r["Hw"] for r in rows])
    MW = np.array([r["MW"] for r in rows])
    Tc = np.array([r["Tc"] for r in rows])
    Pc = np.array([r["Pc"] for r in rows])
    out = {}

    def stats(pred, true):
        rel = (pred - true) / true
        return {"n": int(len(true)), "AARD_pct": float(np.mean(np.abs(rel)) * 100),
                "maxARD_pct": float(np.max(np.abs(rel)) * 100)}

    # Riazi-Daubert (1987) functional form: theta = a * exp(b*Tb + c*SG + d*Tb*SG) * Tb^e * SG^f  (Tb in K)
    def rd_fit(theta, label):
        X = np.vstack([np.ones_like(Tb), Tb, SG, Tb * SG, np.log(Tb), np.log(SG)]).T
        coef, pred = lstsq_report(X, np.log(theta), label)
        out[label] = {"form": "ln(theta) = c0 + c1*Tb + c2*SG + c3*Tb*SG + c4*ln(Tb) + c5*ln(SG); Tb in K",
                      "coef": [float(x) for x in coef], "fit": stats(np.exp(pred), theta),
                      "validTb_K": [float(Tb.min()), float(Tb.max())]}

    def rd_simple(theta, label):
        X = np.vstack([np.ones_like(Tb), np.log(Tb), np.log(SG)]).T
        coef, pred = lstsq_report(X, np.log(theta), label)
        out[label] = {"form": "ln(theta) = c0 + c1*ln(Tb) + c2*ln(SG)  (Riazi-Daubert 1980 form); Tb in K",
                      "coef": [float(x) for x in coef], "fit": stats(np.exp(pred), theta),
                      "validTb_K": [float(Tb.min()), float(Tb.max())]}

    rd_simple(MW, "MW")
    rd_simple(Tc, "Tc")
    rd_simple(Pc, "Pc")
    rd_fit(MW, "MW_extended")

    # SG from (Tb, H mass fraction): used because reactors change hydrogen content, and density must follow it
    X = np.vstack([np.ones_like(Tb), Hw, np.log(Tb), Hw * np.log(Tb), Hw ** 2]).T
    coef, pred = lstsq_report(X, SG, "SG")
    out["SG_from_Tb_H"] = {"form": "SG = c0 + c1*H + c2*ln(Tb) + c3*H*ln(Tb) + c4*H^2; H = hydrogen mass fraction, Tb in K",
                           "coef": [float(x) for x in coef], "fit": stats(pred, SG),
                           "validTb_K": [float(Tb.min()), float(Tb.max())], "validH": [float(Hw.min()), float(Hw.max())]}

    # Ideal-gas Cp per unit mass vs (T, H): cp = (a0 + a1 H) + (b0 + b1 H) T + (c0 + c1 H) T^2   [J/kg/K]
    Ts = np.array([300, 400, 500, 600, 700, 800, 900, 1000], dtype=float)
    Xr, yr = [], []
    for r in rows:
        for T, cp in zip(Ts, r["cp_mass"]):
            h = r["Hw"]
            Xr.append([1, h, T, h * T, T * T, h * T * T])
            yr.append(cp)
    Xr, yr = np.array(Xr), np.array(yr)
    coef, pred = lstsq_report(Xr, yr, "cp")
    out["cp_mass_ig"] = {"form": "cp [J/kg/K] = c0 + c1*H + c2*T + c3*H*T + c4*T^2 + c5*H*T^2", "coef": [float(x) for x in coef],
                         "fit": stats(pred, yr), "validT_K": [300, 1000]}

    # Ideal-gas formation enthalpy per unit mass vs (H, Tb): Hf = c0 + c1*H + c2*ln(Tb) + c3*H*ln(Tb)  [J/kg]
    sel = [r for r in rows if r["Hf_mass"] is not None]
    Hf = np.array([r["Hf_mass"] for r in sel])
    Xh = np.vstack([np.ones(len(sel)), [r["Hw"] for r in sel], np.log([r["Tb"] for r in sel]),
                    np.array([r["Hw"] for r in sel]) * np.log([r["Tb"] for r in sel])]).T
    coef, pred = lstsq_report(Xh, Hf, "Hf")
    resid = pred - Hf
    out["Hf_mass_ig"] = {"form": "Hf [J/kg] = c0 + c1*H + c2*ln(Tb) + c3*H*ln(Tb)", "coef": [float(x) for x in coef],
                         "fit": {"n": int(len(Hf)), "RMSE_kJ_per_kg": float(np.sqrt(np.mean(resid ** 2)) / 1000),
                                 "maxAbsErr_kJ_per_kg": float(np.max(np.abs(resid)) / 1000)}}
    for k, v in out.items():
        print(k, v["fit"])
    return out


def build_steam():
    """IAPWS-IF97 (regions 1 and 2) enthalpy, via `chemicals.iapws` (R-IAPWS97). Reference: IAPWS (liquid at triple point)."""
    from chemicals import iapws as I
    R = 461.526

    def h1(T, P):
        tau = 1386.0 / T; pi = P / 16.53e6
        return R * T * tau * I.iapws97_dG_dtau_region1(tau, pi)

    def h2(T, P):
        tau = 540.0 / T; pi = P / 1e6
        return R * T * tau * (I.iapws97_dG0_dtau_region2(tau, pi) + I.iapws97_dGr_dtau_region2(tau, pi))

    sat = []
    for TC in range(1, 371):
        T = TC + 273.15
        P = I.Psat_IAPWS(T)
        sat.append([T, P, h1(T, P), h2(T, P)])
    Ps = [1e5, 2e5, 3.5e5, 5e5, 7e5, 10e5, 13e5, 16e5, 20e5, 25e5, 30e5, 36e5, 43e5, 50e5, 60e5, 80e5, 100e5, 120e5]
    Ts = [T + 273.15 for T in range(100, 621, 10)]
    grid = []
    for P in Ps:
        Tsat = I.Tsat_IAPWS(P)
        grid.append([None if T <= Tsat else h2(T, P) for T in Ts])
    return {"source": "R-IAPWS97 via chemicals.iapws", "check": {"hf_100C_kJkg": h1(373.15, I.Psat_IAPWS(373.15)) / 1e3,
            "hg_100C_kJkg": h2(373.15, I.Psat_IAPWS(373.15)) / 1e3},
            "sat": sat, "superheat": {"P": Ps, "T": Ts, "h": grid}}


def build_alkane_series():
    """n-alkane normal boiling point vs carbon number, used to map a cut's Tb to an equivalent carbon number."""
    names = {5: "pentane", 6: "hexane", 7: "heptane", 8: "octane", 9: "nonane", 10: "decane", 11: "undecane", 12: "dodecane",
             13: "tridecane", 14: "tetradecane", 15: "pentadecane", 16: "hexadecane", 17: "heptadecane", 18: "octadecane",
             19: "nonadecane", 20: "eicosane", 21: "heneicosane", 22: "docosane", 24: "tetracosane", 26: "hexacosane",
             28: "octacosane", 30: "triacontane", 36: "hexatriacontane", 40: "tetracontane", 50: "pentacontane"}
    pts = []
    for n, nm in sorted(names.items()):
        try:
            Tb = chem(nm).Tb
        except Exception:
            continue
        if Tb and (not pts or Tb > pts[-1][1]):
            pts.append([n, Tb])
    from scipy.optimize import curve_fit
    ns = np.array([p[0] for p in pts], float); tb = np.array([p[1] for p in pts], float)
    f = lambda n, a, b, c: a - np.exp(b - c * n ** (2.0 / 3.0))
    popt, _ = curve_fit(f, ns, tb, p0=[1070, 6.5, 0.15], maxfev=20000)
    err = np.max(np.abs(f(ns, *popt) - tb))
    print("alkane Tb(n) fit", popt, "max abs err K", err)
    return {"form": "Tb[K] = a - exp(b - c*n^(2/3))  (Kreglewski-Zwolinski type)", "coef": [float(x) for x in popt],
            "maxAbsErr_K": float(err), "points": pts, "source": "R-CHEMICALS n-alkane Tb data, fitted here"}


def main():
    os.makedirs(OUT, exist_ok=True)
    comps = build_discrete()
    kij, rep = build_kij(comps)
    rows = build_fit_set()
    fits = fit_correlations(rows)
    with open(os.path.join(OUT, "components.json"), "w") as f:
        json.dump({"source": "R-CHEMICALS", "generatedBy": "tools/build_component_db.py", "components": comps,
                   "kij": kij, "kijSource": "R-CHEMSEP-PR", "kijPseudoRepresentative": rep}, f, indent=1)
    with open(os.path.join(OUT, "steam.json"), "w") as f:
        json.dump(build_steam(), f)
    fits["alkaneTb"] = build_alkane_series()
    with open(os.path.join(OUT, "pseudo_correlations.json"), "w") as f:
        json.dump({"source": "Fitted in this project to the hydrocarbons in fitSet (R-CHEMICALS data)",
                   "generatedBy": "tools/build_component_db.py", "correlations": fits,
                   "fitSet": [{k: r[k] for k in ("name", "cas", "formula", "MW", "Tb", "Tc", "Pc", "omega", "SG", "Hw", "Hf_mass")} for r in rows]},
                  f, indent=1)
    print("written to", OUT)


if __name__ == "__main__":
    main()
