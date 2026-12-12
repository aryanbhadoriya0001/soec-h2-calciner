# CLAUDE.md - project context and rules

## Project
Conceptual design and techno-economic model of a 2 TPD steam-integrated SOEC green hydrogen plant
supplying a gas suspension calciner in an alumina refinery, with PEM (Rio Tinto Yarwun validation)
and pressurized alkaline (benchmark) cases. See README.md and config/plant.yaml.

## Working method
- Start in plan mode. Read this file and config/plant.yaml first. Do not write code before the plan is agreed.
- One module per session. Write tests, run them, then commit.
- The engineer (user) verifies equations and assumptions. Never present generated numbers as verified.

## Units and conventions
- SI units internally (kg, s, J, Pa, K, W, mol). Convert at input/output with Pint. Report kWh/kg, bar, degC only at the edges.
- Always label efficiency as cell, stack or system, AND as LHV or HHV. LHV H2 = 120 MJ/kg, HHV = 141.8 MJ/kg.
- Distinguish electrical-only efficiency from electricity-plus-heat efficiency (SOEC steam).
- Distinguish theoretical water use (about 9 kg/kg H2) from actual plant water use.
- Normal cubic metre convention must be stated whenever Nm3 is used.

## Coding rules
- No hard-coded assumptions: every parameter comes from config/plant.yaml with unit, tag and source id.
- Validate inputs (units, ranges). Raise clear errors for impossible values (efficiency > 100% on a stated basis, negative flows).
- Log calculations. Outputs must be reproducible from config alone.
- Keep inputs, calculations, reports and plotting in separate modules.
- Every function: docstring with equation and source id.

## Data integrity (strict)
- Never invent prices, performance data, quotations or references. If unknown, mark OPEN and ask.
- Tag every parameter: [C] confirmed by user, [L] literature, [A] assumption, [R] reference pack, [O] open.
- Source ids refer to docs/references.md. Prefer tier A sources.
- Public data and generic assumptions only. No employer-confidential data in this repository.

## Required tests (minimum)
- Faraday's law: H2 mol/s = I / (2F) times Faradaic efficiency, checked against a hand calculation.
- Mass balance closes within 1e-6 relative error for H2, O2 and H2O.
- Energy balance closes; efficiency below 100% on the stated basis.
- Modular scaling: n modules gives n times flows.
- Validation: PEM 2.5 MW case compared with Rio Tinto published production range.

## Build order
electrolyzer -> balances -> sizing -> economics -> sensitivity -> safety/carbon -> reports.
