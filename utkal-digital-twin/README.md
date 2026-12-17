# Bayer Refinery Digital Twin (inspired by Utkal Alumina, Rayagada)

An interactive, animated 3D digital twin of a Bayer-process alumina refinery, built for learning and
portfolio use. The process configuration is **inspired by** Hindalco's Utkal Alumina International Ltd
(UAIL) refinery at Doraguda, Rayagada, Odisha, using **public information only**.

> **Status: Phase 1 complete (research and process architecture), draft for engineer review.**
> No application code yet. Phase 2 (detailed PFD data model and zoning) starts after review.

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

## Planned technology
React + TypeScript + Vite, Three.js via React Three Fiber and Drei, Zustand state, Tailwind CSS,
Recharts trends, a framework-free TypeScript simulation core in a Web Worker, and Vitest and Playwright tests.
Details are in `docs/05-software-architecture.md`.

## Confidentiality
Public data and generic assumptions only. Do not add drawings, DCS screenshots, setpoints, tag lists,
photos or any other internal Hindalco/UAIL information. Using the Utkal name or any company branding in
a public portfolio needs the employer's permission. Until then, describe the project as "a Bayer
refinery digital twin inspired by a public Indian refinery configuration".
