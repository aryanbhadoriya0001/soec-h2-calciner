# 06 - Development roadmap

Each phase ends with: what was built, code architecture, engineering lesson, practical tasks, tests
run, known gaps, and next milestone. A phase is "done" only when its acceptance tests pass.

| Phase | Scope | Deliverables | Acceptance tests |
|---|---|---|---|
| **1 Research and architecture** (this phase) | Public research, PFD, equipment register, zoning, layout, architecture, roadmap, lesson 1 | `docs/01..07`, references | Engineer review of every [P] fact against its source; balance cross-checks reproduce by hand |
| **2 PFD data model and zoning** | Turn docs 02-04 into typed data: areas, equipment, streams, variables with ranges and alarms | `src/data/*`, schema, a 2D interactive PFD page (SVG) | Data tests: every item tagged and sourced; every stream connects two existing ports; PFD renders all areas |
| **3 3D environment and site** | Scaffold Vite/React/R3F app; terrain, roads, fences, pipe-rack spine, lighting, sky, camera stations, left/right/bottom panel shell, loading screen | Running app with empty plot areas and navigation | Loads under 4 s; navigation to each of the 10 areas works; 60 fps on the empty site |
| **4 Equipment modelling** | Parameterised components for all equipment types; platforms, stairs, ladders; place the whole register | Full refinery geometry with LOD and instancing | Every register tag exists in the scene and is pickable; draw calls < 300; 60 fps overview |
| **5 Animated process flows** | Stream paths along pipes, flow particles, conveyors, rotating mills/agitators/rakes, steam plumes; process-flow mode | Animated plant (driven by fixed design flows) | Each stream type visibly distinct; particle speed scales with a flow value |
| **6 Interactive inspection** | Selection, outline, focus camera, equipment panel (function, streams, instruments, problems, maintenance), cutaways, learning cards | Equipment and cutaway modes | Clicking any equipment opens its panel with all required sections; cutaways for digester, decanter, precipitator, evaporator, GSC |
| **7 Simulation engine** | Worker engine, unit models, PID, alarms, historian; simulation mode with the 10 control variables | `src/sim`, worker bridge, controls panel | Steady state matches stream table within tolerance; mass balances close to 1e-6; each control moves downstream variables in the right direction |
| **8 DCS control room** | Overview, P&ID-style screens per area (ISA-101 grey style), faceplates, alarm list, trends, interlock demos | Control room mode | Every displayed tag is live; alarm acknowledge/shelve works; interlock demos trip and reset |
| **9 Troubleshooting** | 9 failure scenarios with timeline, symptoms, root causes, investigations, response principles; energy and water-balance modes | Troubleshooting, energy, water modes | Each scenario produces its listed symptoms; the debrief screen shows the cause tree |
| **10 Optimisation and deployment** | Profiling, texture compression, code splitting, accessibility, README with screenshots, CI, static deploy | Public URL, final README | Lighthouse performance > 80 on desktop; CI green; full Playwright smoke passes |

## Status at v1.0 (see doc 09 for the full phase reports)
| Phase | Status | Not done against the acceptance tests above |
|---|---|---|
| 1 | Done | Engineer review of [P] facts still open (task T1) |
| 2 | Done, changed | No separate 2D SVG PFD page; flow is shown in 3D Process-flow mode and on six P&ID screens |
| 3 | Done | Load time and fps not measured automatically |
| 4 | Mostly done | No platforms or ladders on most items, no LOD, draw calls not measured |
| 5 | Done | Particles follow simplified routes |
| 6 | Done | Cutaways are schematic |
| 7 | Done | Model is illustrative and not validated against plant data |
| 8 | Done | Teaching DCS only |
| 9 | Done | No scoring or debrief report |
| 10 | Mostly done | Lighthouse not run; no public URL until the engineer decides on naming and hosting |

## Failure scenarios covered in Phase 9
Pump failure (digestion feed pump trip), blocked pipeline (mud underflow line), heat exchanger
fouling (digestion heaters), low steam supply (boiler trip), high tank level (blow-off tank), flowmeter
malfunction (green liquor FI drift), cooling-water failure (interstage coolers), agitator failure
(precipitator), filter deterioration (security filter cloth blinding).

## Risks and mitigations
| Risk | Mitigation |
|---|---|
| Public data is thin on Utkal specifics | Clear [A]/[L] labels; the simulator is generic Bayer, the configuration is Utkal-inspired |
| Browser performance with a 1.6 km site | Representative-train detailing, instancing, LOD, lazy loading |
| Scope creep (10 modes) | Modes share one state machine and one data model; each phase adds layers, not rewrites |
| Confidential information leaking in | Repository rule: public sources only; review before every commit |
| Simplified models taught as plant truth | Every model screen states its assumptions; no plant setpoints |
