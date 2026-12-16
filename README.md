# Steam-Integrated Green Hydrogen for Alumina Calcination
### Pilot-scale (2 TPD) SOEC design, modular scale-up, and a three-technology comparison (SOEC / PEM / alkaline)

> Status: **All modules done (1 BoD, 2 electrolyzer model, 3 balances, 4 sizing and flowsheet, 5 economics, 6 sensitivity, 6B hourly dispatch on a SYNTHETIC profile, 7 carbon and safety, 8 package and audit, 9 report and summary), Rev A, draft for review**. Conceptual design only.
> Not construction-ready. Public data and generic assumptions only; no plant-specific or confidential data.

## Start here
`docs/report/Report_SOEC_H2_Calciner.pdf` (report), `docs/report/Summary_5_slides.pptx` (summary), `docs/decision_log.md`, `docs/references.md`. Limits: conceptual design, calibrated (not measured) cell curves, synthetic renewable profile, one-engineer HAZOP.

## Problem
Calcination is the largest fuel user in alumina refining. Indian gas suspension calciners (GSC) have
run mostly on heavy fuel oil, with a move toward LSHS and natural gas. This project designs a green
hydrogen supply that partially displaces that fuel, and asks when hydrogen makes sense.

## Approach
Hydrogen from a steam-fed solid oxide electrolyser (SOEC) using refinery high-pressure steam and
renewable power, delivered to a calciner burner. Rio Tinto's Yarwun pilot (2.5 MW PEM) is used as the
industrial validation case; pressurized alkaline is the cost benchmark.

## Fuel ladder compared
HFO/LSHS (baseline) -> natural gas (intermediate) -> H2 blend -> full H2. Direct electrification is a
side comparison. Coal is not a GSC fuel here and appears only as a sensitivity.

## Basis of Design summary (full values in `config/plant.yaml`)
| Item | Value | Tag |
|---|---|---|
| Capacity | 2,000 kg/d net H2 at full load (one module) | Confirmed |
| Technologies | SOEC (main), PEM (Rio validation), alkaline (benchmark) | Confirmed |
| Heat source | Refinery high-pressure steam, conditioned; electric boiler as comparison | Confirmed |
| End user | Gas suspension calciner burner (partial fuel switch) | Confirmed |
| Power | Generic solar-wind hybrid with grid backup | Confirmed |
| Scale-up | n x 2 TPD modules (1, 5, 30 to 44 modules depending on hours) | Assumption |
| Full-load hours | 6,000 h/y | Assumption |
| Product purity | >= 99.9 mol% dry (fuel use) | Assumption |
| Delivery | Low-pressure pipeline, set by burner OEM | Open |
| Storage | 1-2 h buffer | Assumption |

## Fair-comparison rule
All efficiencies: system-level AC kWh/kg H2 at burner pressure, LHV basis, beginning and end of life.
SOEC reported with refinery steam and with an electric boiler.

## Layout
`model/` electrolyzer, balances, sizing, heat integration | `integration/` steam, burner, fuel substitution |
`economics/` CAPEX, OPEX, LCOH, abatement | `flowsheet/` PFD, P&ID | `config/` plant.yaml |
`docs/` decision log, references, report | `data/` public input data | `tests/` | `outputs/`

## Roadmap
Module 1 BoD -> 2 Electrolyzer model -> 3 Balances -> 4 Sizing and flowsheet -> 5 Economics ->
6 Sensitivity -> 6B Hourly dispatch -> 7 Safety and carbon -> 8 Python package -> 9 Report and summary (all done; see `docs/report/`).

## Install and run
```
python -m venv .venv && source .venv/bin/activate
pip install -e .[dev]        # or: pip install -r requirements.txt
python -m model.run_all      # audit + Modules 3, 5, 6, 7 + tests; hashes outputs in outputs/MANIFEST.csv
pytest                       # tests only
python -m model.audit        # checks config/plant.yaml against the data-integrity rules
```
Every number comes from `config/plant.yaml` (tag C confirmed, L literature, A assumption, R reference pack, O open; source ids in `docs/references.md`).
Run from a checkout of the repository: the config path is resolved relative to the code.
