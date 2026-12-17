"""Cross-validation fixtures for the TypeScript EOS, computed with the independent `thermo` library
(PRMIX / SRKMIX by C. Bell, R-CHEMICALS) using the SAME critical constants as src/sim/data/components.json.
Run: python tools/make_thermo_fixtures.py  ->  tests/fixtures/thermo_fixtures.json"""
import json, os
from thermo.eos_mix import PRMIX, SRKMIX
from thermo.eos import PR
HERE = os.path.dirname(os.path.abspath(__file__))
db = {c["id"]: c for c in json.load(open(os.path.join(HERE, "..", "src", "sim", "data", "components.json")))["components"]}
out = {"source": "thermo.eos_mix PRMIX/SRKMIX (R-CHEMICALS)", "cases": []}
cases = [
    (["CH4", "C2H6", "C3H8", "nC6"], [0.4, 0.2, 0.2, 0.2], 300.0, 30e5),
    (["H2", "CH4", "C3H8", "BZ", "TOL"], [0.5, 0.2, 0.1, 0.1, 0.1], 350.0, 20e5),
    (["CO2", "H2S", "CH4", "nC7"], [0.1, 0.1, 0.5, 0.3], 320.0, 50e5),
]
for eos_name, cls in (("PR", PRMIX), ("SRK", SRKMIX)):
    for ids, zs, T, P in cases:
        Tcs = [db[i]["Tc"] for i in ids]; Pcs = [db[i]["Pc"] for i in ids]; ws = [db[i]["omega"] for i in ids]
        e = cls(Tcs=Tcs, Pcs=Pcs, omegas=ws, zs=zs, kijs=[[0] * len(ids) for _ in ids], T=T, P=P)
        rec = {"eos": eos_name, "ids": ids, "z": zs, "T": T, "P": P}
        for ph in ("l", "g"):
            if hasattr(e, f"Z_{ph}"):
                rec[f"Z_{ph}"] = getattr(e, f"Z_{ph}")
                rec[f"lnphi_{ph}"] = list(getattr(e, f"lnphis_{ph}"))
                rec[f"Hdep_{ph}"] = getattr(e, f"H_dep_{ph}")
        out["cases"].append(rec)
# pure-component PR vapour pressures (thermo's PR Psat solver) at several T
out["psat"] = []
for i, T in (("C3H8", 300.0), ("nC6", 340.0), ("BZ", 353.0), ("nC4", 280.0)):
    c = db[i]
    out["psat"].append({"id": i, "T": T, "Psat_PR": PR(Tc=c["Tc"], Pc=c["Pc"], omega=c["omega"], T=T, P=1e5).Psat(T)})
json.dump(out, open(os.path.join(HERE, "..", "tests", "fixtures", "thermo_fixtures.json"), "w"), indent=1)
print("cases", len(out["cases"]), out["psat"])
