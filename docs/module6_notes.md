# Module 6 - Sensitivity analysis (Rev A, draft for review)
Code: model/sensitivity.py. Run: `python scripts/run_module6.py`. Tests: tests/test_sensitivity.py, tests/test_audit.py (105 tests pass in total).
All lever ranges are [A] judgement (config `sensitivity`), except the SOEC CAPEX points 500 / 950 / 2,500 USD/kW and 40,000 h stack life, which come from the DOE assessment (S18).

## Method
One-at-a-time (tornado): each lever goes to its low and high value, everything else stays at the Module 5 base (SOEC with HP steam 705 INR/kg, alkaline 369). Swing = |LCOH(high) - LCOH(low)|.
Plant capacity factor and annual operating hours are the same lever (capacity factor = hours / 8,760), so they are one row. Specific energy also rescales the rated kW and therefore CAPEX (the DOE price is per kW).
Beyond the tornado: an hours sweep, a two-way map (SOEC CAPEX x electricity price, as SOEC minus alkaline), and a cumulative reduction path.

## Results (INR/kg, plant gate)
| Lever (range) | SOEC + HP steam: low / high | swing | Alkaline: low / high | swing |
|---|---|---|---|---|
| Full-load hours (8,000 / 3,000) | 590 / 1,162 | 572 | 338 / 499 | 161 |
| Installation factor (1.2 / 2.0) | 640 / 899 | 260 | 352 / 423 | 71 |
| Electrolyser CAPEX (x0.7 / x1.3) | 579 / 831 | 252 | 336 / 403 | 67 |
| Discount rate (6 % / 14 %) | 604 / 817 | 213 | 343 / 399 | 55 |
| Electricity price (2.5 / 6 INR/kWh) | 639 / 792 | 153 | 286 / 480 | 194 |
| Specific energy (x0.95 / x1.10) | 672 / 771 | 99 | 352 / 404 | 52 |
| O&M fraction (2 % / 5 %) | 673 / 770 | 97 | 361 / 387 | 27 |
| Stack life (x2 / x0.5) | 685 / 752 | 67 | 367 / 383 | 16 |
| HP steam price (0 / 1,600 INR/GJ) | 684 / 725 | 41 | - | - |

## What it tells you
1. **The two technologies are driven by different things.** The SOEC is a capital story (hours, installation factor, CAPEX and financing are the top four). Alkaline is an energy story (electricity price is first). Money spent on cheaper power helps alkaline about 1.3 times more than the SOEC; money spent on capital helps the SOEC about 3.8 times more.
2. **Capacity factor is the single biggest lever for the SOEC.** At 3,000 h it reaches 1,162 INR/kg. Capital and fixed costs per kg scale as 1/hours.
3. **No single lever makes the SOEC cheaper than alkaline.** The map shows SOEC wins only at about 500 USD/kW or below (at 4 INR/kWh), and at 950 USD/kW it is still 52 to 93 INR/kg dearer for any electricity price from 2.5 to 6.
4. **Reduction path for the SOEC (levers added in order):** 705 -> 445 (CAPEX to 950 USD/kW) -> 425 (stack life 40,000 h) -> 376 (8,000 h) -> 331 (3 INR/kWh) -> 310 (free steam). That is a 56 % cut, and 66 % of it comes from CAPEX alone. Alkaline with the same hours and power price reaches 282, so even the full path leaves the SOEC about 28 INR/kg behind. Alkaline was not given any DOE learning, so this path favours the SOEC.
5. **Stack life and steam price are second-order here** (67 and 41 INR/kg swing). Cheap steam is nice but is not what decides the economics.
6. **Auxiliary assumption (D-013):** 3.2 versus 0.39 kWh/kg is about a 6 % energy difference, inside the specific-energy range. It cannot change any ranking.

## Limits (state these in the interview)
- One-at-a-time ignores interactions. The map and the path show two; others (hours with power price, hours with financing) are not covered.
- **Hours and electricity price are not coupled.** In reality, running more hours needs firmed power that costs more. A solar-only supply gives roughly 2,000-3,000 h but cheap power; a calciner needs about 8,000 h or more. That trade-off needs an hourly renewable profile (Module 6B, open).
- Ranges are judgement, not probability distributions, so "swing" is a ranking tool, not a confidence band. A Monte Carlo run needs sourced distributions first.
- Prices are real, pre-tax, no subsidy or carbon value. The SIGHT incentive and a carbon price could shift LCOH materially.
- LCOH uses price per kWh. If the renewable farm size is fixed (not the price), the SOEC makes about 26 % more hydrogen per MWh than alkaline (53.6 / 42.5). That advantage is not in this LCOH.

## Verification checklist
- [x] Every lever at its base value reproduces the base LCOH (test). Inputs are never mutated (test).
- [x] CAPEX multiplier is linear (midpoint test); electricity swing lies between year-1 and lifetime-average energy x price change (test).
- [x] Hours sweep decreasing; hours above 8,760 rejected (test).
- [x] Map break-even near 500 USD/kW agrees with the Module 5 bisection (503); map corner equals Module 5 base (test).
- [x] Reduction path starts at base and falls monotonically; SOEC-only levers do not move the alkaline reference (test).
- [ ] USER: confirm the lever ranges are sensible (you may want 2,000-3,000 h for solar-only).

## Open questions
1. Should Module 6B build an hourly solar-wind profile so that hours and power price are linked?
2. Which target matters for your story: lowest LCOH (alkaline wins) or lowest electricity per kg when renewable supply is limited (SOEC wins)?
3. Interview question: why does the SOEC LCOH rise by 457 INR/kg when hours fall from 6,000 to 3,000 while alkaline rises only 130? Answer in terms of capital cost per kg.
