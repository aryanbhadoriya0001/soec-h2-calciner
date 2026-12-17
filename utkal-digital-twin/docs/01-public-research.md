# 01 - Public research: what is known about the Utkal refinery

Research date: 2026-12-17. Method: web search over company, supplier, regulator and ICSOBA sources.
**Limitation:** the research environment could not open the PDFs directly (company, MoEFCC, ICSOBA and
AlCircle hosts were blocked). Facts below come from search-engine extracts of those documents.
Each one must be checked against the original document before it is called "verified" in the app.
Checking them is task T1 in `07-learning-phase1.md`.

## 1. Identity and history
| Fact | Value | Tag | Source |
|---|---|---|---|
| Owner | Utkal Alumina International Ltd, 100% subsidiary of Hindalco (Aditya Birla Group) | [P] | P01, P05 |
| Location | Doraguda, Kashipur block, Rayagada district, Odisha | [P] | P01, P07 |
| Project origin | Conceived 1992-93 (Alcan, INDAL, Tata, Norsk Hydro); Tata exited 1999; Norsk Hydro exited 2001; Hindalco took full ownership later (dates for the Alcan stake conflict: 2007/08 vs 2011) | [S] | S01, P08 |
| Original pre-feasibility | Engineers India Ltd, 1991 (1.0 to 1.5 Mtpa; 50-90 MW cogeneration) | [S] | S01 |
| Process technology | Bayer process; technology from Rio Tinto Alcan | [P] | P02 |
| Commissioning | 1.5 Mtpa greenfield refinery commissioned 2013-14 | [P] | P08, P06 |

## 2. Capacity (sources conflict, by date)
| Fact | Value | Tag | Source |
|---|---|---|---|
| Original capacity | 1.5 Mtpa alumina | [P] | P05, P08 |
| 0.5 Mtpa brownfield expansion (FLSmidth EPC contract 2019; L&T construction) | 1.5 -> 2.0 Mtpa, commissioned Aug 2021 | [P]/[S] | P04, S02 |
| Company profile figure | 2.12 Mtpa | [P] | P01 |
| Baphlimali mine page figure | 2.27 Mtpa refinery project | [P] | P07 |
| Trade press | about 2.6 Mtpa after staged debottlenecking | [S] | S03 |
| Environmental clearance (EC) | 1.5 -> 3.0 Mtpa refinery, cogeneration 90 -> 150 MW; MoEFCC file J-11011/753/2007-IA.II(I), EC dated 25.06.2018 | [P] | P03 |

**Model decision [A]:** use **2.0 Mtpa** as the twin's design basis. It is a round, verified
stage (GEA, FLSmidth, L&T all cite 1.5 -> 2.0). The simulation exposes capacity as a variable, so
2.12 to 3.0 Mtpa can be explored without claiming the current nameplate.

## 3. Bauxite supply
| Fact | Value | Tag | Source |
|---|---|---|---|
| Mine | Baphlimali bauxite mine (captive), lease valid to Feb 2048 | [P] | P01, P07 |
| Mine capacity | 8.5 Mtpa (EC); profile says 8 Mtpa | [P] | P07, P01 |
| Transport | Long-distance overland conveyor, about 18 km (EC documents: 18.11 km) | [P] | P01, P03 |
| Conveyor supplier | TAKRAF | [P] | P10 |
| Conveyor arrangement | Two single-flight conveyors, 14.5 km and 3.6 km; about 250 m drop; about 45 crossings | [P] | P10 |
| Conveyor capacity | 2,850 t/h design per flight; 1,500 t/h demonstrated in performance tests | [P] | P10 |
| Belt and curves | Steel-cord belting (ST2000 and ST4000); horizontal curve radii 2,500 m (one zone 1,800 m); carry idler spacing 2.25 m on curves | [P] | P10 |
| Original design basis | 4.5 Mt/y bauxite for the 1.5 Mtpa refinery | [P] | P10 |
| Primary crushing | Crushed at the mine end before the conveyor ("primary crushed bauxite") | [P] | P03 |
| Bauxite type | East Coast (Eastern Ghats) lateritic, khondalite-hosted plateau bauxite; gibbsitic (inferred from low-temperature digestion) | [P]/[L] | P11, P12 |
| Bauxite assay | Not found in public extracts | [O] | - |

Inference [A]: 4.5 Mt/y for 1.5 Mtpa gives **3.0 t bauxite per t alumina**, probably wet tonnes with
a design margin. The model uses 2.9 t dry bauxite per t alumina (range 2.6 to 3.2).

## 4. Process configuration (what has been published)
| Area | Public fact | Tag | Source |
|---|---|---|---|
| Grinding | FLSmidth received bauxite grinding and mud washing orders (2009) | [S] | S04 |
| Digestion | **3 low-temperature digestion circuits**; a digestion circuit consumes about **75 t/h steam**; low-pressure flash steam partly vented through relief tanks (a heat recovery opportunity) | [P] | P12 |
| Digestion (expansion unit) | 1 digestion unit with **4 digester vessels, 2 sets of heaters, 4 flash vessels** | [P] | P13 |
| Clarification and washing | Mud washing equipment (FLSmidth, 2009); count and type of decanters/washers not found | [S]/[O] | S04 |
| Residue filtration | **Red Mud Filtration Unit**, high-pressure filters, cake about **78-79% solids**; filtrate returned to process | [P] | P03, P14 |
| Residue disposal | **Dry mud stacking** in on-site ponds lined with clay and **1.5 mm HDPE**, sub-soil drainage collection and reuse; gabion walls; stacking in Pond-B (2024) | [P] | P03, P14 |
| Precipitation (expansion unit) | 10 precipitation tanks | [P] | P13 |
| Evaporation | GEA **multi-stage falling-film evaporators**; two lines of **310 t/h** each (commissioned 2013) plus a third line ordered 2020 | [P] | P05 |
| Calcination | **Gas Suspension Calciners (GSC)**, FLSmidth technology; GSC and coal handling ordered 2008; reported as **2 x 2,500 t/d** (upgradeable to 3,300 t/d); a **Line-3** exists with modified cyclones | [P]/[S] | P15, P16, S05, S06 |
| GSC operation | Single-pass circuit operating below atmospheric pressure | [P] | P16 |
| Power and steam | Captive coal-fired **cogeneration plant 90 MW** (EC allows 150 MW) | [P]/[S] | P02, P03, S07 |
| Water | Zero discharge from red mud ponds except monsoon rain; source river not found | [P]/[O] | P03 |

## 5. Not found in public sources (marked OPEN)
- Bauxite assay (Al2O3 total and available, reactive silica, Fe2O3, TiO2, boehmite).
- Digestion temperature and pressure (only "low temperature" is public; literature range 140-150 degC).
- Number and type of decanters, washers, security filters, precipitators (whole plant), hydrocyclones.
- Number of evaporation effects, steam pressures, condensate arrangement.
- Liquor chemistry (caustic concentration, A/C ratios), precipitation temperatures, yield.
- Calciner fuel today (coal-derived gas, fuel oil or natural gas), specific heat consumption.
- Boiler type, pressure and turbine arrangement of the 90 MW cogeneration plant.
- Raw water source, cooling tower count, lime and caustic consumption, plot plan.

These are filled in the model with **generic literature values [L]** or **illustrative assumptions
[A]**. Each such value is labelled in the app UI.

## 6. Do not confuse
- **Aditya Alumina** (a separate Hindalco project at Kansariguda, Rayagada; 3.0 Mtpa PFR, 2020) is
  not Utkal. A pre-feasibility report found online belongs to that project.
- **Hirakud** (Hindalco smelter and power plant, Sambalpur) has CFBC boilers; do not assign them to Utkal.
- **Vedanta Lanjigarh** (Kalahandi) and **NALCO Damanjodi** (Koraput) are other Odisha refineries.
- An Indian Bureau of Mines inspection file found online has "Baphlimali" and "NALCO" in its file
  name. It was not opened and is not used. Check whose lease it describes before citing it.
