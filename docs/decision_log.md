# Decision log
| ID | Date | Decision | Alternatives rejected / notes | Status |
|---|---|---|---|---|
| D-001 | 2026-12-12 | Capacity 2 TPD net H2, one module | 1 TPD (too small for one commercial SOEC module class) | Confirmed |
| D-002 | 2026-12-12 | Main technology SOEC; PEM = Rio validation; alkaline = benchmark; final 3-way comparison | PEM-only (common); AEM (module size) | Confirmed |
| D-003 | 2026-12-12 | Heat: refinery high-pressure steam, conditioned; electric boiler comparison | Low-pressure steam | Confirmed |
| D-004 | 2026-12-12 | End use: gas suspension calciner, partial fuel switch | Trailer delivery (200 bar) | Confirmed |
| D-005 | 2026-12-12 | Fuel ladder HFO/LSHS -> NG -> H2; coal dropped as baseline | Coal baseline (not a GSC fuel in India) | Confirmed |
| D-006 | 2026-12-12 | Power: generic solar-wind hybrid with grid backup | Site-specific state | Confirmed |
| D-007 | 2026-12-12 | Public data and generic assumptions only | Plant-specific data | Confirmed |
| D-008 | 2026-12-12 | Efficiency reported system-level AC, LHV, BOL and EOL; SOEC with steam and with electric boiler | Stack-only comparison | Confirmed |
| D-009 | 2026-12-12 | Module 3 basis: 0.5 % H2 loss, 30 K min approach, 75 % utilisation, 40 % O2 anode sweep, all [A] | Alkaline faradaic loss is parasitic current, not gas crossover | Draft |
| D-010 | 2026-12-12 | HP steam covers low-temperature duty only; top 30 K of superheat is electric or recovered; header pressure 10-40 bar gives same result | Treat HP steam as a full heat source (wrong above T_sat) | Draft |
| D-011 | 2026-12-12 | Correction to D-001 scale-up: 22 kt H2/y needs about 30 modules at 8,760 h but about 44 at 6,000 full-load hours | "about 30 modules" stated without hours | Corrected |
| D-012 | 2026-12-12 | Dry H2 after compression (at storage pressure); TSA dryer, 2 beds | Dry at 0.9 bar: about 6.8 t sieve per bed | Draft |
| D-013 | 2026-12-12 | Keep auxiliary assumptions 3.2 / 3.0 / 3.0 kWh/kg for all three until all are built up bottom-up; SOEC bottom-up gives 0.39 (incomplete) | Use 0.39 for SOEC only (biases comparison) | Draft |
| D-014 | 2026-12-12 | Comparison basis now includes compression to storage pressure; headline storage 40 bar, burner 10 bar (both OPEN) | Compare at stack outlet pressure (hides compression) | Draft |
| D-015 | 2026-12-12 | Evaluate a pressurised SOEC option (Module 4B) before fixing the 1 bar base case | Fix 1 bar permanently | Open |
| D-016 | 2026-12-12 | Full-load hours (6,000) already include availability; no second 0.95 factor. Annual H2 = 83.3 kg/h x 6,000 h = 500 t | Multiply by 0.95 (double counts) | Draft |
| D-017 | 2026-12-12 | CAPEX base = DOE Hydrogen Shot Table 2 status values (USD/kW uninstalled): SOEC 2,500, PEM 1,000, alkaline 500; stack replacement uses DOE stack cost, life and degradation | Invented vendor prices; fractions of one reference | Draft |
| D-018 | 2026-12-12 | Compression, storage vessel and other BOP added outside the DOE system boundary as [A] placeholders; installation 1.4, engineering 15 %, contingency 20 % | Single lumped factor | Draft |
| D-019 | 2026-12-12 | Base prices [A]/[O]: electricity 4 INR/kWh, steam 800 INR/GJ, water 40 INR/m3, discount 10 % real, 85 INR/USD, O&M 3 %, 6 staff | Press solar-only tariff 2.5-3 INR/kWh as base (excludes firming) | Draft, need user approval |
| D-020 | 2026-12-12 | Finding: at DOE status CAPEX the SOEC is the most expensive per kg (705 vs 369 INR/kg alkaline); break-even about 500 USD/kW | Claim an SOEC cost advantage from efficiency alone | Draft |
| D-021 | 2026-12-15 | Audit of Modules 1-5: added Rio PEM validation test (weak, one-sided), config-vs-code constant test, numeric-string guard, construction-year and hours guards; removed 2 unused config keys | Leave as is | Done |
| D-022 | 2026-12-15 | Sensitivity by one-at-a-time tornado; capacity factor and annual hours treated as one lever; ranges [A] in config | Monte Carlo (no sourced distributions yet) | Draft |
| D-023 | 2026-12-15 | Finding: SOEC LCOH is capital-driven (hours, installation, CAPEX, financing), alkaline is energy-driven (electricity first); full reduction path leaves SOEC 310 vs alkaline 282 INR/kg | Claim SOEC wins on cost from efficiency | Draft |
| D-024 | 2026-12-15 | Open: couple operating hours to electricity price with an hourly renewable profile (Module 6B); flowsheet steam header is hard-coded at 10 bar | Ignore coupling | Open |

| D-025 | 2026-12-15 | Carbon boundary = the standard's well-to-gate boundary (water treatment, electrolysis, purification, drying, compression); renewable generation and capital goods outside; imported heat counted at the replacement fuel | Cradle-to-gate LCA including equipment | Draft |
| D-026 | 2026-12-15 | Refinery steam source is OPEN; base is a natural-gas boiler [O]. Results: gas 1.60, HFO 2.26, coal 2.85 kgCO2e/kg, waste heat 0. HFO and coal steam FAIL the 2 kg limit even with 100 % renewable power | Assume steam is free of emissions | Open |
| D-027 | 2026-12-15 | Grid supply is a comparison case only; T&D loss is open (0 used), so grid results are a lower bound. Grid factor 0.71 kg/kWh from the MNRE draft methodology; latest CEA value not read. All-grid cases give 31 to 41 kg/kg, 3 to 4 times grey | Treat grid backup as compliant | Open |
| D-028 | 2026-12-15 | Safety scope: parametric leak, dilution, blocked-outlet relief, PEM crossover, inventory, 37-row provisional HAZOP by one engineer. OPEN: fire-case relief, separation distances, consequence modelling, SIL, India MSIHC hydrogen threshold, vessel code route for H2 | Present as a completed HAZOP | Draft |
| D-029 | 2026-12-15 | Finding: Module 4 compressor suction is 0.9 bar(a), below atmospheric, so air can enter the H2 side (HAZOP H-09, H-17, scored high). Fix by a pressurised SOEC (D-015) or add a low-suction trip, O2 analyser and welded joints | Ignore | Open, needs decision |
| D-030 | 2026-12-15 | Project paper S2 Table 8 labels the 13 to 65 vol% range "combustion limit" (it is the detonation range) and writes MIE in "MJ" (should be mJ); the project uses 4 to 75 flammable, 13 to 65 detonation, 0.017 mJ | Copy S2 | Done |

| D-031 | 2026-12-16 | Config audit (model/audit.py) enforces the data-integrity rules: tag on every parameter, source id on every [L]/[R], every id exists in references.md. First run found 5 [L] values without a source: two now cite S17, three downgraded to [A] (alkaline temperature 80 C, steel density 7850, H2 gamma 1.41) until a citation is checked | Leave the L tags | Done |
| D-032 | 2026-12-16 | Reproducibility: `python -m model.run_all` runs audit, Modules 3, 5, 6, 7 and the tests in fresh processes and hashes every output CSV in outputs/MANIFEST.csv; two runs give identical hashes | Hand-run scripts | Done |
| D-033 | 2026-12-16 | Packaging: pyproject.toml (pip install -e .), commands soec-run and soec-audit; unused pyomo and highspy removed from requirements. No CI workflow yet (pushing workflow files needs extra GitHub permission) | Keep unused dependencies | Done |

| D-034 | 2026-12-16 | Module 6B uses a SYNTHETIC hourly solar+wind profile (fixed seed, [A] parameters) because no public hourly data could be loaded; every output says SYNTHETIC; CSV loader ready for real data | Present synthetic hours as site results | Open until real data |
| D-035 | 2026-12-16 | Finding (synthetic): grid-held minimum load adds hours but gives 7 to 19 kgCO2e/kg for the gas-steam SOEC; hot standby must not come from the grid if the 2 kg limit is to hold | Grid backup for hot standby | Draft |
| D-036 | 2026-12-16 | 6B LCOH excludes the cost of oversized renewables and curtailment (base power price kept); stated as a limit | Hide the limit | Draft |

| D-037 | 2026-12-16 | Module 9 deliverables: 11-page report (PDF/DOCX), 5-slide summary, conceptual P&ID, LinkedIn draft; all stated as conceptual, drafts for review | Claim construction-ready drawings | Draft |

## Open items
HP steam pressure/temperature (Module 3: 10 bar looks enough, confirm); burner delivery pressure and H2 blend limit; stack life and degradation (sourced);
Confirm DOE numbers against the PDF; electricity price, discount rate, steam value, FX (D-019); renewable profile data; HFO/gas price for the fuel comparison; vendor quotes for SOEC, compressor, vessel.
Carbon and safety (Module 7): steam source; T&D loss and latest CEA factor; MNRE notification PDF and final certification text; water emission guideline; India MSIHC hydrogen threshold; fire-case relief and separation distances; stack pressure (D-029).
