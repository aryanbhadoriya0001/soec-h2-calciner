# Bayer Refinery Digital Twin (inspired by Utkal Alumina, Rayagada)

An interactive, animated 3D digital twin of a Bayer-process alumina refinery, built for learning and
portfolio use. The process configuration is **inspired by** Hindalco's Utkal Alumina International Ltd
(UAIL) refinery at Doraguda, Rayagada, Odisha, using **public information only**.

> **Status: v0.3. Phase 1 docs complete; first working 3D refinery (Phase 3-4 foundation).**
> Process simulation, control room and troubleshooting are not built yet (see `docs/06-roadmap.md`).

## Run it
```bash
npm install
npm run dev        # http://localhost:5173
npm test           # data integrity tests (Vitest)
npm run build      # static site in dist/
node scripts/smoke.mjs screenshots   # after build: browser smoke test + screenshots (needs Playwright)
```
Needs a desktop browser with WebGL 2.

## What works now (v0.3)
- Whole refinery site from the Phase 1 plot plan: red side, white side, utilities, residue stacking,
  roads, fence, rail siding, 3-tier pipe racks with colour-coded pipelines.
- About 50 equipment items (over 120 units drawn) built from parameterised components: digesters,
  flash tanks, decanters, deep-cone washers, precipitators, falling-film evaporators, gas suspension
  calciner towers, ESPs, stacks, mills, stockpiles, stacker, bridge reclaimer, conveyors, cooling towers, silos.
- Animation: bauxite on belts, rotating mills, rakes, agitators, cooling tower fans, travelling
  stacker and reclaimer, stack and cooling tower plumes, calciner burner glow.
- Process-flow mode: 16 animated stream paths (slurry, liquors, mud, hydrate, steam, condensate,
  alumina, cooling water) with legend.
- Click any equipment (in 3D or the left list) for its panel: function, working principle, streams,
  instruments, failure effects, what process / mechanical / instrument engineers watch, public facts
  and sources with basis tags.
- Camera: orbit, pan, zoom, isometric overview, top view, smooth fly-to areas and equipment.

## What this model is, and is not
- It **is** a technically reasonable, illustrative Bayer refinery whose *configuration* follows what
  Hindalco, its suppliers and regulators have published about Utkal (see `docs/01-public-research.md`).
- It is **not** a reproduction of Utkal's drawings, dimensions, layout, setpoints or control system.
  Every dimension, setpoint and alarm limit is an illustrative engineering estimate and is tagged.
- It is **not** an operating procedure. Troubleshooting content teaches principles; plant actions
  always follow the site's approved SOPs, permits and the shift-in-charge's instructions.

## Data tags used everywhere
| Tag | Meaning |
|---|---|
| **[P]** | Public, Utkal-specific, from a primary source (company, regulator, equipment supplier) |
| **[S]** | Utkal-specific but from a secondary source (trade press); confirm against a primary source |
| **[L]** | Generic Bayer-process literature value, not Utkal-specific |
| **[A]** | Illustrative engineering assumption made for this model (reason given) |
| **[O]** | Open: unknown, needs a public source or the engineer's decision |

Source ids (P01, L03, ...) refer to `docs/references.md`.

## Phase 1 documents
| # | Document | Content |
|---|---|---|
| 1 | `docs/01-public-research.md` | What is publicly known about Utkal, with conflicts and gaps |
| 2 | `docs/02-process-flow.md` | Block and detailed PFD, stream list, illustrative balance |
| 3 | `docs/03-equipment-register.md` | Tagged equipment list, connections, instruments |
| 4 | `docs/04-zoning-and-layout.md` | Red, white and utility areas; 3D plot plan; pipe racks; colours |
| 5 | `docs/05-software-architecture.md` | Stack, folders, data model, simulation engine, rendering |
| 6 | `docs/06-roadmap.md` | Phases 1 to 10 with acceptance tests |
| 7 | `docs/07-learning-phase1.md` | Engineering lessons, worked calculations, questions, tasks |
| - | `docs/references.md` | Source list |

## Code layout
`src/data` plant definition (areas, equipment register, streams, sources, learning content) |
`src/scene` Three.js rendering (React Three Fiber) | `src/ui` panels | `src/state` Zustand store |
`tests` Vitest data tests | `scripts/smoke.mjs` browser smoke test.
Stack: React 19, TypeScript, Vite, Three.js via React Three Fiber and Drei, Zustand, Tailwind CSS.
The process simulator (Phase 7) will be a separate pure-TypeScript module in a Web Worker
(`docs/05-software-architecture.md`).

## Confidentiality
Public data and generic assumptions only. Do not add drawings, DCS screenshots, setpoints, tag lists,
photos or any other internal Hindalco/UAIL information. Using the Utkal name or any company branding in
a public portfolio needs the employer's permission. Until then, describe the project as "a Bayer
refinery digital twin inspired by a public Indian refinery configuration".
