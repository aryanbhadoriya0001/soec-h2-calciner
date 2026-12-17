# 09 - Phase reports (Phases 2 to 10)

Phase 1 (research and architecture) is reported in docs 01-07. Each report below covers what was
built, the architecture, the engineering concepts, practical tasks for you, how it was tested, known
gaps and what comes next. "Tested" means an automated test or the browser smoke test
(`scripts/smoke.mjs`), not a review by a plant engineer. **Every number in the app is illustrative
[A] or literature [L] unless tagged [P].** You, the engineer, still have to verify the equations.

Current totals:
- 51 equipment types in 18 areas, drawn as over 120 units.
- 16 animated stream paths.
- 56 simulated variables, 41 of them with alarm limits.
- 10 operator controls and 39 switchable equipment items.
- 8 interlocks and 9 failure scenarios.
- 6 P&ID screens and 11 cutaway types.
- 7 lessons with 21 live calculations and 14 quiz questions.
- 61 unit tests and a 27-step browser smoke test.

---

## Phase 2 - PFD data model and zoning
**Built:**
- Typed plant data in `src/data`:
  - `areas.ts`: 18 areas in red side, white side and utilities, each with plot and camera stations.
  - `equipment.ts`: 51 tagged items with dimensions, function, streams, instruments, failure modes and sources.
  - `streams.ts`: 16 flow paths and the stream colour code.
  - `sources.ts`.
  - `variables.ts`: 56 variables with unit, range, alarm limits and explanation, plus the 10 controls.

**Architecture:** data is plain TypeScript objects. The 3D scene, the panels, the P&ID screens and
the simulator all read the same definitions, so a tag exists in only one place.

**Concepts:**
- Red side and white side.
- How a stream table and equipment tags link together.
- Basis tagging: [P] public, [S] secondary, [L] literature, [A] assumption, [O] open.

**Tasks for you:**
1. Pick five [A] values in `equipment.ts` and check them against a textbook range.
2. Find one [S] fact and look for a primary source to replace it.

**Tested:** `tests/data.test.ts` checks:
- tags are unique;
- every item has an area;
- every flow path is valid;
- every source id exists.

`tests/links.test.ts` checks that every UI reference (P&ID symbols, 3D links, lessons, tour,
scenarios) points at something that exists.

**Gaps:**
- No separate 2D SVG PFD page. The block flow lives in the 3D Process-flow mode and on the six P&ID screens.

---

## Phase 3 - 3D environment and site
**Built:**
- Site terrain, roads, fence, rail siding and a 3-tier pipe-rack spine.
- Lighting and sky; area pads and labels; a loading screen.
- Collapsible left (area and equipment list), right (context panel) and bottom (controls, trends,
  alarms, journal) panels.
- Two-row top bar with the simulation clock, alarm summary and camera buttons.

**Architecture:**
- React Three Fiber scene (`src/scene`) and HTML overlays (`src/ui`).
- One Zustand store (`src/state/store.ts`) holds the mode, selection, camera target and panel state.

**Concepts:**
- Plot plan logic: hazardous and wet areas away from the control room.
- Pipe racks as the plant's spine.
- Wind direction for stacks.

**Tasks for you:** compare the zoning in doc 04 with a public satellite image of any refinery. List three
layout choices and the reason for each.

**Tested:** the smoke test loads the site, waits for the loader and checks that the overview, top view and
area fly-to all render.

**Gaps:**
- Load time and frame rate are not measured automatically.
- The headless test uses software WebGL, so its speed tells you nothing.

---

## Phase 4 - Equipment modelling
**Built:** parameterised components, from shells and cones to agitators and rakes:
- digesters, flash tanks, heater banks, decanters, deep-cone washers and filter presses;
- precipitators with draft tubes, interstage coolers, hydrocyclones and seed filters;
- falling-film evaporators and surface condensers;
- gas suspension calciner towers with cyclones and furnace, ESPs and stacks;
- ball mills, stockpile, stacker, bridge reclaimer and conveyors;
- boilers, turbine hall, cooling towers and silos.

**Architecture:**
- One component per equipment kind (`src/scene/equipment/*`).
- `count` and `spacing` place repeated units.
- Each unit is wrapped in `UnitCtx`, so the simulator can drive it by tag and index.

**Concepts:** why each unit has its shape. Examples:
- Tall precipitators give long residence time with a small footprint.
- Deep-cone washers give high underflow density.
- In the GSC, cyclones preheat the feed with hot gas.

**Tasks for you:** for three items, compare the drawn size with the capacity basis in doc 03 and check it by
hand. For example, precipitator volume vs a 30 h residence time.

**Tested:**
- Every register tag can be selected from the list.
- The smoke test clicks the 3D view and checks that equipment is selected.

**Gaps:**
- No platforms, stairs or ladders on most items.
- No level-of-detail switching.
- Draw-call count not measured.

---

## Phase 5 - Animated process flows
**Built:**
- 16 stream paths with flowing particles, each in its stream colour.
- Animated conveyor belts, mills, agitators, rakes, fans, stacker and reclaimer.
- Plumes and the calciner flame.
- The Process-flow mode filters by stream type.

**Architecture:** particle speed comes from a per-path flow variable (`FlowPaths.tsx`, `RATE`). Machine
speeds come from `activity(tag, idx)`, which reads the latest simulator snapshot every frame
without re-rendering React.

**Concepts:**
- Following material through the plant: bauxite → slurry → pregnant liquor → hydrate → alumina.
- The liquor circuit as a closed loop.

**Tasks for you:** in Process-flow mode, trace spent liquor from precipitation back to digestion. Name every
unit it passes through.

**Tested:**
- The smoke test opens Process-flow mode and checks the legend.
- `links.test.ts` checks that every flow variable exists.

**Gaps:** particles follow fixed polylines, not real pipe routes.

---

## Phase 6 - Interactive inspection
**Built:**
- Selection with highlight boxes and fly-to camera.
- Equipment panel, which shows:
  - live values and status switches for the related simulated items;
  - function, principle, streams and instruments;
  - failure modes and what each engineering discipline watches;
  - public facts with sources.
- **Cutaway mode** with its own 3D viewer for 11 equipment kinds:
  - digester, precipitator (tank P1-P12), decanter and washer, tank;
  - 5-effect evaporator with clickable effects and an effect table;
  - heater bank with a growing scale layer;
  - ball mill (A or B), GSC (line 1-3), cooling tower, drum filter.
- Cutaway levels, speeds, flame and scale follow the simulator.
- **Learning mode** with 7 lessons. Each has what / why / how / where, inputs and outputs, failure
  behaviour and what to watch, live calculations and a quiz.
- First-person **Walk** camera (WASD, Shift, Q/E).

**Architecture:**
- The cutaway viewer has its own `<Canvas>`.
- Labels are drawn by an HTML layer outside the canvas (`labels.tsx`), so they unmount cleanly.

**Concepts:**
- How a draft-tube agitator suspends solids.
- Multiple-effect evaporation: each effect is cooler and at lower pressure.
- How scale reduces the heat-transfer coefficient.

**Tasks for you:**
1. Open the evaporator cutaway. Check that E1 to E5 temperatures fall and pressures fall. Explain why
   economy is about 0.85 × N.
2. Do the quiz for each lesson.

**Tested:** the smoke test covers:
- the precipitator, evaporator (clicks effect E4), GSC and thickener cutaways;
- the learning quiz;
- walk mode.

**Gaps:**
- Cutaways are schematic, not to scale.
- No internal views of pumps or valves.

---

## Phase 7 - Simulation engine
**Built:** a lumped dynamic model of the whole refinery (`src/sim/model.ts`; equations in doc 08).
- Runs in a Web Worker, with a main-thread fallback.
- PI controllers with anti-windup for evaporator steam (liquor level) and caustic make-up.
- Historian: 6 h at 10 s intervals.
- Speeds x1, x10, x60 and x600, plus pause.
- 10 operator controls. Each shows value, unit, illustrative range, alarm limits, downstream effects
  and an explanation.
- MAN/AUTO loop modes.
- Descaling and plant reset.

**Architecture:**
- The engine is pure TypeScript with no DOM, so it runs the same in tests, the worker and the browser.
- The UI sends commands and receives a 10 Hz snapshot.

**Concepts:**
- Mass and caustic balances with accumulation.
- Digestion temperature from pressure (Tsat + BPE).
- A/C ratio and yield.
- Second-order precipitation kinetics.
- Steam allocation when boilers are short.
- Cooling-water limits.

**Tasks for you:**
1. Raise fill temperature from 70 to 76 degC and predict yield and production before you look.
2. Check the default steady state in doc 08 §6 against your own hand balance.

**Tested** (`tests/sim.test.ts`):
- thermodynamics and the PI controller;
- a steady state with no alarms;
- balances closing to 1e-6;
- each control moving its downstream variables the right way;
- historian.

**Gaps:**
- No hydraulics.
- No impurity build-up.
- One lumped liquor inventory.
- Not validated against any plant.

---

## Phase 8 - DCS control room
**Built:** control-room mode with:
- Overview tiles.
- Six P&ID-style screens (digestion, clarification, precipitation, evaporation, calcination,
  utilities), with live tags, animated lines, pumps, motors and valves in ISA-101 grey style.
- Faceplates with SP entry, MAN/AUTO and start/stop.
- Alarm summary and a full alarm list:
  - ISA-18.2 states (unacknowledged, acknowledged, returned-unacknowledged);
  - acknowledge, acknowledge all and shelve;
  - P1/P2/P3 priority.
- Event journal.
- Trends: 6 h historian with limit lines and a variable picker.
- Interlock table (IL-01 to IL-08) with Test and Reset. Reset is refused while the cause is present.
- Equipment status screen.

**Architecture:**
- Screens are data (`src/ui/control/screens.ts`) drawn by a small SVG renderer (`pid.tsx`).
- Alarms and interlocks live in the engine, so they keep working when the UI is closed.

**Concepts:**
- Alarm philosophy: priority, deadband, shelving.
- Latching trips and why reset needs the cause to clear.
- High-performance HMI: grey for normal, colour only for abnormal.

**Tasks for you:**
1. Test IL-07. Watch the PDS level fall and digestion feed stop. Reset it after 2 sim minutes and
   watch the recovery.
2. Write down which alarms came first.

**Tested:** the smoke test covers:
- the overview, digestion, evaporation and precipitation screens;
- a faceplate SP change;
- the alarm list;
- trends;
- an IL-07 test, a check that it shows TRIPPED, then reset and a check that it is healthy.

**Gaps:**
- Not a real DCS: no operator log-in, no alarm flood suppression, no SOE (sequence-of-events) record.

---

## Phase 9 - Troubleshooting, energy and water
**Built:**
- Nine scenarios:
  - SC-01 feed pump trip;
  - SC-02 mud underflow blockage;
  - SC-03 heater fouling;
  - SC-04 boiler trip / low steam;
  - SC-05 high tank level (wash valve passing);
  - SC-06 flowmeter bias;
  - SC-07 CW pump trip;
  - SC-08 agitator failure;
  - SC-09 security filter cloth tear.
- Each scenario has its fault ramp, what you see, root causes, how to investigate, response
  principles, the related equipment highlighted in 3D, and simulated corrective actions.
- Energy mode: Sankey diagram and specific-energy figures.
- Water-balance mode: Sankey diagram, theoretical vs actual water, condensate reuse.

**Architecture:** faults are engine state with severity ramps, so the same code path serves scenarios,
tests and manual fault injection.

**Concepts:**
- Reading symptoms before acting.
- Common-cause vs single faults.
- Why a biased meter misleads a ratio controller.
- Heat integration and the water balance.

**Tasks for you:**
1. Inject SC-06 without reading its notes. Find the cause from trends alone.
2. For SC-04, list which users lose steam first and why.

**Tested:**
- Every scenario raises its expected alarm (unit test).
- SC-01 recovers when the standby pump is started.
- IL-04 sanding after 10 min.
- The smoke test injects SC-08.

**Gaps:**
- Simulated actions are teaching actions, **not** plant procedures.
- No scoring or debrief report.

---

## Phase 10 - Optimisation and deployment
**Built:**
- Static build with `base: './'`.
- Worker and engine in separate chunks.
- Recharts redraws throttled to 1 Hz.
- 27-step Playwright smoke test that fails on any page or console error.
- GitHub Actions workflow (`.github/workflows/digital-twin.yml`) that runs typecheck, tests and
  build, with optional manual deploy to GitHub Pages.
- README with screenshots.
- Hosted build published as a private Claude artifact.

**Tested:**
- `npm run typecheck`, `npm test` (61 tests) and the build all pass.
- The smoke test passes.

**Gaps:**
- Main bundle is about 1.95 MB (about 0.55 MB gzip). It is not split per mode.
- No texture compression, because the app uses no textures.
- Lighthouse not run.
- Accessibility only partly done: buttons are labelled and keyboard-reachable, but the 3D view is not.

**Next milestone:**
1. You review doc 08 equation by equation.
2. Decide whether this moves to its own repository.
3. Get permission before using the Utkal name publicly.
4. Optionally add impurity (carbonate, oxalate) build-up and pump curves.
