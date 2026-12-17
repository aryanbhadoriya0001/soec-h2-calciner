# 04 - Zoning and 3D plant layout

**This layout is illustrative.** Utkal's plot plan is not public. The layout follows common
refinery layout logic so that the process can be read from the ground. Nothing here describes where
Utkal's equipment actually stands.

## 1. Red side, white side, utilities
Refinery engineers split a Bayer plant by what the streams carry:

| Zone | Areas | Character | Why it is grouped |
|---|---|---|---|
| **RED SIDE** | 100 bauxite handling, 200 grinding and PDS, 300 digestion, 400 clarification and washing, 450 residue filtration and stacking | Solids-laden, abrasive, hot slurry; red/brown iron oxide stains | Slurry wear, scaling, high temperature and pressure; mud handling |
| **WHITE SIDE** | 420 security filtration, 500 precipitation, 550 classification, 600 evaporation, 700 hydrate filtration and calcination, 750 alumina storage | Clean liquor and white product | Product purity: no red mud must reach it, so the security filters form the boundary |
| **UTILITIES** | 810 cogeneration, 820 cooling towers, 830 water treatment, 840 compressed air, 850 lime, 860 caustic, 870 fuel, 880 condensate, 890 process water | Services to both sides | Shared and often placed central or near largest consumers |

Evaporation is a white-side unit by liquor quality but it is built near digestion in many plants
because strong liquor returns to digestion and both are the largest steam users. The model does the same.

## 2. Layout rules used [A]/[L]
1. **Process flows one way along a central pipe-rack spine** (west to east here), so a visitor can
   follow bauxite to alumina in a straight line.
2. **Big steam users (digestion, evaporation) sit next to the cogeneration plant** to keep steam
   lines short and pressure losses low.
3. **Decanters and washers need large flat ground** and gravity overflow; they go on the north side.
   Residue stacking is outside the main fence, further north (downslope in the model).
4. **Precipitation and cooling towers are adjacent** (interstage cooling water).
5. **Calcination and silos sit at the east end next to the rail siding** for dispatch.
6. **Control room** is central, set back from pressure vessels and upwind of the stacks.
7. **Wind (model assumption):** prevailing wind from the south-west. Stacks (boilers, calciners) are
   placed so that plumes pass away from the control room and gate. Check the real wind rose in the
   public EIA [O].
8. **Roads**: 10 m main roads in a grid, so every area has two access routes (fire fighting), and
   pipe-rack road crossings have at least 7 m clearance [L].
9. **Tank farms** (caustic, fuel) are bunded, at grade, near the road gate for tanker unloading.

## 3. Plot plan (model coordinates)
Origin at the centre of the site; x = east, z = south (Three.js uses y up); units metres.
Overall fenced site about 1,600 m x 1,000 m [A].

```
        z=-900  ..... RESIDUE DRY STACKING (outside fence, Pond-A / Pond-B) ...........
        z=-500  ------------------------------- north fence -----------------------------
   ^ N          [100 STOCKYARD   ]                 [400 DECANTERS  WASHER TRAIN ] [450 FP]
   |            [ stacker  pile  ]   [200 MILLS]   (O)  (O)   o  o  o  o  o       [cake ]
   |  LDC ===>  [ reclaimer      ]   [  PDS    ]   [300 DIGESTION x3]  [420 SEC.FILT]
        z=   0  ===========================  MAIN PIPE RACK (3-tier)  ================>
                [810 CPP  boilers ][600 EVAPORATION x3][500 PRECIPITATION 12 tanks][550][700 GSC x3][750 SILOS]
                [ coal yard  ash  ][  falling film    ][ PHE  interstage coolers  ][CY ][hydrate ][  dispatch]
                [830 WTP ][840 AIR]       [860 CAUSTIC][850 LIME]   [820 COOLING TOWERS]   ==== rail siding ====
        z= 440                      [900 CONTROL ROOM / LAB / ADMIN]   main gate
            x=-800                                   x=0                                  x=+700
```

| Area | x range (m) | z range (m) | Notes |
|---|---|---|---|
| 100 Stockyard + LDC terminal | -800 .. -460 | -420 .. -80 | LDC enters from the north-west; only the last ~600 m of 18 km is drawn |
| 200 Grinding + PDS | -440 .. -320 | -160 .. -40 | Mills in a building, PDS tanks outdoors |
| 300 Digestion (3 circuits) | -300 .. -130 | -170 .. -30 | Circuit A detailed, B and C instanced |
| 400 Decanters + washers | -110 .. 160 | -400 .. -60 | 2 decanters 40 m dia, 5 washers 20 m dia |
| 420 Security filtration | 170 .. 240 | -60 .. -15 | White-side boundary building |
| 450 Residue filter presses | 180 .. 280 | -400 .. -260 | Cake conveyor to stacking area |
| 600 Evaporation (3 lines) | -310 .. -140 | 40 .. 190 | Next to digestion and CPP |
| 500 Precipitation | -110 .. 250 | 40 .. 230 | 12 tanks in 2 rows of 6 |
| 550 Classification + seed | 260 .. 330 | 40 .. 170 | Cyclone structure |
| 700 Hydrate filters + GSC (3 lines) | 350 .. 510 | 30 .. 230 | GSC towers ~80 m tall [A] |
| 750 Silos + dispatch | 520 .. 680 | 40 .. 280 | Rail siding along z = 300 |
| 810 Cogeneration + coal yard | -790 .. -420 | 40 .. 380 | Boiler stack ~100 m [A] |
| 820 Cooling towers | 120 .. 300 | 260 .. 340 | 2 banks of 6 cells |
| 830 Water treatment / 840 air | -400 .. -200 | 240 .. 380 | |
| 850 Lime / 860 caustic | -100 .. 100 | 260 .. 380 | Bunded tank farm, tanker bay |
| 900 Control room, lab, admin | -60 .. 60 | 400 .. 470 | Elevated view position for the start camera |

## 4. Illustrative equipment dimensions [A]
Chosen for realistic proportions at a 2 Mtpa scale; none are Utkal dimensions.

| Equipment | Size (m) | Reason |
|---|---|---|
| Stockpile | 300 long x 50 wide x 18 high | Triangular section: 0.5 x 50 x 18 x 300 = 135,000 m3 x 1.4 t/m3 = 189,000 t, about 11 days at 700 t/h |
| Ball mill | 5 dia x 8 long | Typical for ~350 t/h wet grinding |
| PDS tank | 14 dia x 16 high | 4 x 2,460 m3 gives ~9 h at 1,100 m3/h |
| Digester | 4 dia x 25 high | 4 x 314 m3 gives ~65 min at ~1,130 m3/h per circuit |
| Flash tank | 5 dia x 12 high | Vapour disengagement area |
| High-rate decanter | 40 dia x 8 wall, conical floor | Settling flux ~1 t/m2/d of mud [L] |
| Deep-cone washer | 20 dia x 20 high | Steep cone gives high underflow density |
| Filter press | 25 x 6 x 6 building module | Large plate packs |
| Precipitator | 14 dia x 35 high | 12 x 5,390 m3 gives ~21 h at 3,080 m3/h; real plants often use more tanks |
| Evaporator effect | 3 dia calandria, 18 high + 5 dia separator | Falling-film tubes ~12 m long |
| GSC structure | 30 x 30 footprint, 80 high | Cyclones stacked vertically |
| Alumina silo | 25 dia x 40 high | ~25,000 t each |
| Cooling tower cell | 15 x 15 x 14 | |
| Boiler house | 40 x 35 x 50 | |
| Stacks | 100-120 high | CPCB stack-height rule H = 14 Q^0.3 (Q = SO2 in kg/h), minimum 30 m [L, verify] |

## 5. Pipe racks
- **Main spine** along z = 0, x = -450 to +650, 3 tiers at 6, 9 and 12 m, 8 m wide, bents every 6 m.
- Bottom tier: process liquor lines (spent, green, strong liquor); middle: steam and condensate;
  top: utilities (water, air) and cable trays.
- Branch racks run north to the red-side areas and south to the white-side areas.
- Steam lines show expansion loops every ~80-100 m [L]; insulated lines use aluminium jacketing.

## 6. Colour coding (two layers)
**Layer 1: as-painted pipelines**, after the Indian standard IS 2379 (verify shade names) [L]:
water = sea green, steam = aluminium/silver grey, compressed air = sky blue, acids and alkalis
(caustic) = dark violet, gases = canary yellow, oils = light brown, fire water = fire red.
Equipment safety colours: moving-machinery guards yellow, fire equipment red.

**Layer 2: process stream colours** for animated flow particles (switched on in process-flow mode):
| Stream | Colour | Particle style |
|---|---|---|
| Bauxite (dry) | ochre `#B5651D` | chunky particles on belts |
| Bauxite slurry | brick red `#8B3A1A` | dense, slow |
| Caustic / spent liquor | violet `#7E57C2` | smooth flow |
| Pregnant (green) liquor | amber-green `#9CCC65` | smooth flow |
| Red mud | dark red `#6D1B1B` | thick, slow |
| Hydrate | cream `#F3E5AB` | granular |
| Steam | silver-white `#E0E0E0` | fast, translucent puffs |
| Condensate | light blue `#4FC3F7` | smooth flow |
| Calcined alumina | pure white `#FFFFFF` with glow | fine, fast |
| Flue gas | grey `#9E9E9E` | translucent |
| Cooling water | teal `#26A69A` | smooth flow |

## 7. Camera stations
| Station | Position | Use |
|---|---|---|
| Overview (start) | isometric, 600 m up, 45 degrees, looking at (0, 0, 0) | Whole plant |
| Top-down | 1,500 m up, orthographic | Plot plan |
| Area views (10) | per area bounding box, 1.5x diagonal distance | Section navigation |
| Equipment focus | computed from equipment bounding sphere | Inspection |
| First-person | 1.7 m eye height, walk on roads and platforms | Plant walk |
