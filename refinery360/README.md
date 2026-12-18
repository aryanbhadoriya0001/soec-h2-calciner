# Integrated Refinery 360

A browser-based training digital twin of a **fictional, generic** integrated refinery and petrochemical complex (1 500 t/h crude). It is built on a first-principles simulation engine written in TypeScript.

> **Status:** a conceptual training model. It uses public correlations and synthetic crude assays. It closes mass and element balances exactly and reproduces realistic trends. It is **not** validated against any operating plant and must not be used for design, operating or compliance decisions. Prices are placeholders [O]. The layout, displays and procedures are original and generic: none is copied from a real site, licensor or DCS vendor.

## Quick start

```bash
cd refinery360
npm install
npm run dev        # http://localhost:5173
npm test           # 100 automated tests
npm run build      # static site in dist/ (deploy to any static host; base path is relative)
```

Deploy: copy `dist/` to any static web host (GitHub Pages, Netlify, S3, an internal web server). There is no backend: the engine runs in a Web Worker inside the browser.

## What is in it

| Section | What it shows | Engine behind it |
|---|---|---|
| 1 Plant overview | KPIs, Sankey (crude → products), specs, closure check, CO2, H2 network, live dynamic values | `flowsheet/refinery.ts` |
| 3D plant | Procedural plant with zones, columns, furnaces, tanks, racks, cooling towers, flare. Camera modes: orbit, top, unit focus, first-person walk, cutaway, flow tracking. Click a unit to see its live data. | React Three Fiber |
| 2–13 Unit pages | Why the unit exists, feed, products, principle, variables, chemistry, problems, what each discipline monitors; live KPIs and streams; **what-if** re-solves the whole refinery | `units/*.ts` |
| 14 Control room | Original P&ID-style displays for 6 areas, faceplates (MAN/AUTO/CAS, SP/OP, tuning), trends, ISA-18.2 alarm summary, 2oo3 overfill interlock, loop-tuning studio | `dynamics/*.ts` |
| 15 Optimisation | Delta-base LP crude slate with shadow prices, verified by a rigorous re-run; ε-constraint CO2 trade-off; Pareto search; tornado; pinch analysis; fouling economics | `analysis/optimise.ts`, `analysis/energy.ts` |
| 16 Troubleshooting | 16 disturbances injected into the live plant; symptoms, root causes, investigation path, five whys, fault tree (minimal cut sets, importance), FMEA, plant-wide steady impact, cause-and-effect matrix, mystery-fault challenge | `analysis/scenarios.ts`, `rca.ts`, `causeEffect.ts` |
| Safety & environment | LOPA, SIS PFDavg/SIL, API 520 relief, API 521 fire case and flare radiation, firewater, HAZOP, HAZID, bow-tie, gas detection, area classification; screening air/water footprint and scenario comparison | `analysis/safety.ts`, `analysis/environment.ts` |
| 17 Learning centre | Plain-language basics, 25 MCQs with explanations, interview questions, hands-on exercises, guided tour | `app/data/learn.ts` |
| Models & validation | Model card for every unit, validation status, asset hierarchy, tests, limitations | — |

## Architecture (four digital-twin layers)

```
 Browser UI (React, Tailwind, ECharts, R3F)          Web Worker (engine)
 ┌──────────────────────────────────────┐   RPC    ┌──────────────────────────────────────────────┐
 │ Physical layer: 3D plant             │ <──────> │ Process: thermo (PR/SRK, IAPWS), streams,     │
 │ Process layer: overview, unit pages  │  ticks   │   ~30 unit models, flowsheet, pools, econ     │
 │ Control layer: DCS, troubleshooting  │ <─────── │ Control: lags, valves, sensors, PID, alarms,  │
 │ Analytics: optimisation, safety, env │          │   interlock (real-time x speed)               │
 └──────────────────────────────────────┘          │ Analytics: LP, Pareto, pinch, RCA, LOPA       │
                                                   └──────────────────────────────────────────────┘
```

- `src/sim/` is the engine (no UI code). Every parameter is in a register with a unit, a tag ([C]/[L]/[A]/[R]/[O]) and a valid range.
- `src/app/engine/worker.ts` runs the engine off the UI thread. It streams snapshots of the dynamic plant at 5 Hz.
- `tests/` covers thermodynamics, every unit's element balance, whole-refinery closure under four configurations, specs, dynamics/PID/alarms, pinch, LOPA/SIL, the API 520 example, and LP verification.

## Public-data site case: Jamnagar-type complex

`src/sim/data/jamnagar.ts` holds a register of **published** facts about the Jamnagar refining complex (crude capacity
1.4 million bbl/d, Nelson complexity index 21.1, two refineries, paraxylene 4.6 Mt/y, off-gas cracker 1.7 Mt/y ethylene,
petcoke gasification, the 2007 design capacities of the second refinery), each with its source URL and date.
`src/sim/flowsheet/site.ts` represents the complex as two refinery blocks. Each block is the full training flowsheet at one
train (~255 kbbl/d) with an **assumed** [A] crude slate, routing and hydrotreating severity, scaled by the number of
equivalent trains (`k = capacity / train capacity`; n trains gives n times the flows). Hydrogen comes from a new
petcoke-gasification unit (`src/sim/units/gasifier.ts`, U-560: stoichiometric gasification + shift + PSA with a lumped
efficiency [A]; element balance closes exactly, including slag). The page "Jamnagar public-data case" shows the facts,
the assumptions, site totals and a model-vs-nameplate comparison. The gaps are left visible on purpose: the model is not
calibrated to the site. The top-bar selector loads one train of either refinery into the whole simulator (overview, units,
DCS, troubleshooting, optimisation, 3D).

This is an independent educational approximation. It is not affiliated with or endorsed by the owner, uses no operating,
design or confidential data, uses no logos or trademarks, and the 3D layout is generic. Numbers are model outputs, not site
performance.

## Calculation reporting

The **Models & validation** page shows the model card for every unit: model, basis and sources, validation status and element-balance error. Status levels:
- **code-verified:** checked against hand calculations or textbook examples.
- **trend-validated:** directions and magnitudes plausible against published generic ranges.
- **illustrative:** a simplified representation.

## Integrity rules followed

- No proprietary layouts, PFDs, P&IDs, operating data or vendor DCS screens are used.
- Safety and troubleshooting content is conceptual and non-procedural.
- Emissions are screening estimates, not a regulatory or compliance calculation.
- Unknown prices and costs are tagged OPEN [O].

See `docs/references.md` for the sources.
