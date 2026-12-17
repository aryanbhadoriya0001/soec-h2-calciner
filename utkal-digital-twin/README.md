# Bayer Refinery Digital Twin (inspired by Utkal Alumina, Rayagada)

An interactive, animated 3D digital twin of a Bayer-process alumina refinery, with a live process
simulator, a DCS-style control room, troubleshooting scenarios and lessons. It was built for
learning and for portfolio use.

The process configuration is **inspired by** Hindalco's Utkal Alumina International Ltd (UAIL)
refinery at Doraguda, Rayagada, Odisha, and uses **public information only**.

> **Version 1.0. Illustrative teaching model.** All setpoints, ranges, alarm limits and model
> coefficients are engineering assumptions [A] or literature values [L]. They are **not** Utkal
> data and **not** operating instructions. See "What this model is, and is not" below.

![Overview](docs/screenshots/overview.jpg)

## Run it
```bash
npm install
npm run dev          # http://localhost:5173
npm test             # 61 unit tests (Vitest): model, balances, scenarios, data cross-references
npm run build        # type-check and build the static site into dist/
npm run preview      # serve dist/ locally
node scripts/smoke.mjs screenshots   # after a build: 27-step browser test + screenshots (needs Playwright)
```
You need a desktop browser with WebGL 2. The simulator starts by itself. The default speed is x60,
so one real second is one simulated minute.

## Ten modes
| Mode | What you can do |
|---|---|
| **Process flow** | Animated, colour-coded streams through the whole plant. Filter by stream type. Particle speed follows the simulated flow. |
| **Equipment** | Click any of the 51 equipment types. The panel shows live values, switches to stop or start the simulated pumps, mills, agitators, filters, boilers and calciners, and the design data, function, failure modes and sources. |
| **Cutaway** | Animated sections of 11 equipment kinds: digester, precipitator (choose a tank), decanter or washer, tank, 5-effect evaporator (click an effect), heater bank with scale growth, ball mill, gas suspension calciner, cooling tower, drum filter. Each is driven by the simulator. |
| **Animation tour** | Guided 14-stop camera tour from mine to silo, with narration. Play, pause and step through it. |
| **Simulation** | 10 operator controls (below). Each shows value, unit, range, alarm limits, the variables it moves downstream and an explanation. |
| **Troubleshooting** | 9 fault scenarios. Each covers what you see, root causes, how to investigate and response principles, and lets you take simulated corrective actions. |
| **Control room** | DCS overview and 6 P&ID-style screens; faceplates (setpoint, MAN/AUTO, start/stop); ISA-18.2 alarm list (acknowledge, shelve); trends; interlock test and reset; equipment status. |
| **Learning** | 7 lessons (bauxite, digestion, clarification, precipitation, evaporation, calcination, utilities): what, why, how, where, failure and what to watch. Includes live calculations and quizzes. |
| **Energy** | Steam, fuel and power Sankey diagram; specific energy in GJ/t. |
| **Water balance** | Water in, out and recycled; liquor inventory; caustic balance; theoretical vs actual water. |

Camera options:
- orbit or pan, isometric overview, top view;
- fly-to an area or a piece of equipment;
- first-person **Walk** (WASD keys, Shift to run, Q/E to move up and down, Esc to release the mouse, the Overview button to leave).

### The 10 controls (illustrative ranges)
| Tag | Control | Range |
|---|---|---|
| FIC-301 | Bauxite feed to digestion | 400-900 t/h |
| TIC-202 | Pre-desilication slurry temperature | 85-105 degC |
| PIC-306 | Digester pressure | 1.5-4.6 bar(g) |
| AIC-611 | Caustic concentration setpoint | 200-260 g/L |
| FIC-601 | Evaporator live steam | 0-225 t/h |
| TIC-501 | Precipitation fill temperature | 55-85 degC |
| FIC-502 | Seed charge | 200-650 g/L |
| TIC-702 | Calciner temperature | 900-1150 degC |
| FIC-821 | Cooling-water flow | 4,000-15,000 m3/h |
| LIC-610 | Liquor level setpoint (evaporator in AUTO) | 30-70 % |

### The 9 troubleshooting scenarios
1. Digestion feed pump trip.
2. Mud underflow line blockage.
3. Heater fouling.
4. Boiler trip (low steam).
5. High tank level (wash valve passing).
6. Flowmeter bias.
7. Cooling-water pump trip.
8. Precipitator agitator failure.
9. Security filter cloth tear.

## Screenshots
| | |
|---|---|
| ![Process flow](docs/screenshots/process-flow.jpg) Process flow | ![Simulation](docs/screenshots/simulation.jpg) Simulation controls |
| ![Trends](docs/screenshots/trends.jpg) Trends | ![Scenario](docs/screenshots/scenario.jpg) Troubleshooting: agitator failure |
| ![DCS](docs/screenshots/dcs-digestion.jpg) DCS digestion screen | ![Interlocks](docs/screenshots/interlocks.jpg) Interlock test |
| ![Evaporator cutaway](docs/screenshots/cutaway-evaporator.jpg) Evaporator cutaway | ![Precipitator cutaway](docs/screenshots/cutaway-precipitator.jpg) Precipitator cutaway |
| ![Learning](docs/screenshots/learning.jpg) Learning | ![Energy](docs/screenshots/energy.jpg) Energy balance |

## Architecture
```
src/
  data/      plant definition: areas, equipment register, streams, variables and controls,
             scenarios, lessons, tour, interlock text, sources
  sim/       process simulator (pure TypeScript, no DOM)
             model.ts   lumped dynamic plant model (equations in docs/08)
             params.ts  every coefficient, tagged [A]/[L]/[P]
             engine.ts  time stepping, commands, faults, interlocks
             alarms.ts  ISA-18.2 alarm states    historian.ts  6 h ring buffer
             worker.ts  Web Worker host          bridge.ts     UI connection (Zustand store, 10 Hz)
  scene/     Three.js through React Three Fiber: site, equipment, flows, camera, walk, beacons
  ui/        panels, control room (P&ID renderer + screens), cutaway viewer, trends (Recharts)
  state/     UI state (mode, selection, camera, panels)
tests/       sim.test.ts (model), data.test.ts, links.test.ts (cross-references)
scripts/     smoke.mjs (browser end-to-end test)
```
- **Simulator.** Runs in a Web Worker (with a main-thread fallback). The UI sends commands
  (setpoints, start/stop, fault injection, interlock test or reset) and receives snapshots.
- **3D link.** 3D machines read the latest snapshot in their frame loop, so mills, agitators,
  conveyors, the flame and particle speeds follow the simulator without React re-renders.
- **One data model.** The 3D scene, panels, P&ID screens and simulator share the same tags, and
  the tests check every cross-reference.

Stack: React 19, TypeScript, Vite, Three.js (React Three Fiber, Drei), Zustand, Tailwind CSS 4,
Recharts, Vitest, Playwright for the smoke test.

## Deployment
- `npm run build` produces a static site in `dist/`. Relative paths (`base: './'`) let it run from
  any sub-path, so any static host works.
- CI: `.github/workflows/digital-twin.yml` (at the repository root) runs the type-check, tests and
  build on every change to this folder.
- To deploy to GitHub Pages:
  1. Set Settings → Pages → Source to "GitHub Actions".
  2. Run the workflow manually with `deploy` ticked.

## What this model is, and is not
- It **is** a technically reasonable, illustrative Bayer refinery whose *configuration* follows what
  Hindalco, its suppliers and regulators have published about Utkal (see `docs/01-public-research.md`).
  Examples: 2.0 Mtpa, 18 km overland conveyor, low-temperature digestion, falling-film evaporators,
  gas suspension calciners, filter-press dry stacking, captive power.
- It is **not** a reproduction of Utkal's drawings, dimensions, layout, setpoints, alarm limits or
  control system. Every dimension, setpoint and limit is an illustrative estimate and is tagged.
- The simulator is a **lumped teaching model**. Directions of cause and effect are right and sizes
  are plausible. It has no hydraulics, no impurity build-up and no validation against plant data
  (see `docs/08-simulation-model.md` §8).
- It is **not** an operating procedure. Troubleshooting content teaches principles. Plant actions
  always follow the site's approved SOPs, permits and the shift-in-charge's instructions.

## Data tags used everywhere
| Tag | Meaning |
|---|---|
| **[P]** | Public, Utkal-specific, from a primary source (company, regulator, equipment supplier) |
| **[S]** | Utkal-specific but from a secondary source (trade press). Confirm against a primary source. |
| **[L]** | Generic Bayer-process literature value, not Utkal-specific |
| **[A]** | Illustrative engineering assumption made for this model (reason given) |
| **[O]** | Open: unknown, needs a public source or the engineer's decision |

Source ids (P01, L03, ...) refer to `docs/references.md`.

## Documents
| # | Document | Content |
|---|---|---|
| 1 | `docs/01-public-research.md` | What is publicly known about Utkal, with conflicts and gaps |
| 2 | `docs/02-process-flow.md` | Block and detailed PFD, stream list, illustrative balance |
| 3 | `docs/03-equipment-register.md` | Tagged equipment list, connections, instruments |
| 4 | `docs/04-zoning-and-layout.md` | Red, white and utility areas; 3D plot plan; pipe racks; colours |
| 5 | `docs/05-software-architecture.md` | Stack, folders, data model, simulation engine, rendering |
| 6 | `docs/06-roadmap.md` | Phases 1 to 10, acceptance tests and v1.0 status |
| 7 | `docs/07-learning-phase1.md` | Engineering lessons, worked calculations, questions, tasks |
| 8 | `docs/08-simulation-model.md` | Simulator equations, states, interlocks, alarms, default steady state, gaps |
| 9 | `docs/09-phase-reports.md` | Phases 2-10: built, architecture, concepts, tasks, tests, gaps, next |
| - | `docs/references.md` | Source list |

## Confidentiality
- Public data and generic assumptions only.
- Do not add drawings, DCS screenshots, setpoints, tag lists, photos or any other internal
  Hindalco/UAIL information.
- Using the Utkal name or any company branding in a public portfolio needs the employer's
  permission. Until then, describe the project as "a Bayer refinery digital twin inspired by a
  public Indian refinery configuration".
