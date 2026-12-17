# 05 - Software architecture

## 1. Principles
1. **Simulation is separate from rendering.** The process model is plain TypeScript with no React or
   Three.js imports. It runs in a Web Worker and can be unit-tested in Node.
2. **Plant data is separate from code.** Equipment, streams, variables, alarms, scenarios and lessons
   live in typed data files, so an engineer can review the engineering without reading rendering code.
3. **Every number shown has a unit, a range and a basis tag** ([P], [S], [L], [A], [O]).
4. **No fake UI.** Every control is wired to the store or the simulator; an automated test enforces it.
5. **Performance is designed in**: instancing, level of detail, and rendering one detailed train per area.

## 2. Technology stack
| Layer | Choice | Why |
|---|---|---|
| Build | Vite | Fast dev server, simple static build, first-class Web Worker support |
| Language | TypeScript (strict) | Type-safe plant data model and simulator |
| UI | React | Required; component model fits panels and equipment |
| 3D | Three.js via React Three Fiber (R3F) | Declarative scene graph that shares React state |
| 3D helpers | Drei | CameraControls, PointerLockControls, Detailed (LOD), Instances, Html labels, Outlines |
| Post-processing | @react-three/postprocessing | Ambient occlusion, bloom (hot zones), outline on hover |
| State | Zustand | Small, works outside React (the worker bridge), fine-grained selectors avoid re-renders |
| Styling | Tailwind CSS | Fast, consistent dark industrial theme |
| Charts | Recharts | Trends and dashboards in the control room |
| Tests | Vitest (simulator, data), Playwright (end-to-end smoke) | Fast unit tests; real browser checks |
| Lint | ESLint with import boundaries | Stops `src/sim` from importing React or Three.js |
| CI | GitHub Actions | Lint, typecheck, tests, build on every push |
| Hosting | Static (GitHub Pages, Netlify or Vercel) | No server needed |

Versions: pin the current stable releases when the project is scaffolded in Phase 3 (check npm then;
R3F and Drei major versions must match the React major version).

## 3. Folder structure
```
utkal-digital-twin/
  docs/                      engineering documents (this phase)
  public/
    hdri/                    one CC0 sky HDRI, bundled (no runtime CDN)
    textures/                CC0 steel, concrete, ground textures (compressed KTX2)
  src/
    data/                    PLANT DEFINITION (reviewable by engineers)
      areas.ts               zones, bounding boxes, camera stations
      equipment/             one file per area: EquipmentDef[]
      streams.ts             StreamDef[] with from/to ports and stream type
      variables.ts           ProcessVariable[]: units, ranges, alarm limits, basis, explanation
      scenarios/             failure scenarios (one file each)
      learning/              lesson cards per equipment and area
      sources.ts             reference ids -> citation
    sim/                     SIMULATION CORE (pure TS, no DOM)
      engine.ts              fixed-step integrator, tick loop, time acceleration
      flowsheet.ts           graph of unit ops and streams, evaluation order
      units/                 one module per unit operation (digestion.ts, flash.ts, ...)
      thermo/                water/steam properties, liquor properties, solubility
      control/               PID block (AUTO/MAN/CAS), interlocks
      alarms.ts              ISA-18.2-style alarm state machine
      historian.ts           ring buffers per tag, downsampling
      scenarios.ts           event injection (fault start, ramp, clear)
      types.ts
    worker/
      sim.worker.ts          runs the engine, posts snapshots
      bridge.ts              main-thread side: commands in, snapshots into the store
    state/
      plantStore.ts          latest snapshot, selection, mode, camera target
      uiStore.ts             panels, filters, preferences
    scene/                   RENDERING (R3F)
      Refinery.tsx           composes the site
      environment/           ground, roads, lighting, sky, fog
      structures/            PipeRack, Platform, Stair, Ladder, Handrail, Building
      equipment/             Tank, Thickener, Digester, FlashTank, Mill, Conveyor, Cyclone,
                             Evaporator, GSCTower, Silo, CoolingTower, Boiler, Pump, Agitator
      flows/                 FlowParticles (instanced, shader), FlowArrows, StreamPath
      effects/               SteamPlume, HeatShimmer, Cutaway (clipping planes)
      cameras/               Overview, TopDown, Focus, FirstPerson
      picking/               hover/select, outline
    ui/
      layout/                AppShell, LeftNav, RightPanel, BottomPanel, ModeBar
      panels/                EquipmentPanel, VariablePanel, LearningPanel
      controlroom/           Overview, PIDScreen, Faceplate, AlarmList, TrendView
      troubleshooting/       ScenarioPicker, ScenarioTimeline, Investigation
      common/                Gauge, Sparkline, TagValue, BasisBadge
    App.tsx, main.tsx
  tests/
    sim/                     balances, chemistry, controllers, scenarios
    data/                    data integrity (every variable has unit, range, basis)
    e2e/                     Playwright smoke tests
```

## 4. Core data model (TypeScript sketch, to be finalised in Phase 2)
```ts
type Basis = 'P' | 'S' | 'L' | 'A' | 'O';
interface Sourced { basis: Basis; sources: string[]; note?: string }

interface ProcessVariable extends Sourced {
  tag: string;                     // e.g. 'TIC-305'
  name: string;                    // 'Digestion temperature'
  unit: string;                    // display unit, e.g. 'degC'
  siUnit: string;                  // internal unit, e.g. 'K'
  range: { min: number; max: number };      // illustrative operating range
  alarms: { LL?: number; L?: number; H?: number; HH?: number };
  writable: boolean;               // operator setpoint or read-only measurement
  explanation: string;             // the engineering behind it
  downstreamEffects: string[];     // plain-language consequences
}

interface EquipmentDef extends Sourced {
  tag: string; name: string; area: AreaId; type: EquipmentType;
  position: [number, number, number]; rotationY: number;
  dims: Record<string, number>;    // metres, illustrative
  ports: Port[];                   // named nozzles where streams connect
  instruments: string[];           // variable tags
  learning: LearningCardId;
  detailLevel: 'full' | 'instanced';
}

interface StreamDef {
  id: string; type: StreamType;    // 'slurry' | 'spentLiquor' | 'greenLiquor' | 'mud' | ...
  from: PortRef; to: PortRef; path: [number, number, number][];   // pipe route
}

interface Scenario {
  id: string; title: string;
  trigger: FaultEvent[];           // what changes and when
  expectedSymptoms: string[];      // what the trainee should notice first
  rootCauses: string[]; investigations: string[]; responsePrinciples: string[];
}
```

## 5. Simulation engine
**Type:** dynamic, lumped, simplified. Each unit operation holds a small state (inventory, temperature,
composition) and is advanced with a fixed step (1 s of plant time; up to 60x accelerated).
**Recycle:** the liquor loop closes **in time**, not by iteration: each unit reads its inlet streams
from the previous step. Because every vessel has hold-up, this is stable and physically honest, and
disturbances travel around the loop with realistic delays.

| Unit | Simplified model | Literature basis |
|---|---|---|
| Conveyor | Transport delay = length / speed; mass on belt | geometry |
| Mill | Throughput limited by power; product size vs specific energy | Bond work index [L] |
| PDS tank | First-order silica conversion with residence time and temperature | [L] |
| Heater | Effectiveness-NTU with fouling factor that grows with time | heat transfer basics |
| Digester | Gibbsite extraction approaches equilibrium A/C (solubility vs T and C) with first-order kinetics | gibbsite solubility correlations [L] |
| Flash tank | Adiabatic flash energy balance with boiling-point elevation | energy balance |
| Decanter / washer | Overflow solids vs flocculant dose, feed rate and rise rate; soda recovery by washing stages | settling flux, CCD wash efficiency [L] |
| Security filter | dP rises with solids loading; breakthrough above a limit | cake filtration [L] |
| Precipitator | Growth rate G = k exp(-E/RT) (A - A*)^2 per unit seed area | Misra-White-type kinetics [L] |
| Classifier | Split by cut size | partition curve [L] |
| Evaporator | Effect cascade: water removed = steam x economy; economy falls with fouling | multiple-effect balance |
| Calciner | Heat demand = sensible + reaction + moisture; LOI vs temperature; fuel = demand / LHV | stoichiometry, enthalpy |
| Cooling tower | Approach to wet bulb vs water flow and fan status | [L] |
| Boiler / turbine | Steam available = f(boilers online); header pressure dynamics | [A] |

**Control:** PID blocks (velocity form, anti-windup) with MAN/AUTO/CAS, for example digestion
temperature (TIC-305) cascading to steam flow (FIC-305).
**Alarms:** ISA-18.2-style states (normal, active unacknowledged, active acknowledged, returned
unacknowledged, shelved), priority, deadband and on-delay to avoid chattering.
**Historian:** ring buffer per tag (2 h at 1 s), downsampled for charts.
**Validation tests (Phase 7):** steady state reproduces the stream table in `02-process-flow.md`;
alumina and soda mass balances close within 1e-6 relative; stoichiometry (1.530 t hydrate per t
alumina); every scenario moves the expected variables in the expected direction.

## 6. Rendering design
- **Procedural geometry** for all equipment (no copyrighted CAD, no plant photos). Reusable
  parameterised components: `<Tank diameter height roof="cone" />`, `<PipeRun points={...} />`.
- **Instancing** for repeated parts: rack bents, conveyor idlers, handrail posts, bolts, tank shells
  of instanced trains. Target fewer than 300 draw calls.
- **Level of detail** with Drei `<Detailed>`: full platforms and ladders near the camera, simple
  boxes far away.
- **Flow animation**: instanced particles move along each stream's pipe curve in a vertex shader;
  speed is proportional to simulated flow, colour by stream type, hidden inside opaque pipes except in
  "x-ray" process-flow mode. Conveyor belts use a scrolling texture.
- **Cutaways**: per-material clipping planes plus internal geometry (rakes, draft tubes, tube bundles,
  cyclone vortex finders) that renders only in cutaway mode.
- **Lighting**: one shadow-casting directional sun with a fitted shadow camera, an HDRI for
  reflections, ambient occlusion, and light fog for atmosphere. Night mode adds area floodlights.
- **Picking**: R3F pointer events; equipment tag in `userData`; outline on hover; click focuses the
  camera and opens the equipment panel.
- **Cameras**: Drei CameraControls for orbit, pan, zoom and smooth fly-to; PointerLockControls for
  first person (walkable roads and platforms); orthographic top-down.

## 7. Main-thread / worker data flow
```
UI control -> bridge.send({type:'setpoint', tag, value}) -> worker engine
worker: every tick, step(); every 250 ms post Float32Array snapshot (transferable)
bridge -> plantStore.setSnapshot()  (no React re-render of the 3D scene)
scene components read values in useFrame() from the store via refs -> animate at 60 fps
panels subscribe with selectors -> re-render at 4 Hz at most
```

## 8. Modes (one state machine)
Overview, Process flow, Equipment, Cutaway, Animation, Simulation, Troubleshooting, Control room,
Learning, Energy, Water balance. Each mode sets: visible layers, camera behaviour, which panels open,
and colour overlay (for example the energy mode colours pipes by steam/fuel/power intensity).

## 9. Quality gates
- TypeScript strict, ESLint with import boundaries (`sim/` cannot import `react`, `three`, `ui/`).
- Data tests: every variable has unit, range, alarm order LL < L < H < HH, a basis tag and a source.
- UI wiring test: every button has a handler and a `data-testid`; Playwright clicks each one.
- Performance budget: 60 fps on a mid-range laptop at 1080p; JS bundle under 1.5 MB gzip (3D
  scene lazy-loaded); first meaningful frame under 4 s.
- Error handling: WebGL-unsupported fallback page, React error boundaries around the canvas and
  panels, automatic worker restart with a visible notice.
