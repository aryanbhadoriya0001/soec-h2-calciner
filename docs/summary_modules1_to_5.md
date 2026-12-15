# Summary, Modules 1 to 5 (Rev A, drafts for review)
All numbers are conceptual. Tags: C confirmed, L literature, A assumption, O open.

**Module 1 - Basis of design.** 2 TPD net H2 (83.3 kg/h) from one SOEC module feeding a gas suspension calciner; PEM (Rio Tinto Yarwun, 2.5 MW) as
validation and pressurised alkaline as benchmark. Heat from refinery HP steam, electric boiler as comparison. Fuel ladder HFO/LSHS -> gas -> H2 blend -> H2.
Fair-comparison rule: system AC kWh/kg, LHV, at burner pressure. 6,000 full-load hours [A]. Scale-up about 44 modules at 6,000 h for 22 kt/y.

**Module 2 - Cell model.** V = E_Nernst + activation + ohmic + concentration. Reversible 1.229 V, thermoneutral 1.481 V (liquid); kWh/kg = 26.59 x V.
Faraday: I = 2F x n_H2 = 2.216 MA for 2 TPD. Calibrated (not measured): SOEC 1.30 V at 0.75 A/cm2 and 750 C; PEM 2.0 V at 2 A/cm2; alkaline 1.78 V at 0.4 A/cm2.

**Module 3 - Balances.** Per kg net H2: SOEC + HP steam 39.8 kWh_e + 7.1 kWh_th; SOEC + electric boiler 47.0; alkaline 53.1; PEM 58.3.
LHV system efficiency (electricity only): 84 % / 71 % / 63 % / 57 %. Water 12.2 kg raw per kg net (theoretical 8.9 per kg gross). Mass closes to 1e-6.
Finding: HP steam covers only the low-temperature heat (below about 150 C); the top 30 K of superheat is electric.

**Module 4 - Sizing and flowsheet.** 109 stacks, 10 hot boxes; rectifier 3.18 MW; recuperators about 600 m2 (the big hardware); 4-stage compressor 203 kW to 40 bar;
dryer after compression (140 kg sieve per bed vs 6.8 t before); storage 61 m3 at 40 bar (125 kg usable); with compression the SOEC electric lead over alkaline shrinks to about 8 % (electric-boiler case).

**Module 5 - Economics.** LCOH plant gate (INR/kg): SOEC + HP steam 705, SOEC + electric boiler 797, PEM 551, alkaline 369 (SOEC 8.3 USD/kg).
CAPEX 1,620 / 1,890 / 919 / 442 MINR. At DOE status CAPEX the SOEC loses on cost; break-even about 500 USD/kW uninstalled vs 2,500. Electricity is not the lever; CAPEX is.
