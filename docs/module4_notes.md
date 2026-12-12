# Module 4 - Process design and equipment sizing (Rev A, draft for review)
CONCEPTUAL, SCREENING-LEVEL (+-30 to 50 %). Not for procurement or construction. Almost every sizing parameter is [A]
(config/plant.yaml, section `sizing`). Code: model/sizing.py, flowsheet/build_module4.py. Run: `python flowsheet/build_module4.py`
(needs Graphviz `dot` for the PFD image). 80 tests pass.

## Basis
One 2 TPD net module, SOEC main case, HP steam 10 bar (OPEN, scenario), burner pressure 10 bar (OPEN, scenario),
H2 storage 40 bar (assumed), buffer 1.5 h = 125 kg. Duties come straight from Module 3.

## Flowsheet (outputs/module4_pfd.png, auto-laid out; formal draw.io PFD and P&ID come in Module 9)
Raw water -> RO + EDI -> demin tank -> HP-steam heater -> recuperators -> trim heater -> SOEC hot boxes (steam and recycle H2 in,
sweep air in) -> hot gases back through recuperators -> cooler/condenser -> knock-out drum -> (recycle blower to stack) ->
compressor -> dryer -> storage -> calciner burner. Rectifier feeds the stack; cooling water serves cooler and intercoolers.
Design choice: dry the H2 AFTER compression (water content falls as 1/P): 140 kg of sieve per bed at 40 bar versus about 6.8 t at 0.9 bar.

## Equipment (headline case; sizes are screening values)
| Tag | Item | Size |
|---|---|---|
| W-101 / TK-101 | RO + EDI, demin tank | 763 kg/h permeate, 38 m2 RO, 3.1 m3 tank |
| E-101 | HP steam heater/boiler | 594 kW, about 6 m2 |
| E-102 | High-temperature recuperators | 899 kW, about 600 m2 incl. 20 % margin |
| H-101 | Electric trim heater | 70 kW |
| R-101 | SOEC stacks | 109 stacks (100 cells, 300 cm2 each [A]), 10 hot boxes, 327 m2 installed, 130 V / 225 A / 29 kW per stack |
| RC-101 | Rectifier | 3.18 MW DC |
| E-103 / V-101 | Cooler, knock-out drum | 183 kW, 110 m2; D 0.30 m x H 0.9 m |
| C-101 | H2 compressor | 4 stages, PR 44 (0.9 to 40 bar), 185 kW electric (203 kW with margin) |
| D-101 | TSA dryer | 140 kg sieve per bed, 2 beds |
| TK-102 | H2 storage | 61 m3, D 3.0 m x L 8.9 m, wall 58 mm, 125 kg usable between 40 and 10 bar |
| CT-101 | Cooling water | 31 m3/h, 358 kW rejected |

## Key findings
1. **Low-grade steam service is cheap; hot gas-gas recuperation is the big hardware** (600 m2 versus 6 m2) because U is only about 40 W/m2K. It will be a cost driver in Module 5.
2. **Stack pressure matters.** At 1 bar the hot ducts are DN300 to DN350; at 10 bar the same flows fit DN100 to DN125. Compressing from 0.9 to 40 bar costs 2.2 kWh/kg. A pressurised-SOEC option should be evaluated (Module 4B); it trades stack voltage (higher O2 partial pressure) against compression energy.
3. **Compression changes the fair comparison.** SOEC delivers at 1 bar; PEM and alkaline at 30 bar. At 40 bar storage, electricity per kg:
   SOEC with HP steam 42.0 (plus 7.1 kWh/kg heat), SOEC with electric boiler 49.2, alkaline 53.3, PEM 58.4. The SOEC electric advantage over alkaline shrinks to about 8 % in the electric-boiler case; counting heat, SOEC-HP is 49.1 versus 53.3. Order unchanged, margin smaller and within assumption uncertainty.
4. **Storage is a pressure trade-off:** 125 kg needs 181 m3 at 20 bar, 61 m3 at 40 bar, 21 m3 at 100 bar (wall 105 mm; above about 100 bar ASME VIII Div. 3 and embrittlement rules apply). Compression energy rises 1.8, 2.2, 2.8 kWh/kg. Economics in Module 5 decides.
5. **Water recovery matters:** 68 kg/h of vapour leaves with the product H2 (9 % of theoretical water). It condenses in the compressor intercoolers and must return to the demin tank, or makeup water rises 9 %.
6. **Bottom-up auxiliaries are about 32 kW (0.39 kWh/kg) against the 3.2 kWh/kg assumed in Module 3.** The assumption looks conservative for the SOEC, but the list is incomplete (no trace heating, safety systems, N2/forming gas, chillers) and PEM/alkaline auxiliaries were NOT built up the same way. Using 0.39 only for the SOEC would bias the comparison. Decision D-013: keep 3.2/3.0/3.0 as assumed for all three until all are built up the same way.

## Errors found and fixed while building
- My first compressor test used the wrong unit (mol/s versus kg/h) and failed by 1000x; caught by the test, fixed.
- Module 3's first aux figure had no bottom-up check; Module 4 now provides one.

## Assumptions and limits
All sizing inputs [A] except gamma, Abel-Noble b and allowable stress [L, verify]. Recuperators sized in bulk (U x 1.5 dT_min), not
by composite-curve targeting; no pressure drops or fouling; ideal-gas compression with constant gamma; storage wall is the UG-27 formula only;
no start-up, shutdown, turndown or hot-standby sizing; no Div. 3, embrittlement or hot-section creep checks; standards and editions listed in
the equipment list must be verified in Module 7; recycle-gas vapour content (about 1 % of steam feed) ignored; HP steam need uses h_fg values
rounded from steam tables (S14).

## Verification checklist
- [x] Stream table closes: H2 and H2O balance across cooler, drum, compressor and dryer (tests)
- [x] Hand calculations: LMTD, pipe diameter, Souders-Brown, compressor stage, storage wall (tests)
- [x] Duties tie to Module 3; cooling-water flow ties to duties; condensate recovery closes
- [x] Compression 0.9 to 10 bar is 1.38 kWh/kg, between isothermal (0.9) and the single-stage adiabatic work (tests)
- [x] 5x capacity gives 5x compressor power, storage volume and stack area
- [ ] You: re-derive the 61 m3 storage volume by hand from Abel-Noble densities
- [ ] You: decide storage pressure, burner pressure and HP steam header (open items)
- [ ] You: check that the PFD matches how you would route the process
