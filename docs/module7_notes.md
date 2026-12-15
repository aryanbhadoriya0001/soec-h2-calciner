# Module 7 - Carbon footprint and preliminary safety (Rev A, draft for review)

Conceptual only. Every number depends on [A]/[O] inputs in `config/plant.yaml`. The engineer verifies equations and assumptions; nothing here is verified.

## 1. Key concepts
- **Boundary.** The Indian standard (S22, S23) is well-to-gate: water treatment, electrolysis, purification, drying, compression. Making the renewable electricity and building the plant are outside. Imported heat counts only if extra fuel is burned to replace it.
- **Equation.** E = e_elec x EF_elec + q_heat x EF_heat + w x EF_water, with EF_elec = (1 - f_ren) EF_grid / (1 - T&D) and EF_heat = EF_fuel x 3.6e-3 / eta.
- **Safety scope.** Parametric hand calculations plus a provisional HAZOP. Not a consequence, SIL or area-classification study.

## 2. Inputs (all in config, tags there)
Threshold 2.0 kgCO2e/kg [L]; grid 0.71 kg/kWh [L, draft]; T&D loss 0 [O]; fuel factors gas 56.1, HFO 77.4, coal 94.6 kg/GJ [L]; boiler efficiencies 0.90/0.88/0.85 [A]; water factor 0 [O]; grey SMR 10.3 [L, range 10-12].

## 3. Results (headline 40 bar case, module 83.3 kg/h)
| Case | kgCO2e/kg | vs 2.0 limit |
|---|---|---|
| SOEC + waste heat, renewable power | 0.00 | pass |
| SOEC + gas-boiler steam, renewable power | 1.60 | pass, margin 0.40 |
| SOEC + HFO-boiler steam | 2.26 | FAIL |
| SOEC + coal-boiler steam | 2.85 | FAIL |
| SOEC electric boiler, PEM, alkaline, renewable power | 0.00 | pass |
| All-grid supply (0.71 kg/kWh, no T&D) | 31 to 41 | FAIL, 3-4x grey |
| Grey SMR benchmark | 10.3 | - |

- SOEC takes 7.12 kWh_th steam per kg, so the replacement-fuel emission factor of the boiler must stay at or below about 78 kgCO2/GJ of boiler heat output to pass with 100 % renewable power.
- The largest grid share that still passes is about 1.3 % for SOEC with gas steam and 5 to 6 % for the electric-boiler SOEC, PEM and alkaline. Grid backup is therefore a compliance risk, not a detail.
- Water at an [A] upper bound of 1 kgCO2e/m3 adds under 0.02 kg/kg.
- Avoided CO2 at the calciner (22 kt/y, 44 modules): 108 to 198 kt/y depending on the fuel displaced and technology (`module7_avoided_emissions.csv`), combustion CO2 only.

## 4. Safety results
- **Leak** at 40 bar, Cd 0.62: 4, 38 and 422 kg/h through 1, 3 and 10 mm holes; dilution air to 25 % LFL is 5,200, 47,000 and 520,000 m3/h. A 10 mm hole releases five times the module's hourly output.
- **Relief**, blocked outlet: required area about 10 mm2 against the smallest standard orifice (71 mm2), so the smallest orifice governs. Fire case OPEN.
- **PEM crossover**: H2 in O2 is 0.50 vol% at full load but 4.8 vol% at 10 % load (above the LFL). Alarm level (25 % LFL) needs at least 49.5 % load, trip level (50 % LFL) at least 24.5 %. This is a turn-down limit for PEM on variable renewables.
- **Inventory**: full vessel about 184 kg per module (22 GJ LHV). One module is 3.7 % of the Seveso lower tier; 44 modules each with its own vessel is 8.1 t, above the 5 t lower tier. Whether the vessels count together depends on site layout and the Indian threshold (OPEN).
- **HAZOP**: 37 rows, 11 nodes, 2 high, 31 medium, 4 low on provisional 1-5 scores. High: H-09 and H-17, air ingress at sub-atmospheric suction.

## 5. Errors and inconsistencies detected
1. Module 4 compressor suction is 0.9 bar(a): air ingress risk (D-029).
2. S2 Table 8 labels 13-65 vol% as "combustion limit" (it is the detonation range) and writes MIE in "MJ" (D-030).
3. The MNRE draft states the averaging period as 12 months in one clause and a financial year in another (S23).
4. Earlier summaries used a grey figure of 10.3; the IEA range is 10-12, so the green advantage is not overstated.

## 6. Verification checklist
- [ ] Hand-check E for SOEC + gas steam: 7.1226 x 56.1 x 3.6e-3 / 0.90 = 1.598.
- [ ] Hand-check the 3 mm leak: W = 0.62 x 7.07e-6 m2 x 4e6 Pa x sqrt(...) = 0.0105 kg/s.
- [ ] Open the notification PDF and confirm 2 kg, boundary and averaging period.
- [ ] Confirm the CEA factor and T&D loss; rerun.
- [ ] Tests: `pytest` 127 passed (22 new).

## 7. Open questions
Refinery steam source; grid backup share and its factor; stack pressure (D-029); fire-case relief and separation distances; India hydrogen hazardous-chemical threshold; vessel code route for H2 service; protective-gas inventory from the vendor.

## 8. Next prerequisites
Module 6B hourly renewable profile (sets the renewable fraction); then Module 8 package tidy and Module 9 report.

## 9. Interview questions
1. Why does a 1.6 kg SOEC pass while an HFO-steamed one fails, with identical electricity?
2. Why does PEM H2-in-O2 rise as load falls, and what does that do to turn-down?
3. Why is the relief valve sized by the smallest orifice rather than by the calculation?
4. What does well-to-gate exclude and why might a lender still ask for it?
