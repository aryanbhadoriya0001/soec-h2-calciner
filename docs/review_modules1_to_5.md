# Review of Modules 1 to 5 (audit before Module 6)
Method: ran the full test suite, searched config for keys the code never reads, checked the CLAUDE.md required-test list, cross-checked numbers between modules and against sources, and re-read the open items. 105 tests pass after the fixes below.

## Defects found and fixed
| # | Finding | Fix |
|---|---|---|
| 1 | **Required validation test missing:** CLAUDE.md asks for the PEM 2.5 MW case to be compared with the Rio Tinto Yarwun published range. No such test existed (only a HIAT datasheet check). | Added `test_rio_tinto_yarwun_pem_validation`. Model PEM stack at 53.3 kWh/kg could make 411 t/y at 2.5 MW running 8,760 h. Published design capacity 250-300 t/y (ARENA project page, S8) implies a 61-73 % average load factor, which is plausible. **Weak, one-sided check:** the figure is a design capacity, not a measured output, and the primary commissioning report is still unread. |
| 2 | `rated_power: 2.5e6` in the config was read as **text**, not a number (PyYAML needs `2.5e+6`). Same trap bit the labour cost in Module 5. | Wrote 2500000; added `test_no_numeric_strings_in_config` to catch any future case. |
| 3 | `economics.construction_years` was in the config but **not used**, which falsely suggests construction time is modelled. | The model now raises an error if it is not 1. |
| 4 | Two unused config keys (`margins.pump_blower_power`, `water_treatment.steam_generator_pressure_bar`) implied margins and sizing that were never applied. | Removed. |
| 5 | Config `constants` (F, LHV, HHV, molar masses) are not read by the code, which hard-codes its own copies. Drift risk. | Added `test_config_constants_match_code`. |
| 6 | Full-load hours above 8,760 were not rejected. | Validation added. |

## Cross-checks that passed
- SOEC with HP steam: 39.8 kWh_e + 7.1 kWh_th = 46.9 kWh/kg total energy, against the DOE status O-SOEC system energy of 47 kWh/kg (S18, which includes heat). Agrees within 0.3 %.
- Saturated-steam table values in `balances.py` (T_sat and latent heat at 10/20/40 bar) agree with my recollection of IAPWS-IF97 to better than 0.05 K and 0.1 %. Still to be verified against an official table (S14).
- Alkaline LCOH 369 INR/kg sits next to the press-reported refinery bids of 387-397 INR/kg. A plausibility check only (different scale, secondary source).
- Mass and element balances close to 1e-6; Faraday, compressor, storage wall and LMTD match hand calculations (tests).

## Still open or weak (not fixed, carried forward)
1. **Auxiliaries (D-013):** 3.2 kWh/kg assumed against 0.39 bottom-up for the SOEC. About 2.8 kWh/kg (about 6 % of SOEC energy). Module 6 shows this is inside the specific-energy range and does not change any ranking.
2. **DOE cost basis (S18):** dollar year, kW basis and system boundary are not stated in the table; SOEC stack share (300 of 2,500 USD/kW) looks low. Stack replacement cost for the SOEC may be understated.
3. **Headline pressures are placeholders:** HP steam 10 bar, burner 10 bar, storage 40 bar (all open). `hp_bar = 10` and the label "HP steam 10 bar" are hard-coded in the flowsheet, so changing the steam header needs code edits, not just config.
4. **Pressurised SOEC (D-015)** not evaluated.
5. **Press sources** (tender bids, 2 USD/kg goal, solar tariffs) are tier B/C. The Indian Green Hydrogen Standard threshold (about 2 kgCO2e/kg per press) was not read in the notification itself; Module 7 must.
6. **Availability** (0.95 in config) is deliberately unused (D-016); hours are treated as full-load equivalents.
7. **Reference cell voltages and calibration points** (Module 2) are assumptions that shape every energy figure; replace with vendor curves when available.
