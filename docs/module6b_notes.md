# Module 6B - Hourly renewable supply and dispatch (Rev A, draft for review)
Code: `model/renewables.py`, `scripts/run_module6b.py`. Tests: `tests/test_renewables.py` (139 pass in total).

## IMPORTANT: the profile is synthetic
No public hourly solar and wind data could be loaded in this session, so the default profile is generated (fixed seed, parameters tagged [A] in `config/plant.yaml` under `renewables`): annual mean capacity factor solar 0.19, wind 0.22. Every output file is labelled SYNTHETIC. The method, the shape of the trade-offs and the tests are real. The hours and grid shares are NOT site values. To use real data put `data/hourly_profile.csv` (columns hour, solar_cf, wind_cf; 8,760 rows, values 0 to 1) in the repo and set `renewables.profile_source` to `csv`; the loader validates it.

## Method
Rated power P comes from Module 4 (kWh/kg x kg/h). Each hour: supply = P x (solar ratio x solar_cf + wind ratio x wind_cf); load = supply/P capped at 1; the plant is off below its minimum load (SOEC 0.30, PEM 0.10, alkaline 0.30, all [A]). Option "grid holds minimum load": when supply is too low the grid tops up to the minimum load so the SOEC stays hot. Outputs: equivalent full-load hours, grid energy share, starts per year, curtailment. These feed Module 6 (hours to LCOH) and Module 7 (renewable fraction to kgCO2e/kg, gas-steam SOEC).

## Results (synthetic profile, SOEC with HP steam; full table in `outputs/module6b_dispatch_scenarios.csv`)
- Renewable only, 2x solar + 1x wind: 4,096 equivalent hours, 0 % grid, 1.60 kgCO2e/kg (passes), but about 400 starts a year.
- Renewable only, 3x solar + 2x wind: 5,102 hours, 42 % of supply curtailed.
- Holding minimum load from the grid raises hours (2x + 1x: 5,203) but the grid share becomes 21 %, giving 7.9 kgCO2e/kg: it fails the 2 kg limit, which allows only about 1.3 % grid for this case.
- LCOH (base 4 INR/kWh power price) falls from about 2,100 INR/kg at 1,450 hours to about 730 at 5,700 hours.

## What it tells you
1. Hours come from renewable oversizing, and oversizing means curtailment. Grid top-up buys hours at the price of compliance.
2. For the SOEC, hot standby from the grid is the compliance trap. Hot standby must come from the renewable supply, a battery, stored protective gas or accepting cold starts (thermal cycling is not modelled).
3. About 300 to 400 starts a year is a stack-life question that Module 5 does not price.

## Limits
- Synthetic profile. No site data, no correlation between solar and wind beyond what the parameters give, no leap year, no forecasts.
- **LCOH uses the base power price of 4 INR/kWh at every oversizing ratio. The cost of building 2x to 3x renewable capacity and of curtailed energy is NOT included.** Treat the LCOH column as hours-only.
- The grid factor, T&D loss and minimum loads are open (see Module 7).
- No storage, no battery, no ramp-rate limits.

## Verification checklist
- [x] Hand-checked dispatch case (50 equivalent hours, 100 operating hours) in the tests.
- [x] Renewable fraction + grid share = 1; load never above rated; more renewables gives more hours and less grid.
- [ ] USER: supply a real hourly profile (public source) and rerun.
- [ ] USER: decide how hot standby is powered.
