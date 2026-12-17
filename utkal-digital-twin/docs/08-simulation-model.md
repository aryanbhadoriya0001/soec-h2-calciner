# 08 - Simulation model (illustrative teaching model)

**Status: every coefficient in this model is an assumption [A], or a literature-style trend [L],
calibrated so that a generic low-temperature Bayer refinery of about 2 Mtpa behaves plausibly.
None of it is Utkal data, and none of it is a plant setpoint. The engineer must review each
equation before using it for anything beyond teaching.**

Code: `src/sim/model.ts` (equations), `src/sim/params.ts` (every coefficient, with its tag),
`src/sim/engine.ts` (time stepping, faults, interlocks, commands), `src/sim/alarms.ts`,
`src/sim/historian.ts`, `src/sim/pid.ts`, `src/sim/thermo.ts`. Tests: `tests/sim.test.ts`,
`tests/links.test.ts`.

## 1. Structure

- **Lumped dynamics.** Each area is a small number of states (inventories, temperatures, ratios)
  with first-order lags: `x <- x + (x_target - x) * (1 - exp(-dt/tau))`. There is no spatial
  resolution, no pressure-flow network and no detailed kinetics.
- **Time step.** 10 s for the 24 h warm-up; at most 2 s substeps while running. Speed x1 to x600.
- **Execution.** A Web Worker runs the engine; the UI receives a snapshot at 10 Hz. If workers
  are not available the same engine runs on the main thread.
- **Units.** Internally t/h, m3/h, degC, bar(g), g/L, MW and GJ/h, chosen to match how operators
  read them. Conversions are explicit in the equations below.

## 2. States

| State | Meaning | Unit |
|---|---|---|
| stockpile | bauxite on the stockpile | t |
| pdsInv | slurry inventory in pre-desilication (PDS) | t bauxite equivalent |
| fTrue | true digestion bauxite feed | t/h |
| pdsT, tDig, tFill, tCalc | PDS, digester, precipitator fill and calciner temperatures | degC |
| foul | heater fouling fraction (0 = clean) | - |
| V, Ms | liquor volume and caustic soda mass in circulation | m3, t Na2CO3 eq. |
| acPreg, acSpent | pregnant and spent liquor A/C ratio | - |
| mudInv | mud in the decanter | t |
| settled[i], stoppedFor[i], isolated[i] | per precipitator: settled solids, time stopped, IL-04 isolation | %, s, bool |
| pH (production of hydrate as alumina) | precipitated alumina rate | t/h Al2O3 |
| hydInv, silo | hydrate storage, alumina silo | t |
| evapI, makeupI | PI integrators (evaporator steam, caustic make-up) | - |

## 3. Equations by area

**100 Bauxite handling.**
`d(stockpile)/dt = overland - millOut`. The reclaim conveyor stops on IL-07 or an empty pile.

**200 Grinding and PDS.**
- Mill feed follows the feed setpoint, with level correction:
  `millOut = clamp(feedRate + k_L (50 - pdsLevel), 0, nMills * millCap)`.
- `pdsLevel = 100 pdsInv / pdsCap`.
- Desilication efficiency (first-order form):
  `eta = 1 - exp(-k (T_PDS - T_min) tau / 4.5 h)`,
  where `tau = pdsInv / fTrue` is the hold-up in hours.

**300 Digestion.**
- Feed is limited by the number of running feed-pump circuits:
  `F_meas = min(feedRate, n_circ * circuitCap / liquorRatio)`.
- The flowmeter fault applies a bias `b` (up to 18 % low reading), so `F_true = F_meas / (1 - b)`.
- The liquor ratio controller acts on the measured value: `Q = liquorRatio * F_meas`. This is why
  a meter fault changes the real liquor-to-bauxite ratio.
- Heater fouling:
  `df/dt = foulBase * a (1 - eta)/(1 - eta_0) + foulFault * severity - a f`, with `a = 1/48 h`.
  Poor desilication grows scale; descaling removes it at 0.5 per hour.
- Preheat outlet temperature: `T_pre = 75 + 37.8 (1 - f)` degC.
- Digestion target temperature: `T = Tsat(P_g + 1.013) + BPE`, with `BPE = 0.03 C`.
  `Tsat` comes from the Antoine equation (`thermo.ts`) and `C` is the caustic concentration in g/L.
- Live steam need: `S = k_s (T - T_pre) + losses`, with `k_s = 5.96 Q / Q_nom`.
  The steam actually supplied is capped by the boilers that are available.
- Equilibrium A/C, linearised about 145 degC and 230 g/L:
  `AC_eq = 0.70 + 0.0055 (T - 145) + 0.0003 (C - 230)`.
- Pregnant A/C: `AC_p -> min(AC_eq, AC_s + 1000 avail / (Q C))`, where `avail = 0.36 F_true` t/h
  is the extractable Al2O3.

**400 Clarification.**
- Mud in: `mudIn = 0.4 F + undissolved Al2O3 + 2.6 x reactive SiO2 x F`. The last term is DSP.
- Underflow: `mudOut = min(ufCap (1 - 0.6 block), mudInv / 4 h)`.
- Bed level is `100 mudInv / mudInvMax`.
- Rake torque: `10 + 0.8 bed`. Overflow solids rise once the bed passes 55 %.

**420 Security filtration.**
Filtrate solids = overflow solids x (1 - mean efficiency of the running filters).
A torn cloth on filter A lowers its efficiency, and iron in the product follows filtrate solids.

**500 Precipitation.**
- Spent A/C uses second-order kinetics:
  `AC_s = AC* + 1 / (1/(AC_p - AC*) + k S f(T) agit)`.
  - Seed term: `S = (seed/400)^0.7`.
  - Temperature term: `f(T) = exp(-E (1/T_avg - 1/331.15 K))`.
  - Equilibrium: `AC* = 0.23 exp(0.03 (T_avg - 58))`, with `T_avg = T_fill - 12` degC.
  - `agit` is the fraction of the 12 agitators running.
- Yield in g/L: `C (AC_p - AC_s)`. Production in t/h Al2O3: `yield x Q / 1000`.
- A stopped agitator lets solids settle at 15 %/h; they resuspend at 20 %/h.
  IL-04 isolates a tank after 10 min stopped. Above 40 % settled the agitator cannot be restarted.

**600 Evaporation.**
- Steam is set by the operator (MAN) or by a PI controller on liquor tank level (AUTO).
  It is capped at 75 t/h per running line and by the steam that is left.
- Water evaporated = steam x economy. Economy = 4.25 (about 0.85 x 5 effects) x a vacuum factor
  that falls when cooling water is short.

**700 Calcination.**
- Reaction: `2 Al(OH)3 -> Al2O3 + 3 H2O`, so hydrate = 1.530 t per t Al2O3.
- Each running line takes up to 104 t/h Al2O3; feed is levelled on the hydrate inventory.
- Fuel: `2.75 + 0.0035 (T - 1000)` GJ/t.
- Quality trends:
  - LOI = `0.75 exp(-(T-1000)/55)` %
  - alpha-alumina = `4 exp((T-1000)/45)` %
  - BET = `72 - 0.18 (T-1000)` m2/g

**810/820 Utilities.**
- Steam supply: 160 t/h per boiler, of which 40 t/h goes to other users.
- Header pressure: `max(2, 10 - 12 x deficit / capacity)` bar(g).
- Cooling-water capacity: `flow x 4.186 x 9 K / 3600` MW.
- When cooling demand exceeds that capacity, the precipitator fill temperature rises by up to 40 K
  times the shortfall fraction, and evaporator economy falls.

**Water and caustic balance.**
- `dV/dt = wash water + hydrate wash + bauxite moisture + NaOH make-up + wash-valve leak - cake
  moisture - hydrate moisture - evaporation`.
- `dMs/dt = make-up - losses`, where losses are DSP soda plus soda in the mud cake.
- The wash ratio (1.7256 t water per t mud) is calibrated so that the liquor level is steady at the
  default point. Everything else follows from it.

## 4. Interlocks (illustrative logic)
Eight trips: IL-01 digester pressure HH, IL-02 flash tank level HH, IL-03 rake torque HH, IL-04
agitator stopped > 10 min, IL-05 calciner O2 LL / flame failure, IL-06 ID fan trip, IL-07 conveyor
pull-cord, IL-08 condensate conductivity HH.

Each trip latches. *Test* forces the initiating signal for 120 simulated seconds. *Reset* is
refused while the cause is still present. Real trip systems (SIS and burner management) are designed,
proof-tested and bypass-controlled under site procedures. This demo does none of that.

## 5. Alarms
Alarms follow the ISA-18.2 state model: UNACK, ACKED and RTN_UNACK, plus shelving.
- Priority: LL and HH are P1, L and H are P2, and quality alarms are P3.
- Deadband is 1 % of span, to stop chattering.
- Limits are in `src/data/variables.ts`. They are teaching values, not alarm-rationalisation results.

## 6. Default steady state (from the code; the engineer should check it)
| Quantity | Model value | Comment |
|---|---|---|
| Alumina production | about 240 t/h = 2.0 Mtpa at 8,330 h | matches public nameplate [P]; the model is calibrated to it |
| Precipitation yield | about 78 g/L Al2O3 | typical literature range 70-90 [L] |
| A/C pregnant / spent | 0.70 / 0.36 | |
| Digestion temperature / pressure | 145 degC / 2.4 bar(g) | low-temperature gibbsite digestion [L] |
| Total steam | about 400 t/h | |
| Energy | about 8 GJ/t Al2O3 | literature 7-12 GJ/t for gibbsite refineries [L] |
| Caustic use | about 35 kg NaOH/t | |

## 7. Tests that hold the model honest
- Thermodynamics: psat(100 degC) = 1.013 bar; tsat(psat(T)) = T.
- PI controller: anti-windup works.
- The default state has no alarms; balances close to 1e-6 including accumulation.
- Each of the 10 controls moves its downstream variables in the documented direction.
- Each of the 9 scenarios raises its expected alarm; SC-01 recovers when the standby pump starts.
- Interlock test, trip and reset; IL-04 sanding; the alarm state machine; the historian.
- Every UI reference (P&ID tags, 3D links, lessons, tour, scenarios) exists in the model.

## 8. Known simplifications (gaps)
- No hydraulics: flows are set directly, and pumps have no curves.
- One lumped liquor inventory, with no tank-by-tank composition.
- No impurity build-up (carbonate, organics, oxalate), no hydrate particle-size distribution beyond
  a "fines" index, and no scale growth in the evaporators.
- No equipment-level energy balance in the evaporators. Economy is a fixed factor.
- The power-plant model is a single linear factor.
