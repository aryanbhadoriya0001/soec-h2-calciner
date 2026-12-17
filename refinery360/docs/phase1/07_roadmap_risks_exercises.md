# 07 Roadmap, hardest problems, and Phase 1 exercises

## 1. Roadmap (your 15 phases, as vertical slices)

Each phase ends with: working feature, tests passing, model cards, assumptions logged, exercises, list of incomplete items.

| Phase | Engine deliverable | UI deliverable | Exit test |
|---|---|---|---|
| 1 | This design pack | - | Agreed decisions D-001..D-006 |
| 2 | Flowsheet topology as data (units, streams, ports) | Interactive BFD/PFD (SVG) generated from the same data | Every stream in the BFD exists in the topology file, and vice versa |
| 3 | Units, component DB, Stream, mixer/splitter/separator/conversion reactor, flowsheet solver with recycles, balance reporter, pseudo-component generator | Stream table viewer, balance report | Mass/element closure 1e-9; recycle test case; scaling test |
| 4 | PR/SRK/ideal, flash, stability, bubble/dew, enthalpy | Phase envelope + flash calculator page | NIST Psat deviation table; hand-calc tests; robustness sweep |
| 5 | Equipment registry + geometry generators | Full 3D complex, cameras, inspector | Perf budget; every mesh maps to a registry id |
| 6 | Rigorous column (Naphtali-Sandholm), CDU with pumparounds/strippers, VDU, desalter, crude preheat train (HX model with fouling) | CDU/VDU cutaways, stage inspector, product yield panel | Column converges on 3 crudes; CDU yields vs TBP cut points consistent; HX LMTD tests |
| 7 | FCC 5-lump + heat balance, hydrotreaters, hydrocracker | FCC catalyst-circulation visual, S-tracking Sankey | Stoichiometry tests; FCC reproduces source curves; S balance crude→products |
| 8 | SMR, H2 network, amine, SWS, Claus, steam/fuel/CW/power headers | H2 network dashboard, energy dashboard | H2 header balance closes; Claus vs hand Gibbs; steam header closure |
| 9 | Steam cracker coil + cold end columns, reformer, aromatics | Cracker furnace + separation train in 3D, aromatics PFD | Ethane case vs published results; reformer ΔT signature |
| 10 | PE, PP, third polymer kinetics + moments | Polymer units, property panels | Single-site PDI = 2 analytic test; heat-removal limit behaviour |
| 11 | Dynamic layer, PID, simulation clock, historian | Trends, play/pause/speed/reset | Step responses vs analytic; closed-loop settling; integrator order test |
| 12 | Alarm system (priorities, shelving), interlock demos | DCS overview + per-unit displays + faceplates | Every 3D unit links to its display and back |
| 13 | Scenario engine, fault propagation graph, FMEA/fault tree data | Troubleshooting simulator, RCA tools | Each scenario produces traceable downstream effects |
| 14 | Pinch analysis on preheat train, LP crude slate, NSGA-II, emissions | Optimisation centre, Pareto plots, environmental dashboard | LP solution checked by hand on a 2-crude case; pinch vs textbook example |
| 15 | Cross-validation report, packaging | README, architecture diagrams, deployment, learning centre complete | CI green; reproducibility manifest (as in your SOEC project) |

Learning-centre content for each unit is written **in the phase that builds that unit**, not at the end.

## 2. Hardest problems and how we de-risk them

| Risk | Why hard | De-risking |
|---|---|---|
| CDU convergence | 30-40 pseudo-components, 3 pumparounds, 3 side strippers, steam stripping, free water | Build the column engine on simple columns first (debutaniser, C3 splitter), then add side draws, then pumparounds; initialise from a shortcut (Packie/Fenske-Underwood-Gilliland) profile; keep a shortcut fallback with a clear label |
| Pseudo-component consistency | One property set must work in columns and reactors | Same generator for all units; element and PNA tracking; regression tests on properties |
| H2 balance | Lumps hide hydrogen | Computed stoichiometry from element compositions |
| FCC heat balance | Nonlinear fixed point with infeasible regions | Damped secant, feasibility detection, explicit "infeasible" state |
| Plant-wide recycle | Coupled loops (H2, fuel gas, raffinate, UCO, ethane) | Tarjan + Wegstein; staged convergence order; iteration logs |
| Dynamics consistency | Dynamic states must start at steady state | Initialise from converged steady state; test "no input change → no drift" |
| Performance | Full flowsheet + 3D at 60 fps | Worker isolation, throttled snapshots, instancing, LOD; budgets enforced in tests |
| Kinetic data quality | Published constants are feed- and catalyst-specific | Validity windows, "illustrative kinetics" label, cross-check vs the source's own published results |
| Scope creep | 17 sections | Vertical slices; each phase must ship tested |

## 3. What is NOT going to be claimed

- Not a commercial-grade simulator (Aspen HYSYS / UniSim / Petro-SIM class). No claim of equivalence.
- No real plant's layout, PFD, P&ID, operating data or control logic.
- No emergency or operating procedures; troubleshooting is training content.
- No regulatory compliance claims for emissions or product specifications.

## 4. Phase 1 exercises

**E1 (unit conversion, capacity basis).** The basis is 12 Mt/y crude, 8,000 h/y on-stream, crude API 31.
(a) Mass flow in kg/s. (b) SG at 60 °F. (c) bbl per calendar day and per stream day. State the barrel definition and the water density you used.

**E2 (characterisation).** A cut has a mean average boiling point of 600 °F and SG 0.85. Compute the Watson K and say whether the cut is paraffinic, intermediate or naphthenic/aromatic.

**E3 (integration reasoning).** The refinery raises CCR reformer severity by 5 RON. Trace qualitatively, through the BFD,
what happens to (a) the H2 header, (b) SMR load, (c) aromatics-complex feed, (d) LPG make, (e) fuel-gas balance.

**E4 (carbon rejection vs hydrogen addition).** Explain why an FCC needs no hydrogen but makes coke, while a hydrocracker makes no coke
but needs 2-3 wt% hydrogen. Which product slate does each favour, and why does an integrated complex often have both?

**E5 (FCC heat balance).** If the feed becomes lighter and cleaner (lower CCR), coke make falls. Explain why the regenerator temperature falls, why the
catalyst circulation must then rise to hold the riser outlet temperature, and why that can push the unit to a limit.

**E6 (element balance).** A diesel hydrotreater removes 1.0 wt% S from 100 t/h feed, all as H2S. Ignoring other reactions, compute the minimum
chemical hydrogen consumption (kg/h) for desulphurisation alone, assuming each S atom is replaced by two H atoms (one H2 for the H2S and one H2 to cap the
hydrocarbon). Then explain why real consumption is several times higher.

**Viva questions.**
1. Why does a vacuum column operate at low pressure, and what limits how low you can go?
2. Why is the steam cracker sized to more naphtha than one refinery makes?
3. Why does propylene come from two places in this complex, and which one responds to gasoline demand?
4. What is the difference between a model being "code-verified" and "validated"?
5. Why is Peng-Robinson preferred over ideal-gas/Raoult in a hydrocracker high-pressure separator?

## 5. Answer key (check yourself first)

- E1: (a) 12e9 kg / (8,000 × 3,600 s) = **416.7 kg/s**. (b) SG = 141.5/(131.5 + 31) = **0.8708**. (c) With water at 999.0 kg/m3 and 1 bbl = 0.158987 m3:
  ρ = 869.9 kg/m3, V = 13.79 × 10⁶ m3/y = 86.8 × 10⁶ bbl/y, so **237.7 kbbl per calendar day** and **260.3 kbbl per stream day** (333.3 stream days).
- E2: Tb = 600 °F = 1059.67 °R, K_W = 1059.67^(1/3)/0.85 = **11.99**, intermediate (about 12 is the usual dividing line; ≥ 12.5 is paraffinic, ≤ 11 naphthenic/aromatic).
- E6: S removed = 1,000 kg/h = 31.19 kmol/h; 2 mol H2 per mol S gives 62.4 kmol/h = **125.8 kg/h** (MW H2 2.016). Real consumption is higher because of
  HDN, olefin and aromatics saturation, hydrocracking of a small part of the feed, and solution and purge losses.
- E3, E4, E5 and the viva questions are discussion questions. We'll go through your answers together.
