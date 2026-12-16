---
title: "Steam-Integrated Green Hydrogen for Alumina Calcination"
subtitle: "Conceptual design and techno-economic model of a 2 TPD SOEC module, with PEM and alkaline comparisons. Rev A, draft for review"
author: "Aryan Bhadoriya"
date: "December 2026"
---

**Status.** Conceptual design only, not construction-ready. Public data and generic assumptions only; no plant-specific or confidential data. Every parameter is tagged C (confirmed), L (literature), A (assumption) or O (open), with source ids in `docs/references.md`. Generated numbers are not verified by a third party; the engineer must check equations and assumptions before they are quoted.

# 1. Summary

Calcination is the largest fuel user in alumina refining. This project designs one 2 tonne/day (83.3 kg/h net) green-hydrogen module that could displace part of a gas suspension calciner's fuel, and asks when it makes sense. The main technology is a steam-fed solid oxide electrolyser (SOEC) using refinery high-pressure steam and renewable power. A 2.5 MW PEM case (the Rio Tinto Yarwun pilot) is the validation case and pressurised alkaline is the cost benchmark. About 44 modules at 6,000 full-load hours would supply 22 kt of hydrogen a year.

**Main findings (all conceptual):**

1. **Energy.** Per kg of net hydrogen at burner conditions the SOEC with refinery steam needs about 42 kWh of electricity plus 7.1 kWh of heat; alkaline needs 53 kWh and PEM 58 kWh. With heat free, SOEC is the most electricity-efficient. A pinch analysis shows refinery steam covers only the low-temperature heat; the top 30 K of superheat is electric.
2. **Cost.** At today's DOE status CAPEX the SOEC is the most expensive per kg: plant-gate LCOH is 705 INR/kg (SOEC with steam), 797 (SOEC with electric boiler), 551 (PEM) and 369 (alkaline). The SOEC wins only below about 500 USD/kW uninstalled, against 2,500 assumed. Electricity price is not the main lever for the SOEC; capital cost and operating hours are.
3. **Carbon.** With dedicated renewable power the SOEC meets India's 2 kgCO2e/kg limit if its steam comes from waste heat (0) or a gas boiler (1.60), and fails if the steam comes from an HFO boiler (2.26) or coal (2.85). Any grid share above about 1.3 % breaks the limit for the gas-steam SOEC. Fully grid-supplied hydrogen emits 31 to 41 kg/kg, three to four times grey hydrogen.
4. **Safety.** Module 7 found an air-ingress risk at the 0.9 bar(a) compressor suction (rated high in the preliminary HAZOP), a PEM turn-down limit set by hydrogen crossover, and a total inventory of about 8 t for 44 modules, above the Seveso lower tier if counted together.
5. **Renewable supply.** A synthetic hourly profile shows that hours come from oversizing the renewables (and curtailment), and that holding hot standby from the grid destroys compliance.

# 2. Basis of design (Module 1)

| Item | Value | Tag |
|---|---|---|
| Capacity | 2,000 kg/day net H2 at full load, one module | C |
| Technologies | SOEC (main), PEM (Rio validation), alkaline (benchmark) | C |
| Heat | Refinery HP steam, conditioned; electric boiler as comparison | C |
| End use | Gas suspension calciner, partial fuel switch | C |
| Power | Solar-wind hybrid with grid backup | C |
| Scale-up | n x 2 TPD; about 44 modules for 22 kt/y at 6,000 h | A |
| Full-load hours | 6,000 h/y | A |
| Purity | at least 99.9 mol% dry | A |
| Delivery | pipeline pressure set by the burner OEM (10 bar used) | O |

All efficiencies are system-level AC kWh/kg at burner pressure on an LHV basis (LHV of H2 = 120 MJ/kg). SOEC is reported with steam and with an electric boiler. Theoretical water use (about 9 kg/kg) is kept apart from actual plant use.

# 3. Electrolyser model (Module 2)

The cell voltage is V = E_Nernst + activation + ohmic + concentration. The reversible voltage is 1.229 V and the thermoneutral voltage 1.481 V (liquid water); specific energy is 26.59 kWh/kg times the cell voltage. Faraday's law gives I = 2F x n_H2, or 2.216 MA for 2 TPD. The operating points are calibrated, not measured: SOEC 1.30 V at 0.75 A/cm2 and 750 C, PEM 2.0 V at 2 A/cm2, alkaline 1.78 V at 0.4 A/cm2. A PEM 2.5 MW validation test compares the model with the Rio Tinto Yarwun published range (a weak, one-sided check; see the limits).

![Calibrated polarization curves (Module 2)](../../outputs/module2_polarization.png){ width=5.6in }


# 4. Mass and energy balances (Module 3)

Mass closes to 1e-6 relative error for H2, O2 and H2O. Per kg of net hydrogen: SOEC with HP steam 39.8 kWh electric plus 7.1 kWh thermal; SOEC with electric boiler 47.0; alkaline 53.1; PEM 58.3 kWh. LHV system efficiencies (electricity only) are 84 %, 71 %, 63 % and 57 % respectively. Raw water use is 12.2 kg per kg net against 8.9 kg per kg theoretical. The heat cascade shows HP steam covers only the heat below about 150 C.

![Energy per kg and the SOEC heat cascade (Module 3)](../../outputs/module3_energy_and_cascade.png){ width=6.3in }


# 5. Process design and sizing (Module 4)

The plant is 109 stacks in 10 hot boxes (about 327 m2 of active area), a 3.18 MW rectifier, about 600 m2 of high-temperature recuperators (the large hardware, screening accuracy plus or minus 50 %), a four-stage 203 kW compressor to 40 bar, a TSA dryer placed after compression (140 kg of sieve per bed against 6.8 t before compression), and a 61 m3 storage vessel at 40 bar holding 125 kg usable. Including compression, the SOEC electric advantage over alkaline shrinks to about 8 % for the electric-boiler case.

![Process flow diagram (Module 4)](../../outputs/module4_pfd.png){ width=6.4in }


![Conceptual P&ID with proposed instruments and trips](../../outputs/pid_conceptual.png){ width=5.6in }


# 6. Economics (Module 5)

LCOH is the sum of discounted costs over the sum of discounted hydrogen, in real money, at a 10 % discount rate over 25 years, with 500,000 kg/y per module. CAPEX is built from DOE Hydrogen Shot status values (SOEC 2,500, PEM 1,000, alkaline 500 USD/kW uninstalled) with installation 1.4, engineering 15 % and contingency 20 % as assumptions. Base prices are assumptions: electricity 4 INR/kWh, steam 800 INR/GJ, water 40 INR/m3, 85 INR/USD.

| Technology | CAPEX (MINR) | LCOH plant gate (INR/kg) |
|---|---|---|
| SOEC, HP steam | 1,620 | 705 |
| SOEC, electric boiler | 1,890 | 797 |
| PEM | 919 | 551 |
| Alkaline | 442 | 369 |

![LCOH breakdown by cost component (Module 5)](../../outputs/module5_lcoh_breakdown.png){ width=5.8in }


# 7. Sensitivity (Module 6)

One-at-a-time ranges (all assumptions except the DOE-based CAPEX points) show that the SOEC is a capital story and alkaline an energy story. Full-load hours swing the SOEC by 572 INR/kg (alkaline 161); installation factor 260; electrolyser CAPEX 252; discount rate 213; electricity price only 153 (alkaline 194). A reduction path (CAPEX to 950 USD/kW, 40,000 h stack life, 8,000 h, 3 INR/kWh, free steam) takes the SOEC from 705 to 310 INR/kg, but alkaline with the same hours and power price reaches 282.

![Tornado chart, SOEC with HP steam (Module 6)](../../outputs/module6_tornado.png){ width=5.6in }


![SOEC cost-reduction path against alkaline (Module 6)](../../outputs/module6_reduction_path.png){ width=5.6in }


# 8. Renewable supply and dispatch (Module 6B, synthetic profile)

No public hourly profile could be loaded, so a synthetic solar and wind profile (fixed seed, mean capacity factors 0.19 and 0.22) was used. It shows method and trends, not site values. With 2x solar and 1x wind and renewable-only operation the SOEC gets about 4,100 equivalent full-load hours with no grid energy (1.60 kgCO2e/kg) but about 400 starts a year. Holding minimum load from the grid adds hours but raises the grid share to 21 % and the emissions to 7.9 kgCO2e/kg. The LCOH in this module excludes the cost of oversized renewables and curtailment.

![Hours versus grid share, synthetic profile (Module 6B)](../../outputs/module6b_hours_vs_grid.png){ width=5.6in }


# 9. Carbon footprint (Module 7)

The boundary follows the Green Hydrogen Standard for India: well-to-gate, covering water treatment, electrolysis, purification, drying and compression; generation of the renewable power and capital goods are outside it. Emissions are E = e_elec x EF_elec + q_heat x EF_heat + w x EF_water, with the heat counted at the replacement fuel (IPCC defaults: gas 56.1, HFO 77.4, coal 94.6 kgCO2/GJ). The grid factor of 0.71 kg/kWh comes from the MNRE draft methodology; the transmission-loss correction is open, so grid results are lower bounds.

| Case (renewable power) | kgCO2e/kg | vs 2.0 limit |
|---|---|---|
| SOEC, waste heat | 0.00 | pass |
| SOEC, gas-boiler steam | 1.60 | pass |
| SOEC, HFO-boiler steam | 2.26 | fail |
| SOEC, coal-boiler steam | 2.85 | fail |
| SOEC electric boiler, PEM, alkaline | 0.00 | pass |
| All-grid supply | 31 to 41 | fail |
| Grey hydrogen (SMR) | 10.3 | benchmark |

At the 22 kt/y scale the combustion CO2 avoided at the calciner is about 108 to 198 kt/y depending on the fuel displaced and the technology.

![Emissions by case against the 2 kg limit (Module 7)](../../outputs/module7_carbon.png){ width=5.8in }


# 10. Preliminary safety review (Module 7)

Hydrogen is flammable at 4 to 75 vol% in air, detonable at 13 to 65 vol%, with a minimum ignition energy of about 0.017 mJ. Calculated at 40 bar with a discharge coefficient of 0.62, a 1, 3 or 10 mm hole releases 4, 38 or 422 kg/h; a 10 mm hole is five times the module's hourly output. The blocked-outlet relief area is about 10 mm2, so the smallest standard orifice (71 mm2) governs; the fire case is open. In PEM, hydrogen in the oxygen stream is 0.5 vol% at full load but 4.8 vol% at 10 % load, so PEM needs at least about 25 % load to stay under the 50 % LFL trip level. A full vessel holds about 184 kg (22 GJ); 44 modules together hold about 8.1 t against a 5 t Seveso III lower tier (the Indian threshold is not verified).

The preliminary HAZOP has 37 rows over 11 nodes (2 high, 31 medium, 4 low on provisional 1-5 scores by one engineer). The two high rows are air ingress at the sub-atmospheric compressor suction (decision D-029): fix by a pressurised SOEC or by adding a low-suction trip, an O2 analyser and welded joints.

![PEM crossover versus load and leak release rate (Module 7)](../../outputs/module7_safety.png){ width=6.0in }


# 11. Python framework and audit (Module 8)

The model is a config-driven Python package: inputs, calculations, reports and plotting are separate modules; every parameter comes from `config/plant.yaml` with a tag and source id; inputs are validated; calculations are logged; outputs reproduce from the config alone. `python -m model.audit` enforces the tagging rules (it found five literature values without a source; three were downgraded to assumptions). `python -m model.run_all` runs the audit, the module scripts and the tests and hashes every output table; two runs give identical hashes. The suite has 139 tests, including Faraday's law against a hand calculation, mass-balance closure, modular scaling and the Rio Tinto validation.

# 12. Limits and open items

- **Not verified.** All numbers are conceptual. Calibrated cell curves are not measured data. The Rio Tinto validation is weak and one-sided.
- **Costs.** CAPEX is from DOE status values plus assumed factors, not vendor quotes. Costs are real, pre-tax, with no subsidy or carbon value. Hours and power price are not coupled in the cost model; Module 6B excludes oversizing cost.
- **Synthetic profile.** Module 6B hours and grid shares are not site values.
- **Carbon.** The MNRE methodology used is a draft, the notification PDF was not read, the latest CEA grid factor and T&D loss are open, and the water term is zero pending MNRE guidance.
- **Safety.** The HAZOP is a single-engineer desk exercise. Fire-case relief, separation distances, consequence modelling, SIL targets, the Indian hydrogen threshold and the vessel code route for hydrogen service are open. Standards named in the register (ISO 22734, NFPA 2, IEC 60079, API 520/521/526, ASME B31.12 and VIII) have not been checked clause by clause.
- **Open inputs from the user.** Refinery steam source, base electricity price, discount rate and steam value, a real hourly renewable profile, and the employer publishing-policy check.

# Appendix A. Equipment list (Module 4)

| Tag | Equipment | Size |
|---|---|---|
| W-101 | RO + EDI demineralisation | permeate 763 kg/h; RO area 38 m2 |
| TK-101 | Demin water tank | 3.1 m3 (4 h) |
| PRDS-101 | HP steam pressure-reducing/desuperheating station | 1060 kg/h at 10 bar (OPEN) |
| E-101 | HP steam heater / boiler | 594 kW; 6 m2 incl. margin |
| E-102 | High-temperature recuperators (steam, H2, air) | 899 kW; 599 m2 incl. margin |
| H-101 | Electric trim superheater | 70 kW |
| R-101 | SOEC stacks in hot boxes | 109 stacks, 10 hot boxes, 327 m2 active area |
| RC-101 | Rectifier / transformer | 3.18 MW DC rating |
| E-103 | Cathode gas cooler / condenser | 183 kW; 110 m2 |
| V-101 | Cathode knock-out drum | D 0.30 m x H 0.90 m, 0.1 m3 |
| K-101 | H2 recycle blower | 178 m3/h; 0.9 kW |
| K-102 | Sweep-air blower | 1626 m3/h; 8.3 kW |
| C-101 | H2 compressor | 4 stages, PR 44.4, 203 kW electric incl. margin |
| D-101 | H2 dryer (2-bed TSA) | 140 kg sieve, 0.20 m3 per bed |
| TK-102 | H2 storage | 61 m3, D 3.0 m, L 8.9 m; wall 58 mm |
| CT-101 | Cooling tower and pumps | 31 m3/h; 358 kW rejected |

# Appendix B. Key decisions

The full log (D-001 to D-036) is in `docs/decision_log.md`. The main ones: comparison basis is system AC kWh/kg on LHV at burner pressure; dryer after compression; CAPEX from DOE status values (D-017); finding that the SOEC loses on cost at status CAPEX (D-020); SOEC is capital-driven and alkaline energy-driven (D-023); carbon boundary and steam source (D-025, D-026); the 0.9 bar(a) suction issue (D-029); synthetic profile (D-034).

# Appendix C. Sources

The full source list S1 to S32 with grades is in `docs/references.md`. Principal sources: US DOE Hydrogen Shot water electrolysis assessment (S18); Rio Tinto and Sumitomo Yarwun pilot report (S8); ISPT SOEC report and Sunfire data (S10); NIST WebBook (S12); IPCC 2006 default factors through EU Regulation 2018/2066 Annex VI (S25); IEA Global Hydrogen Review 2024 (S26); MNRE Green Hydrogen Standard and certification scheme (S22, S23).
