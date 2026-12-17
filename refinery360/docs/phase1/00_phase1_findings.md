# Integrated Refinery 360: Phase 1 findings
### Industrial research, process architecture and engine design (Rev A, draft for review)

> Status: **Phase 1 design pack. No application code yet.** Everything here is a proposal for the
> engineer (you) to check and agree. Values tagged [L] are textbook-typical ranges that still need a
> page-level check against the cited source. No figure here is plant data from a named refinery.

Companion files:
- `01_block_flow_diagram.md`: complete block flow diagram, unit list, stream map
- `02_material_balance_architecture.md`: stream object, component slate, flowsheet solver
- `03_thermo_engine_design.md`: property, EOS and flash engine
- `04_reaction_engine_design.md`: reactor models, unit by unit
- `05_plant_layout_3d.md`: 3D plot plan and rendering architecture
- `06_software_architecture.md`: code architecture, digital-twin layers, test strategy
- `07_roadmap_risks_exercises.md`: roadmap, hardest problems, Phase 1 exercises
- `../references.md`: source register (tiers A/B/C)
- `../../data/reference_db.csv`: engineering reference database (the format you asked for)

---

## 1. What public sources say about Indian integrated complexes

These are **architectural references only**: which units exist and how they connect. No operating
conditions are taken from them.

| Complex | Public facts used (source id) | Lesson for our design |
|---|---|---|
| Reliance Jamnagar | About 1.4 Mbbl/d, Nelson complexity 21.1; FCC, delayed coker, alkylation, paraxylene, polypropylene, refinery off-gas cracker (ROGC, 1.7 Mt/y ethylene), petcoke gasification (W1, W2) | Off-gas cracking and residue-to-syngas show integration *beyond* naphtha. Coke can be a feedstock, not only a product. |
| IOCL Panipat | Naphtha cracker (857 kt/y ethylene at start, 947 kt/y after 2023), downstream PP, HDPE, LLDPE/HDPE swing, MEG; naphtha drawn from Koyali, Mathura and Panipat refineries (W3) | A cracker is usually **bigger than one refinery's naphtha**. Imported naphtha is a real balancing stream. |
| IOCL Paradip | AVU, INDMAX (high-severity FCC, 4.17 Mt/y, about 44 % LPG design), coker, CCR, VGO-HT, DHDT, KHDS, SRU, HGU, alkylation, ERU, MEG, 700 kt/y PP fed from INDMAX propylene (W4) | **FCC-propylene to PP** is a second route to polymers that does not need a steam cracker. We model both routes. |
| HPCL Rajasthan (HRRL), Barmer | 9 Mt/y grassroots integrated refinery-petrochemical complex; about 2.4 Mt/y petrochemicals; CDU 9, VDU 4.8, FCC 2.9 Mt/y, delayed coker (W5) | Integration is designed in from day one, which is the case we simulate. Cracker feed type and licensor are not public, so we do not claim them. |

**Conclusion.** The modern Indian pattern is: full-conversion refinery (CDU/VDU, FCC or INDMAX, hydrocracker,
coker, deep hydrotreating, CCR) plus two olefin sources (steam cracker and high-severity FCC) feeding
polyolefins, plus aromatics (PX). Our illustrative complex follows that pattern and is **not** a copy of any one site.

## 2. Refinery-petrochemical integration: the eight couplings that matter

A "refinery with a plastics plant next door" has one pipe between them. A real integrated complex has
at least these eight couplings. The simulator must model each one, because each one creates a trade-off.

| # | Coupling | Trade-off the engine must show |
|---|---|---|
| 1 | **Naphtha split**: light naphtha to cracker, heavy naphtha to CCR reformer | Ethylene vs gasoline octane vs aromatics |
| 2 | **Reformer H2 to hydroprocessing** | Reformer severity sets octane AND hydrogen supply; SMR closes the gap |
| 3 | **FCC propylene / C4 to PP and alkylation** | FCC severity: gasoline vs propylene vs LPG vs coke |
| 4 | **Cracker pygas + reformate to aromatics** | BTX extraction feed quality; benzene limits in gasoline |
| 5 | **Hydrocracker unconverted oil (UCO) to cracker or FCC** | UCO (low BMCI) is an excellent cracker feed; conversion vs feed quality |
| 6 | **Off-gases (refinery fuel gas, cracker tail gas, PSA tail gas) to the fuel network** | Fuel balance: every recovered C2 is one less in fuel gas |
| 7 | **Sulphur path**: H2S from all hydroprocessors to amine, then SRU | Crude sulphur sets SRU load and H2 demand |
| 8 | **Steam and power**: furnaces and waste-heat boilers make steam; compressors and strippers use it | Header balance; letdown vs venting; CO2 intensity |

## 3. Process block flow diagram

See `01_block_flow_diagram.md` for the full diagram (Mermaid, renders on GitHub) and the stream map
(about 70 named intermediate streams). Summary of the unit slate:

| Area | Units (U-number) | Zone |
|---|---|---|
| Crude handling | U-100 receiving, tank farm, metering | A |
| Primary distillation | U-110 desalter + CDU (with preflash), U-120 VDU | B, C |
| Conversion | U-200 FCC + gas concentration, U-300 hydrocracker, U-400 delayed coker (optional config) | D, E, H |
| Hydrotreating | U-310 NHT, U-320 KHT, U-330 DHDT, U-340 VGO-HT (FCC pretreat), U-210 FCC gasoline selective HDS | F |
| Reforming | U-350 CCR reformer | G |
| H2 and S | U-500 SMR + PSA, U-510 H2 network, U-520 amine regeneration, U-530 sour water stripper, U-540 Claus SRU + TGTU | - |
| Olefins | U-600 mixed-feed steam cracker, U-610 pygas hydrotreater | I |
| Aromatics | U-650 extraction, BT and xylene fractionation, PX recovery, xylene isomerisation | J |
| Polymers | U-700 PE (HDPE/LLDPE), U-710 PP, U-720 third polymer (decision D-005) | K |
| Utilities | U-800 steam/BFW/condensate, U-810 power, U-820 cooling water, U-830 air/N2, U-840 fuel gas, U-850 flare | - |
| Offsites | U-900 blending, product tanks, dispatch | - |

## 4. Every major process unit, one line each

Feed, products, key variables, and the model class we propose. Full model detail is in `04_reaction_engine_design.md`.

| Unit | Feed | Main products | Critical variables | Model class |
|---|---|---|---|---|
| Desalter | Crude + wash water | Desalted crude, brine | T, wash-water %, mix-valve dP, voltage | Separation efficiency vs operating window (empirical) |
| CDU | Desalted crude | Off-gas, LPG, LN, HN, kero, LGO, HGO, AR | COT, top P, reflux, pumparound duties, stripping steam | Rigorous staged column with pseudo-components |
| VDU | AR | LVGO, HVGO, slop wax, VR | Flash-zone P and T, wash-oil rate, ejector suction | Staged column at low P; ejector curve |
| FCC | Hydrotreated VGO (+ AR option) | Dry gas, LPG (C3=, C4=), gasoline, LCO, HCO/slurry, coke | ROT, C/O, catalyst activity (MAT), regen T, feed T | 5-lump riser PFR + regenerator heat balance |
| Hydrocracker | VGO (+ HCGO from coker) | LPG, naphtha, kero/jet, diesel, UCO | WABT, LHSV, H2 partial P, recycle ratio | Discrete-lump cracking with distribution kernel; HDS/HDN front end |
| NHT/KHT/DHDT/VGO-HT | Straight-run and cracked cuts | Low-S product, H2S, NH3, light ends | WABT, LHSV, ppH2, H2/oil | Langmuir-Hinshelwood HDS with H2S inhibition; first-order HDN; aromatics saturation equilibrium |
| CCR reformer | Hydrotreated heavy naphtha | Reformate, H2-rich gas, LPG | Reactor inlet T, P, H2/HC, catalyst coke | Smith-type P/N/A lump kinetics, 3-4 adiabatic reactors with interheaters |
| Delayed coker | VR | Gas, coker naphtha, LCGO/HCGO, coke | Heater outlet T, drum P, recycle ratio, feed CCR | Yield correlation in CCR (textbook), drum cycle as batch dynamics |
| SMR + PSA | Natural gas / refinery off-gas | 99.9 % H2, PSA tail gas | Reformer outlet T, S/C, P | Gibbs equilibrium reformer + shift + PSA recovery |
| Amine + SRU | Sour gases, rich amine | Clean fuel gas, sulphur | Lean/rich loading, H2S/SO2 ratio, converter T | Loading balance; Claus thermal + catalytic equilibrium (Gibbs) |
| Steam cracker | Light naphtha, LPG, ethane/off-gas, UCO option | C2=, C3=, C4 mix, pygas, H2, CH4, fuel oil | COT, S/HC, residence time, coil outlet P | Radical-lumped coil PFR (ethane/propane molecular scheme; naphtha lumped) |
| Cold end | Cracked gas | Polymer-grade C2=, C3= | Compressor stages, demethaniser T, C2 splitter reflux | Rigorous columns (same column engine) |
| Aromatics | Reformate + hydrotreated pygas | B, T, mixed xylenes, PX | Solvent/feed ratio, xylene loop recycle | Extraction as partition-coefficient stages; PX adsorption as recovery/purity spec; isomerisation equilibrium |
| PE / PP | Polymer-grade C2= / C3=, comonomer, H2 | Pellets | Reactor T, P, H2/monomer, comonomer ratio, residence time | CSTR with catalyst site kinetics and method of moments (Mn, Mw, PDI) |
| Utilities | Fuel, BFW, power | Steam at HP/MP/LP, CW, air, N2 | Header pressures, letdown, condensate return | Header mass and energy balances; boiler/turbine efficiency curves |

## 5. Feedstocks, intermediates and finished products

Mapped in full in `01_block_flow_diagram.md` §3. Boundary streams (crossing the complex fence):

- **In:** crude (3 illustrative grades), natural gas (SMR feed and fuel), imported naphtha (balancing),
  comonomers (1-butene/1-hexene if not made on site), catalysts and chemicals, raw water, grid power, and
  **chlorine only if the PVC option is chosen** (D-005).
- **Out (fuels):** LPG, BS-VI-type gasoline pool, ATF, BS-VI-type diesel, fuel oil / bunker blend, petcoke, sulphur.
- **Out (chemicals):** ethylene derivatives (PE pellets), PP pellets, third polymer, benzene, toluene, PX, mixed C4.
- **Out (emissions and wastes):** flue gas (CO2, SOx, NOx), treated effluent, spent catalyst, flare.

"BS-VI-type" means the model tracks the same property **limits** (e.g. sulphur 10 ppmw) as targets. It does not
certify compliance with the specification.

## 6. Preliminary material balance architecture (summary)

Full design in `02_material_balance_architecture.md`. Key decisions:

1. **One shared component slate** for the whole complex: about 45 discrete species (H2 to C8 aromatics, H2S, NH3,
   H2O, CO, CO2, N2, O2, SO2, S, olefin monomers) plus about 30-40 petroleum **pseudo-components** cut from the crude TBP curve.
2. **Element-conserving streams.** Every pseudo-component carries its own C, H, S, N, O element
   content, so reactors can be checked by **element balance**, not only total mass. This is the strongest
   test we can write and most student models cannot pass it.
3. **Sulphur and nitrogen are tracked per pseudo-component** from crude to product, which is how
   we "track sulphur concentration from crude feed to finished products".
4. **Sequential-modular flowsheet** with tear streams for recycles (H2 network, cracker ethane recycle,
   hydrocracker UCO recycle), Wegstein acceleration, Tarjan ordering, and closure checks after every unit.
5. **Basis.** Illustrative 12 Mt/y crude at 8,000 h/y on-stream, which is 1,500 t/h or 416.7 kg/s [A].
   The cracker is **sized by the engine from the refinery balance** (light naphtha + LPG + off-gas + UCO),
   with imported naphtha as the free variable. It is not fixed by hand.

## 7. Thermodynamic engine (summary)

Full design in `03_thermo_engine_design.md`.

- **Peng-Robinson (1976)** as the default EOS, **SRK (Soave 1972)** as the alternative, ideal gas plus
  Raoult as the teaching baseline. All three sit behind one interface, so the user can switch and see why it matters.
- Pseudo-component critical properties from **Riazi-Daubert**, acentric factor from **Lee-Kesler**,
  ideal-gas Cp from **Kesler-Lee**, characterisation factor **Watson K**.
- Flash: Rachford-Rice with Wilson initialisation, successive substitution, then accelerated (GDEM) or
  Newton; PT, PH, PS flash; bubble and dew points; **Michelsen stability test** before every two-phase flash.
- Free-water treatment (water as a separate immiscible liquid) for refinery columns. This is a documented
  simplification. Full VLLE is out of scope.
- **Out of scope, stated openly:** electrolytes and amine chemistry (handled by empirical loading models),
  polymer solution thermodynamics (no PC-SAFT), asphaltene precipitation, and accuracy near the critical point.

## 8. Reaction engineering engine (summary)

Full design in `04_reaction_engine_design.md`. One reactor framework (CSTR, PFR, packed-bed PFR with
catalyst activity, Gibbs equilibrium, yield-correlation) carries every unit model. Each unit model declares:
stoichiometry matrix, rate laws (Arrhenius with activity), heat of reaction from formation enthalpies,
and its validity window. **Inputs outside the validity window raise a visible warning; the model does not
extrapolate silently.**

Headline models:
- **FCC:** 5-lump (Ancheyta-Juárez et al. 1997) riser PFR, coupled to a regenerator so that **C/O is a
  result of the heat balance**, as in a real FCC. It is not a free slider.
- **Steam cracker:** molecular-reaction scheme for ethane/propane (Sundaram and Froment 1977); lumped primary
  scheme for naphtha (Kumar and Kunzru 1985 class); coil as a PFR with T, P and residence-time profiles.
- **Hydroprocessing:** HDS by Langmuir-Hinshelwood kinetics with H2S inhibition (Korsten and Hoffmann 1996 class);
  hydrocracking by discrete lumping with a cracking-distribution kernel (Laxminarasimhan et al. 1996 concept).
- **Reformer:** Smith (1959) P/N/A lumps, adiabatic reactors, the characteristic temperature drop per reactor.
- **Polymerisation:** multi-site Ziegler-Natta kinetics, method of moments, Mn/Mw/PDI, MFI from Mw.

## 9. 3D plant layout (summary)

Full design in `05_plant_layout_3d.md`. Plot plan follows generic layout logic (wind rose, spacing, process flow
direction, central pipe-rack spine, tank farm and flare at distance, control room upwind and away from
process). Equipment is **generated procedurally from its design data**: a column's height follows its tray count and
spacing, and a tank's size follows its capacity. The 3D model and the engineering model therefore cannot disagree.

## 10. Software architecture (summary)

Full design in `06_software_architecture.md`. Monorepo:

```
packages/sim-core      TypeScript simulation engine (pure, no rendering): thermo, units, flowsheet, dynamics, control
packages/sim-worker    Web Worker wrapper: runs sim-core off the render thread
packages/twin-model    Asset hierarchy, equipment registry, tag database, documentation links
apps/web               React + TS + R3F + Drei + Tailwind + Zustand + ECharts
python/refsim          NumPy/SciPy reference implementation used to cross-validate sim-core; FastAPI for optimisation and saved cases
data/                  Component database, illustrative crude assays, reference database, scenarios
```

**Recommended key decision (D-002):** the runtime simulation engine is **TypeScript in a Web Worker**, so the
digital twin runs at interactive rates and deploys as a static site. Python is the **independent
validation and optimisation layer**. Two independent implementations that agree to a tolerance are a much
stronger validation story than one. The alternative is a Python-authoritative backend with the browser as a
client: simpler validation, but it needs a hosted server, and the dynamic simulation would be network-bound.

## 11. Development roadmap

Your 15 phases are kept, but each phase is a **vertical slice**: engine, tests, UI and learning content together.
That way something works and can be demonstrated at the end of every phase. See `07_roadmap_risks_exercises.md`.

## 12. The most technically difficult parts (ranked)

1. **Crude characterisation consistency.** One set of pseudo-components must give believable behaviour in
   the CDU column, the hydrocracker and the cracker at once.
2. **CDU column convergence.** A crude column with 3 pumparounds and 3 side strippers is a coupled
   multi-column problem. Naphtali-Sandholm with a good initial profile is the plan. This is the single
   biggest numerical risk.
3. **Hydrogen balance across lumped reactions.** Lumps have average H/C ratios, so hydrogen consumption
   only closes if the lumps carry their hydrogen explicitly. Element-conserving pseudo-components solve this.
4. **FCC reactor-regenerator heat balance.** This is a nonlinear fixed point (C/O, regen T and coke make
   depend on each other) with a feasible window. Outside that window, the model must report that the unit
   cannot hold its heat balance. It must not return nonsense.
5. **Recycle convergence across the complex** (H2 network, ethane recycle, UCO recycle, fuel-gas network).
6. **Consistent dynamics.** The dynamic model must start from the converged steady state and return to it.
   We use reduced-order dynamics (holdups, thermal lags, transport delay) around the steady-state models,
   and say clearly that this is not a rigorous dynamic simulator.
7. **Validation without plant data.** We validate against published model results, textbook worked
   examples and published VLE data. We never compare against a named refinery's operating data.
8. **Scope.** 17 sections can turn into 17 shallow demos. The vertical-slice roadmap and the "no number
   without a model or an 'illustrative' label" rule are the controls.

## 13. Decisions needed from you

| ID | Decision | Recommendation |
|---|---|---|
| D-001 | Where the project lives | **New repository** (`integrated-refinery-360`), not inside the SOEC repo |
| D-002 | Runtime engine language | **TypeScript core in a Web Worker + Python cross-validation/optimisation** |
| D-003 | Capacity basis | 12 Mt/y crude, 8,000 h/y [A]; cracker sized from the refinery balance |
| D-004 | Crude slate | Three **synthetic** assays (light sweet, medium sour, heavy sour), generated from a TBP distribution model and labelled synthetic; optional import of a **public** assay with its source |
| D-005 | Third polymer | **Styrene/polystyrene** (uses on-site ethylene + benzene, so it is fully integrated); PVC as an option with chlorine imported across the fence |
| D-006 | Coker | Included as a switchable configuration (coker vs residue to fuel-oil pool) |
