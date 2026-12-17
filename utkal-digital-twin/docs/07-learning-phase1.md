# 07 - Learning module, Phase 1: reading a Bayer refinery

For a graduate engineer trainee. Work through the calculations by hand before reading the answer.
All numbers are illustrative [A]/[L]; use your plant's own approved data only inside the plant,
never in this repository.

## Lesson 1 - Why caustic dissolves bauxite and then gives the alumina back
Aluminium hydroxide is **amphoteric**: it dissolves in strong base as aluminate, Al(OH)4-.
How much can dissolve (the **equilibrium solubility**, A*) rises steeply with **temperature** and
with **free caustic**. The Bayer process exploits that slope twice:
- **Hot and strong** (digestion, ~145 degC for gibbsite): A* is high, so gibbsite dissolves until the
  liquor approaches A/C about 0.70.
- **Cooler and seeded** (precipitation, ~70 degC falling to ~55 degC): A* is low, so the liquor
  is **supersaturated** (A > A*). It wants to precipitate but does so slowly unless there is seed
  surface, which is why seed charge is a key variable.
The **driving force** in both steps is the distance from equilibrium. Digestion is fast (minutes)
because it is hot. Precipitation is slow (tens of hours) because it is cool and crystal growth is
surface-limited. That single fact explains why digesters are small and precipitators are huge.

**Why low temperature at Utkal?** Gibbsite dissolves fully at 140-150 degC. Boehmite needs above
~200 degC. A gibbsitic bauxite can therefore be digested at low temperature and pressure, with less
steam and thinner vessels. Any boehmite present is lost to the mud, which is part of the cost of choosing a
low-temperature process [L].

## Lesson 2 - Red side and white side
The **security filter is the border**. Upstream, every pipe carries red solids and wear, scale and
settling dominate the engineering. Downstream, the liquor must stay clean enough that the product meets
iron and silica specifications for smelting. A single torn filter cloth can turn a week of product
off-specification, which is why polished-liquor solids are one of the most watched numbers in the plant.

## Worked calculations

### C1 - Liquor flow needed for a production rate
Given: 2.0 Mtpa, 95% availability; C = 230 g/L; A/C pregnant 0.70, spent 0.36.
1. Hours: 8,760 x 0.95 = 8,322 h/y. Rate: 2.0e6 / 8,322 = **240 t/h Al2O3**.
2. Yield per m3 = C x delta(A/C) = 230 x 0.34 = **78.2 kg/m3**.
3. Liquor flow = 240,000 / 78.2 = **3,070 m3/h**.
Insight: a 0.01 rise in pregnant A/C at constant flow adds 2.3 kg/m3, i.e. **+3% production**
with no new equipment. That is why digestion A/C is watched so closely.

### C2 - Bauxite factor and recovery
TAKRAF built the conveyor for 4.5 Mt/y of bauxite for a 1.5 Mtpa refinery [P]: 3.0 t/t.
If bauxite has 45% total Al2O3 [A], 3.0 t contains 1.35 t Al2O3 per t of product: **74% recovery**.
Question Q3 below asks where the other 26% goes.

### C3 - Digester pressure from temperature
Saturated water at 145 degC: p = 4.13 bar(a) (Antoine equation with high-temperature water constants; IAPWS steam tables give 4.15).
Caustic liquor boils at a higher temperature than water (boiling-point elevation, several K), so its
vapour pressure at 145 degC is lower than that of water. The vessel also holds non-condensable gas
and steam-injection back-pressure. So a digester at 145 degC runs at roughly **2-5 bar(g)** (the simulator's illustrative default is
2.4 bar(g), see doc 08), far less
than a high-temperature (250 degC, ~40 bar(a)) boehmite digester. Design consequence: thinner shells,
cheaper flash train, lower-pressure steam.

### C4 - How much vapour a flash tank makes
Slurry cools from 145 to 105 degC through the flash train. With cp about 3.2 kJ/kg K and latent
heat about 2,230 kJ/kg:
vapour fraction = cp x dT / lambda = 3.2 x 40 / 2,230 = **5.7% of the slurry mass**.
For ~4,400 t/h of slurry that is ~250 t/h of vapour recovered to the heaters: comparable to the
whole live-steam demand. **Flash heat recovery roughly halves the digestion steam requirement.**
Why the published note about venting matters [P]: any vapour vented instead of recovered must be replaced
with live steam from the boilers.

### C5 - Evaporation steam
Water removed: about 2.5 t per t alumina [A], so 600 t/h. A 5-effect falling-film train has an economy of
about 0.85 x 5 = 4.25 t water per t steam [L], so steam is 600 / 4.25 = **141 t/h**.
If tube fouling cuts economy by 10%, steam rises to 157 t/h; if steam is capped, water stays in the
liquor, C falls and C1 shows that production falls. Evaporation is a production limit, not just a
utility.

### C6 - Calcination
2 Al(OH)3 -> Al2O3 + 3 H2O. Molar masses 78.00 and 101.96 g/mol.
- Hydrate per tonne alumina = 2 x 78.00 / 101.96 = **1.530 t** (0.530 t chemically bound water).
- With 7% free moisture, wet feed = 1.530 / 0.93 = **1.645 t/t**.
- Reaction heat: dHf (kJ/mol): gibbsite -1,293.2, alpha-alumina -1,675.7, water vapour -241.8.
  dH = -1,675.7 + 3(-241.8) - 2(-1,293.2) = **+185 kJ/mol = 1.82 GJ/t** (to alpha-alumina; smelter
  grade alumina is mostly transition aluminas, so treat this as an approximation).
- Modern GSC total specific heat is about 2.8-3.1 GJ/t [L05]: the rest is evaporating 0.65 t of water
  and sensible heat leaving in the gas and product. Cyclone coolers recover product heat to combustion air.

### C7 - Plausibility check against a public number
Heating 3,000 m3/h of liquor from 105 to 145 degC: 3,000 x 1.3 t/m3 x 3.2 kJ/kg K x 40 K = 139 MW,
equal to ~238 t/h of condensing steam. Public: 3 circuits x 75 t/h = 225 t/h [P].
Same order of magnitude, so the model basis is plausible, but **this does not validate** Utkal's actual
temperatures, flows or heat recovery (C4 shows the split matters).

## Equipment card template (used for every item in Phase 6)
Filled example: **300-DG-01 digester**.
| Question | Answer |
|---|---|
| What is it? | A vertical pressure vessel where hot caustic slurry is held long enough for gibbsite to dissolve |
| Why installed? | Provides residence time at temperature so extraction approaches equilibrium |
| How does it work? | Slurry enters near the bottom or top, flows through 4 vessels in series (series operation narrows the residence time distribution) |
| Why here? | After heating (needs temperature) and before flashing (needs to release pressure and recover heat) |
| In / out | In: heated spent liquor + PDS slurry (+ live steam). Out: digested slurry to flash train |
| If it fails? | Lower extraction -> lower A/C -> lower production; a leak means hot caustic spray (severe burn hazard) |
| Process engineer watches | Temperature profile, A/C of blow-off liquor, residence time, undissolved gibbsite in mud |
| Mechanical engineer inspects | Shell thickness (erosion at inlets), caustic stress corrosion cracking at welds, scale build-up, PSV condition, agitator or nozzle wear |
| Instrument engineer monitors | Temperature elements (thermowell erosion), pressure transmitters (plugged impulse lines; use diaphragm seals), level by radar or nuclear gauge, PSV test records |

## Challenge questions
1. Why is the spent liquor heated mainly with **flash vapour** rather than live steam, and what limits
   how much flash heat can be recovered?
2. Pre-desilication happens **before** digestion. What would happen to the digestion heaters if it
   were skipped?
3. The recovery in C2 is about 74%. List four places the missing alumina goes.
4. Why are washers operated **counter-current**? Show with a 3-stage example how soda recovery changes
   with wash-water ratio.
5. Precipitation temperature: lowering it raises yield but makes the product finer. Why, and why does
   the smelter care about fines?
6. Why does a GSC run slightly **below atmospheric pressure**?
7. Utkal stacks filter-pressed residue at 78-79% solids instead of pumping slurry to a pond. List three
   environmental and two process benefits.
8. Which three variables would you put on a shift handover sheet for the digestion area and why?

Hints: Q1 temperature approach in heaters and scaling; Q3 boehmite, Al in goethite, DSP, mechanical
losses; Q6 dust containment and safety; Q7 caustic and water recovery, land area, dam-failure risk.

## Practical tasks for you (before Phase 2)
- **T1 Verify the public facts.** Open each source in `references.md` (network-blocked for me) and
  mark each [P] row in `01-public-research.md` as confirmed, changed or wrong.
- **T2 Get the public EIA.** On the PARIVESH / environmentclearance.nic.in portal, find the Utkal EIA
  for the 3.0 Mtpa expansion (file J-11011/753/2007-IA.II(I)). Extract: water source and allocation,
  wind rose, bauxite analysis, raw-material consumption table, land-use breakdown.
- **T3 Redo C1, C4, C5 and C6** by hand with your own assumptions and compare.
- **T4 Decide the open modelling choices** listed below.
- **T5 Learn safely on site.** Ask your mentor to walk you along the actual flow from bauxite to
  silo. Do not copy any drawings, DCS screens, numbers or photos into this project.

## Decisions needed from you
| # | Decision | Recommendation |
|---|---|---|
| D1 | Design capacity basis | 2.0 Mtpa (verified expansion stage) with capacity as a slider |
| D2 | Calciner fuel shown | Generic "calciner fuel" with selectable fuel oil / natural gas / producer gas until a public source is found |
| D3 | Number of washers | 5 deep-cone washers (generic) |
| D4 | Project name in public | "Bayer Refinery Digital Twin, inspired by a public Indian refinery configuration" unless Hindalco approves use of the Utkal name |
| D5 | Repository | Move this folder to its own GitHub repository before Phase 3 (it is unrelated to the SOEC project) |
