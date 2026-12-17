# 02 - Process flow: from bauxite to smelter-grade alumina

Basis: 2.0 Mtpa alumina [A], 95% availability, so 8,322 h/y and **240 t/h Al2O3**.
All numbers in this document are **illustrative model values**, not Utkal data, unless tagged [P].

## 1. The Bayer cycle in one paragraph
Hot caustic soda liquor dissolves the aluminium minerals in bauxite and leaves the iron, titanium and
most silicon minerals as a solid residue (red mud). The residue is settled out and washed. The clear
liquor is cooled and seeded with fine aluminium hydroxide crystals, so the dissolved alumina
precipitates back out as gibbsite. The spent liquor, now low in alumina, is concentrated by
evaporation and returned to dissolve more bauxite. The hydrate is washed and calcined at about
1,000 degC into anhydrous alumina. The caustic **circulates in a closed loop**; only losses are made up.

## 2. Chemistry
| Step | Reaction | Notes |
|---|---|---|
| Gibbsite digestion (low temperature) | Al(OH)3 + NaOH -> NaAl(OH)4 | 140-150 degC [L]; Utkal publishes "low temperature" digestion [P] |
| Boehmite (if present) | AlOOH + NaOH + H2O -> NaAl(OH)4 | Needs above about 200 degC [L]; at low temperature boehmite stays in the mud as an alumina loss |
| Kaolinite (reactive silica) dissolution | Al2Si2O5(OH)4 + 6 NaOH -> 2 NaAl(OH)4 + 2 Na2SiO3 + H2O | Happens in pre-desilication and digestion [L] |
| Desilication product (DSP, sodalite) | 6 Na2SiO3 + 6 NaAl(OH)4 + Na2X -> Na6[Al6Si6O24]·Na2X + 12 NaOH + 6 H2O | Removes silica from liquor but **locks up soda and alumina** in the mud: the main caustic loss [L] |
| Precipitation | NaAl(OH)4 -> Al(OH)3 + NaOH | The reverse of digestion; driven by cooling and seed surface [L] |
| Causticisation | Na2CO3 + Ca(OH)2 -> 2 NaOH + CaCO3 | Recovers carbonate (from organics and CO2) back to caustic [L] |
| Calcination | 2 Al(OH)3 -> Al2O3 + 3 H2O | Endothermic, about +185 kJ/mol Al2O3, so 1.82 GJ/t [L08] |

### Liquor nomenclature (used in the app)
- **A** = dissolved alumina, g/L as Al2O3.
- **C** = caustic soda (NaOH + NaAl(OH)4 soda), g/L expressed as Na2CO3 equivalent.
- **S** = total soda (C + carbonate), g/L as Na2CO3. **C/S** shows how much carbonate has built up.
- **A/C ratio** = the key driver. High in pregnant liquor (illustratively 0.68-0.72), low in spent
  liquor (0.34-0.38) [L/A]. Yield per m3 = C x (A/C pregnant - A/C spent).

Worked check [A]: C = 230 g/L, A/C 0.70 -> 0.36 gives a yield of 230 x 0.34 = **78 kg Al2O3 per m3**,
so 240 t/h needs about **3,080 m3/h** of liquor through precipitation.

## 3. Block flow diagram
```mermaid
flowchart LR
  subgraph MINE["Baphlimali mine (outside model fence)"]
    M1["Mine and primary crusher"]
  end
  subgraph RED["RED SIDE: solids and residue"]
    A1["100 Bauxite handling: LDC conveyor, stockpile, stacker/reclaimer"]
    A2["200 Grinding and pre-desilication"]
    A3["300 Digestion, flash cooling, blow-off"]
    A4["400 Clarification: decanters and washer train"]
    A5["450 Residue filtration and dry stacking"]
  end
  subgraph WHITE["WHITE SIDE: liquor and product"]
    B1["420 Security filtration"]
    B2["500 Liquor cooling and precipitation"]
    B3["550 Classification and seed filtration"]
    B4["600 Evaporation"]
    B5["700 Hydrate washing and calcination"]
    B6["750 Alumina storage and dispatch"]
  end
  subgraph UTIL["UTILITIES"]
    U1["810 Cogeneration: boilers and turbines"]
    U2["850 Lime slaking and causticisation"]
    U3["860 Caustic unloading and storage"]
    U4["820 Cooling towers"]
    U5["830 Water treatment and process water"]
    U6["880 Condensate recovery"]
  end
  M1 -- "crushed bauxite" --> A1 --> A2
  A2 -- "pre-desilicated slurry" --> A3
  A3 -- "digested slurry" --> A4
  A4 -- "mud underflow" --> A5
  A5 -- "filtrate (weak liquor)" --> A4
  A4 -- "green (pregnant) liquor" --> B1 --> B2
  B2 -- "product slurry" --> B3
  B3 -- "seed hydrate" --> B2
  B3 -- "product hydrate" --> B5 --> B6
  B2 -- "spent liquor" --> B4
  B4 -- "strong spent liquor" --> A2
  B4 -- "strong spent liquor" --> A3
  U1 -- "live steam" --> A3
  U1 -- "live steam" --> B4
  U1 -- "power" --> A2
  B4 -- "condensate" --> U6 --> U1
  U6 -- "hot water" --> A4
  U6 -- "hot water" --> B5
  U2 -- "lime milk" --> A4
  U3 -- "caustic make-up" --> B4
  U4 -- "cooling water" --> B2
  U5 -- "process water" --> A4
```

## 4. Area-by-area process description
Each area lists the purpose, main streams and the illustrative conditions used by the simulator.

### 100 Bauxite handling [mostly P]
Crushed bauxite arrives on the 18 km overland conveyor (two flights, 14.5 km + 3.6 km [P]) at a
transfer tower, then goes by yard conveyor to a **stacker** that builds blended piles. A
**bridge or bucket-wheel reclaimer** [A] takes material across the pile face (chevron stacking
averages out grade variation). The reclaim conveyor feeds a secondary crusher [A] and mill feed bins.
Why: grade blending makes digestion chemistry steady, and the stockpile buffers conveyor outages.

### 200 Grinding and pre-desilication [P scope, A details]
Ball or rod mills [A] grind bauxite wet with a portion of spent liquor to about 90% below 300 um [L].
Slurry goes to **pre-desilication (PDS) tanks**: agitated, 95-100 degC, 6-10 h residence [L]. Kaolinite
dissolves and reprecipitates as DSP **before** digestion, so silica does not scale the digestion
heaters. Mill discharge pumps and slurry pumps move about 1,100 m3/h of slurry [A].

### 300 Digestion [P: 3 circuits, 4 digesters, flash vessels, 75 t/h steam]
Main spent liquor is heated in **shell-and-tube heaters** with flash vapour, then mixed with PDS
slurry. **Live steam** (direct injection or final heater) raises it to **145 degC [L/A]**.
**Digester vessels** in series give 30-60 min residence [L]. The digested slurry then
passes through a **flash train** (4 vessels [P]): each step drops the pressure, the slurry boils and
cools, and the flash vapour goes back to the heaters. That **regenerative heat recovery** is why the
flash tanks and heaters are paired. The last flash vessel discharges to the **blow-off tank** at about
105 degC. Vapour that cannot be used vents through relief tanks [P].
Digester pressure is set by temperature: saturated water at 145 degC is 4.1 bar(a); liquor boiling-point
elevation lowers it; steam injection and non-condensable gas push it up. The simulator (doc 08) computes digestion
temperature from pressure as T = Tsat(P + 1.013) + BPE with BPE = 0.03 x caustic (g/L), so its
illustrative default of **2.4 bar(g)** gives about 145 degC. A real plant band of roughly 2-5 bar(g)
is plausible [A]; this is not a Utkal setpoint.

### 400 Clarification and washing [scope P; details A]
Blow-off slurry is diluted with **washer overflow** (dilution tank) to cut viscosity and lift the A/C
stability margin. **High-rate decanters** (thickeners with flocculant) split it into an **overflow of
green liquor** (pregnant liquor) and an **underflow of mud** at about 25-35 wt% solids [L]. The mud
goes through a **counter-current washer train** (5-7 stages [A]; deep-cone washers in modern plants):
hot water enters the last washer, the mud enters the first, so soda is washed back up the train.
**Flocculant** (synthetic polyacrylate/hydroxamate [L]) is made up in a dedicated plant.

### 420 Security filtration [L]
Green liquor still carries 10-50 mg/L fine mud. **Pressure filters** (Kelly-type or candle) with a
filter-aid such as tricalcium aluminate take it below about 10 mg/L. Without them the iron ends up in
the product alumina.

### 450 Residue filtration and dry stacking [P]
Washed mud goes to **high-pressure filter presses**. The cake (about 78-79% solids [P]) is conveyed or
trucked to lined **dry stacking** cells (clay + 1.5 mm HDPE, underdrains [P]). The filtrate (weak
liquor) returns to the washer train, recovering soda and water.

### 500 Precipitation [P: 10 tanks in expansion unit; details A]
Green liquor is cooled in **plate heat exchangers** (heat exchanged with cold spent liquor) and
**interstage coolers** to a fill temperature of 65-75 degC [L]. **Seed hydrate** is added
(seed charge 200-500 g/L solids [L]). The slurry flows through a train of large agitated
**precipitators** (often 10-15 tanks, 30-50 h total residence [L]). Crystals grow and agglomerate,
and the A/C ratio falls from about 0.70 to about 0.36.

### 550 Classification and seed filtration [L]
**Hydrocyclones** or gravity classifiers split the slurry: the **coarse fraction is product**, and the
**fines and intermediates are recycled as seed** (seed filters dewater it). Spent liquor overflows to
evaporation and back to digestion.

### 600 Evaporation [P: GEA falling-film, 3 lines]
Water enters the circuit with mud washing and hydrate washing, so it must leave again. **Multi-effect
falling-film evaporators** remove it: live steam enters effect 1, its vapour heats effect 2, and so on;
the final vapour goes to a condenser. Each effect has a **calandria** (tube bundle), a **vapour
separator**, and **flash tanks** for liquor and condensate. Condensate is graded (clean, from steam,
goes back to the boilers; process condensate goes to washing). Steam economy is about 0.85 x
number of effects [L]. Oxalate and scale control limit the final concentration.

### 700 Hydrate washing and calcination [P: GSC lines]
Product hydrate is washed on **pan or belt filters** to remove soda (product soda specification),
to about 6-8% free moisture [L]. A **screw/rotary feeder** sends it to the **gas suspension calciner**:
1. **Venturi flash dryer** with the first cyclone removes free moisture using exhaust gas.
2. **Preheater cyclones** heat the solids with hot gas from the furnace.
3. **Calcining furnace** (about 1,000-1,100 degC [L]) where 2 Al(OH)3 -> Al2O3 + 3 H2O completes in seconds.
4. **Holding vessel** finishes the conversion and controls the specific surface area.
5. **Cyclone coolers** preheat the combustion air with the hot alumina, and a **fluid-bed cooler**
   (cooling water) brings it below about 80 degC.
6. **Electrostatic precipitator** cleans the flue gas; the fan holds the system **below atmospheric
   pressure** [P].
Hydrate is white and damp, with about 34.6% bound water; calcined alumina is a fine, free-flowing white
powder, so in the 3D view hydrate is rendered as pale cream and alumina as bright white.

### 750 Alumina storage and dispatch [A]
Dense-phase pneumatic conveying to large concrete **storage silos**, then rail or road loading.

### 800 Utilities
- **810 Cogeneration**: coal-fired boilers and back-pressure/extraction turbines, **90 MW** [P].
  Steam to digestion and evaporation; power to the plant.
- **820 Cooling towers**: induced-draft towers for precipitation interstage cooling, condensers and
  the calciner fluid-bed cooler [A].
- **830 Water treatment**: raw water clarification, filtration, DM plant for boiler feed [A].
- **840 Compressed air**: instrument and plant air compressors, dryers, receivers [A].
- **850 Lime**: quicklime unloading, slaking to lime milk, used in causticisation and as filter aid [L].
- **860 Caustic**: 48-50% NaOH unloading and storage tank farm with bunds [L].
- **870 Fuel**: coal yard for the boilers; calciner fuel storage [O: actual fuel not found].
- **880 Condensate recovery**: graded condensate tanks, conductivity-based diversion [L].
- **890 Process water network** and storm water / rain collection from residue area [P].

## 5. Illustrative stream list (model defaults, for review)
| Id | Stream | From -> To | Flow | T (degC) | Key property | Tag |
|---|---|---|---|---|---|---|
| ST01 | Crushed bauxite | LDC -> stockyard | 700 t/h dry average; 1,500 t/h conveyor rate | amb | 2.9 t/t alumina | [A], conveyor [P] |
| ST02 | Mill feed bauxite | reclaimer -> mills | 700 t/h | amb | < 25 mm | [A] |
| ST03 | Mill slurry | mills -> PDS | 1,100 m3/h | 70-80 | 45-50 wt% solids | [A] |
| ST04 | PDS slurry | PDS -> digestion | 1,100 m3/h | 100 | silica as DSP | [L/A] |
| ST05 | Heated spent liquor | heaters -> digesters | 2,300 m3/h | 135 | A/C 0.36 | [A] |
| ST06 | Live steam | CPP -> digestion | 225 t/h (3 x 75) | sat. at ~10 bar(g) | condensate dilutes liquor | [P] flow, [A] pressure |
| ST07 | Digested slurry | digesters -> flash train | 3,400 m3/h | 145 | A/C 0.70 | [A] |
| ST08 | Flash vapour | flash tanks -> heaters | 5-8% of slurry mass | 145 -> 105 | | [L] |
| ST09 | Blow-off slurry | blow-off -> dilution -> decanters | 3,500 m3/h | 105 | | [A] |
| ST10 | Green liquor | decanters -> security filters | 3,080 m3/h | 100 | < 50 mg/L solids | [A] |
| ST11 | Decanter underflow | decanters -> washers | 330 t/h dry mud | 100 | 30 wt% solids | [A] |
| ST12 | Wash water | condensate -> last washer | 700 m3/h | 90 | | [A] |
| ST13 | Washed mud | last washer -> filter press | 330 t/h dry | 70 | 45 wt% solids | [A] |
| ST14 | Filter cake | filter press -> dry stack | 420 t/h wet | 50 | 78-79% solids | [P] solids |
| ST15 | Polished liquor | security filters -> PHE | 3,080 m3/h | 100 | < 10 mg/L | [L] |
| ST16 | Precipitator feed | coolers -> precipitators | 3,080 m3/h | 70 | supersaturated | [L/A] |
| ST17 | Seed hydrate | seed filters -> precipitator 1 | 1,000 t/h | 60 | 200-500 g/L | [L/A] |
| ST18 | Product hydrate | classifiers -> hydrate filters | 370 t/h | 60 | 1.53 t/t alumina | stoichiometry |
| ST19 | Spent liquor | precipitation -> evaporation and digestion | 3,050 m3/h | 55 | A/C 0.36 | [A] |
| ST20 | Evaporated water | evaporators -> condensate | 600 t/h | 60-140 | 2.5 t/t alumina | [A] |
| ST21 | Evaporator live steam | CPP -> effect 1 | 120 t/h | ~4 bar(g) | economy 5 | [A] |
| ST22 | Washed hydrate | hydrate filter -> GSC | 395 t/h | 50 | 7% free water | [L/A] |
| ST23 | Calcined alumina | GSC -> silos | 240 t/h | < 80 | LOI < 1% | [L/A] |
| ST24 | Lime milk | slaker -> causticiser | 6 t/h CaO | 80 | | [A] |
| ST25 | Caustic make-up | tank farm -> liquor | 16 t/h NaOH (100%) | amb | 50-80 kg/t alumina | [L/A] |
| ST26 | Cooling water | towers -> coolers | 12,000 m3/h | 32 -> 40 | | [A] |

Consistency checks (done in Phase 1, to be coded as tests in Phase 7):
1. Hydrate per tonne alumina = 2 x 78.00 / 101.96 = 1.530 t/t. At 240 t/h: 367 t/h dry hydrate.
2. Alumina in = 700 x 0.45 = 315 t/h total Al2O3 if bauxite were 45% Al2O3 [A], so recovery = 76%.
   The gap (boehmite, Al in goethite, DSP, losses) is a learning question in `07-learning-phase1.md`.
3. Digestion steam: heating 3,000 m3/h of liquor (1.3 t/m3, 3.2 kJ/kg K) by 40 K is about 139 MW,
   which is about 238 t/h of steam if all of it were live steam. The public 3 x 75 t/h = 225 t/h is
   the same order of magnitude. **This cross-check is only a plausibility test; Utkal's flash-heat
   recovery split is not public.**
4. Residue: about 1.3-1.4 t dry mud per t alumina for a high-iron East Coast bauxite [A].

## 6. Liquor loop (why everything is connected)
The same caustic passes through digestion, clarification, precipitation and evaporation about once
every 6-10 h [L]. A disturbance anywhere travels around the loop:
- Low digestion temperature -> lower pregnant A/C -> lower yield -> less product, unchanged liquor flow.
- Poor mud settling -> solids in green liquor -> security filter overload -> iron in product.
- Low evaporation -> liquor gets diluted -> C falls -> digestion extraction falls -> yield falls.
- High precipitation temperature -> less supersaturation -> lower yield, but coarser product.
The simulator in Phase 7 represents this as a **recycle loop with a tear stream on spent liquor**.
