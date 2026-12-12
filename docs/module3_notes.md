# Module 3 - Material and energy balances (Rev A, draft for review)
One 2 TPD net H2 module, steady state, full load, beginning of life. Code: model/balances.py, model/heat_integration.py,
model/gasprops.py, model/config.py. Run: `python scripts/run_module3.py`. 61 tests pass.

## Basis
Net H2 2,000 kg/d [C]. Gross H2 = net / (1 - 0.5 %) [A] = 2,010 kg/d. SOEC at 750 C, 1 bar, 0.75 A/cm2, steam utilisation 75 %,
inlet steam fraction 0.90 (H2 recycle) [A, Module 2 defaults]. Anode air sweep sized for 40 % O2 at outlet [A].

## Results, one module (per kg NET H2)
| | SOEC + HP steam | SOEC + electric boiler | Alkaline | PEM |
|---|---|---|---|---|
| Stack DC / rectifier | 35.8 | 35.8 | 50.1 | 55.2 |
| Auxiliaries [A] | 3.2 | 3.2 | 3.0 | 3.0 |
| Electric heat | 0.8 | 8.0 | - | - |
| System AC electricity | 39.8 | 47.0 | 53.1 | 58.3 |
| HP steam heat (thermal) | 7.1 | - | - | - |
| Eff. LHV, electricity only | 84 % | 71 % | 63 % | 57 % |
| Eff. LHV, electricity + heat | 71 % | 71 % | 63 % | 57 % |

SOEC water: 748 kg/h theoretical (8.94 kg/kg gross H2); 763 kg/h demin; 1,018 kg/h raw (12.2 kg per kg net H2).
SOEC streams (mol/s): steam in 15.39, H2 recycle 1.71, outlet steam 3.85, outlet H2 13.25, O2 5.77, sweep air 18.2.
HP steam need about 1.1 t/h (10-40 bar header). Low-grade heat rejected below 62 C: 183 kW.
Cooling duty: PEM 1.27 MW (stack 1.14 MW), alkaline 0.68 MW. H2 in PEM O2 stream 0.5 mol% (placeholder crossover).

## The answer to "where is the energy hiding outside the stack?"
The stack makes steam into H2 at about 35.8 kWh/kg electrical, but the plant first has to turn liquid water at 25 C into steam
at 750 C: latent heat (about 40.7 kJ/mol), low-temperature preheating and superheating. Hot gases leaving the stack return most
of the high-temperature part, but not the part near the boiling point (the cathode gas only condenses at 62 C, too cool to boil
water at 100 C). Net outside heat is about 7.1-8 kWh/kg, consistent with the literature (S10: +8). With refinery HP steam
that heat arrives as steam, not electricity; the electric boiler case moves it onto the power bill.

## Key findings
1. SOEC needs about 47 kWh/kg all-electric, 39.8 kWh/kg electricity plus 7.1 kWh/kg steam with HP steam. Total energy is the same
   either way; the difference is which carrier you pay for. SOEC stays the most efficient even when heat is counted (71 % vs 63 %, 57 %).
2. HP steam only has to cover the LOW-temperature duty (below about 150 C). Result is flat across 10, 20 and 40 bar headers, so
   a low header pressure is enough. The last 30 K of superheat to 750 C needs a high-temperature source (0.8 kWh/kg electric here).
3. Heat quality matters more than quantity: 183 kW is thrown away at 62 C. A pressurised stack raises the dew point (tested), a heat
   pump or lower-pressure loop is a design option for Module 4.
4. Min approach 30 K gives electric trim 0.8 kWh/kg (20 K: 0.6, 50 K: 1.1). All-electric 7.8-8.3.

## Errors found and fixed while building
- Heat-cascade grid cut off the top 30 K of cold-stream heating (shifted scale). Found by the energy-closure test. Electric trim
  rose from 0.3 to 0.8 kWh/kg after the fix.
- Alkaline Faradaic efficiency (Ulleberg form) is parasitic shunt current, NOT gas crossover. Treating it as crossover would show
  about 4 mol% H2 in O2 (explosive). The model does not do that. PEM crossover is a placeholder [A].
- Module-count inconsistency in README/D-001: 22 kt H2/y needs about 30 modules only if every module runs 8,760 h; at 6,000
  full-load hours it is about 44 modules (500 t/y each).

## Assumptions and limits [all A unless stated]
Min approach 30 K; hot-box loss 2 % of stack DC; blowdown 2 %; RO recovery 75 %; rectifier 97 %; aux 3.0-3.2 kWh/kg (Module 4 bottom-up for SOEC gives 0.39, see D-013); sweep O2 40 %;
condensate 40 C; makeup 25 C; blower/pressure-drop work not modelled; saturated steam h_fg values rounded (S14); steam Shomate
extrapolated below 500 K; cell parameters are still calibrated, not measured (Module 2 caveat); H2 compression to burner pressure
and storage not yet included (OPEN: burner pressure); cell parameters are dataclass defaults, not yet read from config (Module 8).
Heat cascade is screening-level: no exchanger-by-exchanger feasibility, fouling, or materials.

## Verification checklist
- [x] Overall mass balance and H, O, N atom balances close (1e-16)
- [x] Stack energy identity: Q = P_dc - dH n_H2
- [x] Cascade energy closes; hand-calculated textbook cascades pass
- [x] Shomate enthalpies match NIST-JANAF reaction enthalpy to about 2 J/mol
- [x] All efficiencies below 100 % on stated basis; electric-plus-heat <= electric-only
- [x] Modular scaling: 5x capacity gives 5x flows and duties, same kWh/kg
- [ ] You: re-derive steam duty (latent + sensible) by hand for one case
- [ ] You: confirm HP steam header pressure and burner pressure (open items)
