# 06 Software architecture

## 1. Four digital-twin layers mapped to code

| Layer | What it is | Package |
|---|---|---|
| 1 Physical representation | 3D scene, equipment geometry, layout | `apps/web/src/scene`, generators in `packages/twin-model/geometry` |
| 2 Process and equipment simulation | Thermo, unit ops, flowsheet, dynamics | `packages/sim-core` |
| 3 Control and monitoring | PID, alarms (ISA-18.2 concepts), DCS displays, historian | `packages/sim-core/control`, `apps/web/src/dcs` |
| 4 Analytics and optimisation | LP planning, sensitivity, NSGA-II Pareto, troubleshooting engine, energy/pinch, emissions | `packages/sim-core/analytics`, `python/refsim/opt` |

## 2. Repository structure (proposed)

```
integrated-refinery-360/
├─ packages/
│  ├─ sim-core/            pure TypeScript, zero DOM/three dependencies, 100% unit-testable in Node
│  │  ├─ units/            SI conversion, dimension checks
│  │  ├─ components/       component DB loader, pseudo-component generator (TBP -> cuts)
│  │  ├─ thermo/           PR, SRK, ideal; flash; stability; enthalpy
│  │  ├─ numerics/         Newton, Brent, RK45, BDF, sparse block-tridiagonal solver, LP wrapper
│  │  ├─ streams/          Stream, balances, property blending
│  │  ├─ unitops/          mixer, splitter, flash, HX, pump, compressor, column, reactors, tank
│  │  ├─ reactions/        reaction sets per unit (FCC, HDS, reformer, cracker, Claus, SMR, polymer)
│  │  ├─ processunits/     composite units (CDU, VDU, FCC, ...)
│  │  ├─ flowsheet/        graph, tearing, Wegstein, design specs
│  │  ├─ dynamics/         reduced-order dynamic layer, simulation clock, historian
│  │  ├─ control/          PID (ISA form, anti-windup, bumpless transfer), alarms, interlock demos
│  │  ├─ scenarios/        disturbance library, fault propagation, RCA content
│  │  └─ analytics/        energy, emissions, sensitivity, LP, NSGA-II
│  ├─ sim-worker/          Comlink-based Web Worker API; SharedArrayBuffer for live values
│  └─ twin-model/          asset hierarchy (ISO 14224-style taxonomy), equipment registry, tag DB, docs links
├─ apps/web/               React + Vite + TS + R3F + Drei + Tailwind + Zustand + ECharts
│  ├─ scene/  dcs/  dashboards/  optimisation/  troubleshooting/  learning/  safety/
├─ python/refsim/          NumPy/SciPy reference implementations + FastAPI (optimisation, saved cases in SQLite)
├─ config/                 plant basis, unit specs, crude assays (synthetic), all parameters tagged
├─ data/                   component DB, reference_db.csv
├─ docs/                   phase reports, decision log, references, model cards per unit
└─ tests/cross/            TS vs Python cross-validation cases (JSON fixtures)
```

## 3. Runtime data flow

```
UI (Zustand: view state only) --commands--> sim-worker (sim-core) --snapshots (throttled 10 Hz)--> UI
                                                    |  historian ring buffers (Float32Array)
3D shaders <--- typed-array live values (SharedArrayBuffer) ---+
```
- The UI never computes engineering values. If a number is displayed, it came from the worker or carries an "illustrative" badge.
- Simulation clock: play/pause/speed (×1 to ×3600)/reset; fixed dynamic step with sub-stepping; steady-state re-solve triggered on spec changes.

## 4. Dynamics approach

Reduced-order dynamics around steady-state models:
- Holdups (tanks, drums, column sumps, reflux drums) as integrated mass/level states.
- Thermal inertia of furnaces, reactor beds and exchangers as first-order lags with physically derived time constants (mass × Cp / UA).
- Transport delay in long lines (Padé or ring-buffer delay).
- Composition dynamics of columns as first-order + dead time approximations, identified from the steady-state model by step tests.
- PID controllers on these states (ISA standard form, derivative on PV, anti-windup, auto/manual/cascade).
- Integration: RK4 fixed step for non-stiff states; implicit Euler for stiff ones.
- **Stated limitation:** this is not a pressure-flow dynamic simulator. It is a training-grade dynamic layer.

## 5. Model cards

Every unit model has a `docs/models/<unit>.md` card, generated in part from code metadata:
model, equations, assumptions, units, inputs, outputs, validity window, validation status
(code-verified / trend-validated / validated vs reference X), limitations. The inspector panel shows the card.

## 6. Test strategy

| Layer | Tooling | Examples |
|---|---|---|
| sim-core unit tests | Vitest | Faraday-style hand calcs: PR Z for methane; LMTD; pump power; PID step response vs analytic first-order + PI |
| Balance tests | Vitest property-based (fast-check) | Random feeds through every unit: mass/element/energy closure, no negative flows |
| Numerical | Vitest | Flash robustness sweep, column convergence on reference cases, Wegstein convergence counts |
| Cross-validation | Vitest + pytest on shared JSON fixtures | TS vs Python agree to 1e-8 on the same model |
| Dynamic | Vitest | First-order lag reaches 63.2 % at τ; closed-loop PI settles; integrator order check (error ∝ h⁴ for RK4) |
| UI | Playwright | Click a tank → inspector shows engine values; navigation; screenshot regression for DCS screens |
| Performance | Playwright + perf marks | Frame time budget; worker solve time budget for full flowsheet |

CI: GitHub Actions (typecheck, lint, Vitest, pytest, Playwright smoke). Deploy: static build to GitHub Pages;
optional FastAPI container for the Python optimisation service.

## 7. Key libraries (to confirm in Phase 3)

TypeScript: three, @react-three/fiber, @react-three/drei, three-mesh-bvh, zustand, echarts, comlink, zod, vitest, fast-check.
LP: glpk.js (GLPK compiled to WebAssembly) or javascript-lp-solver. Python: numpy, scipy, fastapi, pydantic, pint, pytest, thermo (cross-check only).
