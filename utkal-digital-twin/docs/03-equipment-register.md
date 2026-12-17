# 03 - Equipment register (model tags)

## Tagging convention [A]
`AAA-TT-NN[x]` where `AAA` = area number, `TT` = equipment type, `NN` = sequence, `x` = train letter.
Instruments follow ISA-5.1 letters: `FIC-301` = flow indicating controller in area 300.
**These tags are invented for the model and are not Utkal's tags.**

| Code | Type | Code | Type | Code | Type |
|---|---|---|---|---|---|
| CV | Belt conveyor | TT | Transfer tower | SR | Stacker / reclaimer |
| CR | Crusher | ML | Mill | BN | Bin / hopper |
| TK | Tank | AG | Agitator | P | Pump |
| HX | Shell-and-tube heater | PH | Plate heat exchanger | DG | Digester |
| FT | Flash tank | TH | Thickener / decanter | WS | Washer |
| FL | Filter | FP | Filter press | PR | Precipitator |
| CY | Hydrocyclone / cyclone | EV | Evaporator effect | CD | Condenser |
| CL | Calciner furnace | HV | Holding vessel | CO | Cooler |
| EP | Electrostatic precipitator | FN | Fan | SI | Silo |
| BL | Boiler | TG | Turbine-generator | CT | Cooling tower |
| CP | Compressor | SL | Lime slaker | ST | Stack |

## Modelling rule: representative trains [A]
Utkal runs parallel lines (3 digestion circuits [P], 3 evaporator lines [P], 3 calciner lines [P/S]).
The twin **models one train in full detail** (cutaways, instruments, clickable sub-parts) and renders
the other trains as lower-detail **instanced copies** sharing the same simulation equations scaled by
their status (running or stopped). This keeps the frame rate high and is how real operator
graphics treat identical trains.

## Register
Qty P = publicly stated number; Qty M = number modelled in 3D.

### Area 100 - Bauxite handling
| Tag | Equipment | Qty P | Qty M | Inlet -> Outlet | Key instruments | Basis |
|---|---|---|---|---|---|---|
| 100-CV-01/02 | Overland conveyor flights (14.5 km, 3.6 km) | 2 | 2 (last ~600 m drawn, rest shown on mini-map) | mine -> TT-01 | belt scale WIT-101, speed SIT-101, pull-cord, belt-sway switches | [P] |
| 100-TT-01 | Terminal transfer tower | - | 1 | CV-02 -> CV-03 | chute blockage LSH-102 | [A] |
| 100-CV-03 | Yard feed conveyor | - | 1 | TT-01 -> SR-01 | WIT-103 | [A] |
| 100-SR-01 | Stacker | - | 1 | CV-03 -> pile | slew/luff position | [A] |
| 100-SR-02 | Bridge reclaimer | - | 1 | pile -> CV-04 | WIC-104 (reclaim rate control) | [A] |
| 100-CR-01 | Secondary crusher (double-roll) | - | 1 | CV-04 -> BN-01 | motor current, vibration | [A] |
| 100-BN-01 | Mill feed bins | - | 2 | CR-01 -> 200-ML | LI-105 (radar) | [A] |

### Area 200 - Grinding and pre-desilication
| Tag | Equipment | Qty P | Qty M | Inlet -> Outlet | Key instruments | Basis |
|---|---|---|---|---|---|---|
| 200-ML-01a/b | Ball mills (wet) | O | 2 | bauxite + spent liquor -> slurry | mill power JI-201, DI-201 density, FIC-201 liquor | [S] grinding by FLSmidth; type [A] |
| 200-TK-01 | Mill discharge tank + 200-P-01 | - | 1 | mills -> PDS | LIC-202 | [A] |
| 200-TK-02..05 | Pre-desilication tanks (agitated, insulated) | O | 4 | slurry -> slurry | TI-203, LI-203, AG running status | [L] |
| 200-HX-01 | PDS slurry heater (steam) | - | 1 | slurry -> slurry | TIC-204 | [A] |
| 200-P-02a/b | PDS slurry transfer pumps | - | 2 (duty/standby) | PDS -> digestion | FI-205, PI-205 | [A] |

### Area 300 - Digestion (one circuit detailed, two instanced)
| Tag | Equipment | Qty P | Qty M | Inlet -> Outlet | Key instruments | Basis |
|---|---|---|---|---|---|---|
| 300-P-01a/b | High-pressure liquor feed pumps | - | 2 | spent liquor -> heaters | FIC-301, PI-301 | [A] |
| 300-HX-01..04 | Shell-and-tube heaters (flash vapour) | "2 sets of heaters" | 4 | liquor -> hot liquor | TI in/out, dP (fouling) | [P] count per expansion unit |
| 300-HX-05 | Live-steam final heater / injector | - | 1 | liquor + steam -> 145 degC | TIC-305 (cascade to steam FIC-305) | [A] |
| 300-DG-01..04 | Digester vessels in series | 4 per unit | 4 | slurry -> digested slurry | TI-306, PIC-306, LI-306 | [P] |
| 300-FT-01..04 | Flash tanks | 4 per unit | 4 | slurry -> slurry + vapour | PI, LIC each; vapour to HX-01..04 | [P] |
| 300-TK-01 | Blow-off tank | - | 1 | last flash -> dilution | LIC-310, TI-310; vent to relief | [L]; relief venting [P] |
| 300-TK-02 | Relief / vent condenser tank | - | 1 | uncondensed vapour | TI-311 | [P] existence implied |
| 300-PSV-xx | Pressure safety valves on digesters, flash tanks | - | per vessel | - | PSV set > MAWP margin | [L] |

### Area 400 - Clarification, washing, security filtration
| Tag | Equipment | Qty P | Qty M | Inlet -> Outlet | Key instruments | Basis |
|---|---|---|---|---|---|---|
| 400-TK-01 | Dilution tank | - | 1 | blow-off + washer overflow -> decanter feed | DI-401, FI-401 | [L] |
| 400-TH-01a/b | High-rate decanters (~40 m dia [A]) | O | 2 | slurry -> green liquor overflow + mud underflow | mud bed level LI-402, rake torque JI-402, overflow turbidity AI-402, flocculant FIC-402 | [L] |
| 400-WS-01..05 | Washer train, deep-cone washers | O | 5 | counter-current | underflow density DI, rake torque, overflow clarity | [L/A] |
| 400-TK-05 | Flocculant make-up and storage | - | 1 | powder + water -> 0.1-0.5% solution | LI, FI | [L] |
| 400-P-10.. | Underflow (mud) pumps, centrifugal slurry, duty/standby | - | 2 per stage | | FI, DI | [A] |
| 420-FL-01..06 | Security (polishing) filters | O | 6 | green liquor -> polished liquor | dP PDI-421, AI-421 solids | [L] |
| 420-TK-01 | Filter-aid (TCA) preparation tank | - | 1 | lime + liquor -> TCA | | [L] |

### Area 450 - Residue filtration and disposal
| Tag | Equipment | Qty P | Qty M | Inlet -> Outlet | Key instruments | Basis |
|---|---|---|---|---|---|---|
| 450-FP-01..04 | High-pressure filter presses (Red Mud Filtration Unit) | O ("RMFU") | 4 | washed mud -> cake + filtrate | cycle state, FI feed, filtrate conductivity | [P] |
| 450-CV-01 | Cake conveyor to stacking area | - | 1 | FP -> dry stack | WIT-451 | [A] |
| 450-AR-01 | Dry stacking cells (lined, Pond-A/B) | 2+ | 2 | cake | piezometers, leachate LI-452 | [P] |
| 450-TK-01 | Leachate / rain collection sump and return pumps | - | 1 | underdrain -> process water | LI-453 | [P] |

### Area 500/550 - Precipitation and classification
| Tag | Equipment | Qty P | Qty M | Inlet -> Outlet | Key instruments | Basis |
|---|---|---|---|---|---|---|
| 500-PH-01..04 | Plate heat exchangers (green vs spent liquor) | O | 4 | 100 -> 75 degC | TI in/out both sides | [L] |
| 500-HX-05 | Final cooler (cooling water) | - | 1 | 75 -> 70 degC | TIC-505 | [A] |
| 500-PR-01..12 | Precipitators with draft-tube agitators (~14 m dia x 35 m [A]) | 10 in expansion unit | 12 | slurry cascade | TI, LI each; agitator current; interstage coolers on 4/8 | [P] partial |
| 500-HX-06/07 | Interstage coolers | - | 2 | slurry -> slurry | TIC | [L] |
| 500-AG-xx | Agitators (one per precipitator) | - | 12 | | JI motor current, speed | [L] |
| 550-CY-01..03 | Hydrocyclone clusters (primary, secondary, tertiary classification) | O | 3 | slurry -> product / seed | feed pressure PI, underflow density | [L] |
| 550-FL-01..02 | Seed filters (vacuum drum/disc) | O | 2 | fine seed -> seed cake | vacuum PI | [L] |
| 550-TK-01 | Seed tank | - | 1 | seed -> precipitator 1 | LI, DI | [L] |
| 550-TK-02 | Spent liquor tank | - | 1 | overflow -> evap / digestion | LI, AI (A/C analyser or lab) | [L] |

### Area 600 - Evaporation (one line detailed, two instanced)
| Tag | Equipment | Qty P | Qty M | Inlet -> Outlet | Key instruments | Basis |
|---|---|---|---|---|---|---|
| 600-EV-01..05 | Falling-film evaporator effects (calandria + separator) | O effects; 3 lines [P] | 5 | liquor and vapour cascade | PI, TI, LI per effect; DI outlet | [P] type; effects [A] |
| 600-FT-01..03 | Liquor flash tanks | - | 3 | | LIC | [L] |
| 600-FT-04..06 | Condensate flash tanks | - | 3 | | LIC | [L] |
| 600-CD-01 | Surface condenser + vacuum system | - | 1 | last vapour -> condensate | PIC-610 (vacuum), TI cooling water | [L] |
| 600-TK-01/02 | Clean and process condensate tanks | - | 2 | | conductivity AI-611 (divert valve) | [L] |
| 600-P-xx | Recirculation and transfer pumps | - | 10 | | FI, motor current | [A] |

### Area 700/750 - Hydrate filtration, calcination, alumina handling (Line 1 detailed)
| Tag | Equipment | Qty P | Qty M | Inlet -> Outlet | Key instruments | Basis |
|---|---|---|---|---|---|---|
| 700-FL-01..03 | Hydrate (pan) filters with wash zones | O | 3 | product hydrate -> washed cake | vacuum, wash water FI, cake moisture | [L] |
| 700-BN-01 | Wet hydrate storage / feed bin | - | 1 | cake -> feeder | LI, weigh feeder WIC-701 | [L] |
| 700-CY-01 | Venturi dryer + cyclone stage 1 (P01) | - | 1 | wet hydrate -> dry hydrate | TI (~150 degC exhaust), PI | [L05] |
| 700-CY-02 | Preheater cyclone (P02) | - | 1 | | TI | [L05] |
| 700-CL-01 | GSC calcining furnace (P04) with burners | 2 x 2,500 t/d + Line-3 | 1 detailed + 2 instanced | | TIC-704 (~1,000-1,100 degC), O2 AI-704, fuel FIC-704 | [P]/[S] |
| 700-HV-01 | Holding vessel | - | 1 | | TI, residence | [L05] |
| 700-CY-05..08 | Cyclone coolers (C01-C04) | - | 4 | hot alumina / combustion air | TI | [L05] |
| 700-CO-01 | Fluid-bed cooler (water) | - | 1 | ~250 -> < 80 degC | TI, cooling water FI | [L05] |
| 700-EP-01 | Electrostatic precipitator | - | 1 | flue gas -> stack | opacity AI, field kV/mA | [L] |
| 700-FN-01 | ID fan (holds suction) | - | 1 | | PIC-706 (draft) | [P] below-atmosphere |
| 700-ST-01 | Calciner stack | - | 1 | | CEMS (PM, SO2, NOx) | [L] |
| 750-SI-01..03 | Alumina storage silos | O | 3 | dense-phase conveying -> silo | LI (radar), weigh | [A] |
| 750-LD-01 | Rail/truck loading station | - | 1 | | WI | [A] |

### Area 800 - Utilities
| Tag | Equipment | Qty P | Qty M | Basis |
|---|---|---|---|---|
| 810-BL-01..03 | Coal-fired boilers (type O) | O | 3 | [A] |
| 810-TG-01..02 | Turbine-generators, 90 MW total | O | 2 | [P] 90 MW |
| 810-ST-01 | Boiler stack with ESP | - | 1 | [L] |
| 810-CY-01 | Coal yard, crusher house, conveyors | - | 1 | [S] coal handling ordered 2008 |
| 810-AH-01 | Ash handling, ash silos | - | 1 | [A] |
| 820-CT-01..02 | Induced-draft cooling towers (cells) | O | 2 x 6 cells | [A] |
| 830-WT-01 | Raw water clarifier, filters, DM plant | O | 1 | [A] |
| 840-CP-01..03 | Air compressors, dryers, receivers | - | 3 | [A] |
| 850-SL-01 | Lime unloading silo + slaker + lime milk tank | - | 1 | [L] |
| 850-TK-02 | Causticiser tank | - | 1 | [L] |
| 860-TK-01..03 | Caustic soda storage tanks (bunded), unloading bay | - | 3 | [L] |
| 870-TK-01..02 | Calciner fuel storage (fuel type O) | - | 2 | [O] |
| 880-TK-01 | Condensate collection / polishing | - | 1 | [L] |
| 890-TK-01 | Process water tank and network | - | 1 | [A] |
| 900-CR-01 | Central control room building | - | 1 | [A] |

## Key interlocks (educational, simplified) [A]
These show the *idea* of a protective trip. They are not Utkal's interlock logic.
| Id | Initiator | Action | Why |
|---|---|---|---|
| IL-01 | Digester PI-306 high-high | Close live steam valve; open vent to blow-off | Overpressure protection ahead of PSV |
| IL-02 | Flash tank LI high-high | Cut digester feed | Liquid carry-over into vapour lines (water hammer) |
| IL-03 | Decanter rake torque high-high | Raise rake, increase underflow, alarm | Avoid bogged rake and gearbox damage |
| IL-04 | Precipitator agitator stop > 10 min | Alarm, stop feed to that tank | Solids settle and set; restart may be impossible |
| IL-05 | Calciner O2 low-low or flame failure | Trip fuel (burner management system) | Explosion prevention |
| IL-06 | ID fan trip | Trip fuel and hydrate feed | Loss of draft -> hot gas and dust leak |
| IL-07 | Conveyor pull-cord / belt sway | Stop conveyor and upstream feed | Personnel safety, spillage |
| IL-08 | Condensate conductivity high | Divert condensate from boiler feed to process | Caustic in boiler water damages boiler tubes |
