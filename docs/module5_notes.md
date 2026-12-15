# Module 5 - Process economics (Rev A, draft for review)
CONCEPTUAL, class 5 estimate (about -50 % / +100 %). Real money, pre-tax, no subsidy, no carbon credit.
Code: model/economics.py. Run: `python scripts/run_module5.py`. Tests: tests/test_economics.py (91 tests pass in total).
Only CAPEX and stack numbers are sourced (DOE Hydrogen Shot assessment, S18). Electricity, steam, water, labour, O&M, installation,
compressor and vessel prices are PLACEHOLDERS [A]/[O]. No quotation was used.

## Method (LCOH)
LCOH = sum_t C_t/(1+r)^t  /  sum_t m_t/(1+r)^t   (t = 0..25; CAPEX at t = 0; r = 10 % real [A]; m = 500,000 kg/y = 83.3 kg/h x 6,000 h).
Full-load hours are treated as already including availability (D-016). Plant gate = on-site product at burner supply pressure.
Delivered = plant gate + delivery cost (zero: on-site use, trailer or pipeline out of scope).
CAPEX build-up: electrolyser (DOE uninstalled USD/kW x rated AC kW) + compression + storage vessel (steel mass from Module 4 geometry)
+ other BOP (10 % of electrolyser), x installation factor 1.4, x 1.15 engineering/owner, x 1.20 contingency.
Stack replacement: DOE stack USD/kW x rated kW, in the year the cumulative hours cross a multiple of stack life (SOEC years 4, 7, 10 ... = 7 events).
Degradation: DOE mV/kh rate, linear, reset at replacement, applied only to the stack share of electricity (system AC minus auxiliaries minus electric heat).

## Results (headline: HP steam 10 bar [O], burner 10 bar [O], storage 40 bar [A], electricity 4 INR/kWh [A], steam 800 INR/GJ [O])
| | SOEC + HP steam | SOEC + electric boiler | PEM | Alkaline |
|---|---|---|---|---|
| Rated AC power (MW) | 3.32 | 3.92 | 4.85 | 4.43 |
| Installed CAPEX (MINR) | 1,620 | 1,890 | 919 | 442 |
| Electricity year 1 / life average (kWh/kg, incl. compression) | 42.5 / 43.8 | 49.7 / 51.0 | 58.8 / 60.9 | 53.6 / 55.7 |
| Stack replacements in 25 y | 7 | 7 | 3 | 2 |
| LCOH plant gate (INR/kg) | 705 | 797 | 551 | 369 |
| LCOH plant gate (USD/kg at 85 INR/USD) | 8.3 | 9.4 | 6.5 | 4.3 |
LCOH split, SOEC + HP steam (INR/kg): CAPEX 357, electricity 175, steam 21, water 0.5, O&M 97, labour 12, stack replacement 43.
Alkaline: CAPEX 97, electricity 222, O&M 27, labour 12, stack replacement 11.

## Interpretation
1. **With DOE "status" CAPEX, the SOEC loses on cost despite 11 kWh/kg less electricity.** The energy saving is worth about 44 INR/kg
   (minus 21 INR/kg for steam); the CAPEX premium costs about 260 INR/kg. The electricity price at which SOEC would match alkaline is about
   31 INR/kWh, so no realistic power price fixes it. CAPEX is the issue, not energy.
2. **Break-even SOEC CAPEX is about 500 USD/kW uninstalled** (the DOE interim target) against 2,500 today. At 950 USD/kW (DOE GW-scale
   manufacturing analysis) SOEC is still 445 INR/kg versus 369 for alkaline. Stack life of 40,000 h instead of 20,000 h saves only about 20 INR/kg.
3. **Free steam changes little** (705 to 684 INR/kg); heat is cheap relative to CAPEX.
4. **Alkaline lands near the press-reported refinery offtake bids** (387-397 INR/kg, secondary source), which is a plausibility check, not a validation.
   Those are 10,000 t/y projects; this is 500 t/y, so equal LCOH does not mean the numbers are right.
5. **The 2 USD/kg mission goal (about 170 INR/kg) is far below every case here.** The mission-director statement is a press report, not a notified target (verify).
6. **Discount rate matters:** 6 % to 14 % real moves SOEC (HP steam) from 604 to 817 INR/kg and alkaline from 343 to 399 (full sweep is Module 6).
7. **Scale:** a single 2 TPD module gets no scale discount. DOE costs may reflect larger systems; so the SOEC and alkaline numbers could both be optimistic for 3-5 MW.

## Mentor point: what this does NOT say
The SOEC case here does not include the fuel it replaces. For the refinery the real question is INR per GJ of calciner heat versus HFO/LSHS or gas
(H2 at 369-705 INR/kg = 3,100-5,900 INR/GJ LHV). Compare with the user's own fuel price; no HFO price is entered because none is sourced.

## Verification checklist
- [x] Components sum to LCOH (test). Delivered = gate + delivery cost (test).
- [x] r = 0, no degradation: LCOH equals (CAPEX + N x opex + replacements) / (N x kg) by hand (test).
- [x] CAPEX build-up reproduced by hand for PEM (test); vessel steel mass matches geometry (test).
- [x] Replacement years by hand: SOEC 4, 7, 10 ... 7 events; alkaline 10, 20 (test).
- [x] Electricity slope of LCOH equals PV-weighted kWh/kg (test). Degradation factor year 1 by hand (test).
- [ ] USER: check the DOE numbers against the PDF (Table 2, p.22; text p.26, 30, 34). I read them through a text extraction.
- [ ] USER: decide electricity price, discount rate, steam value, FX rate (all [A]/[O]).

## Errors and inconsistencies found
- yaml `1.0e6` parses as text in PyYAML (needs `1.0e+6`); fixed by writing 1000000. A test now exercises the labour cost.
- DOE basis is unclear: USD year not stated in Table 2; whether "system" includes heat supply, gas conditioning or compression is not stated.
  Compression and storage are therefore added separately and may be double counted in part (conservative).
- The same compressor and vessel price is applied to all technologies; PEM and alkaline deliver at 30 bar, so their compression is small.
- DOE SOEC system energy (47 kWh/kg) includes heat, so its "per kW" basis may differ from this model's kW AC; not resolved.
- Electric-boiler capex is assumed inside the DOE system price (no separate boiler line). Probably optimistic for that case.

## Open questions for you
1. Electricity price to use as base (2.5-3 solar-only press figure versus firmed supply)?
2. Real discount rate (10 % assumed)? Steam value in INR/GJ at your site (public proxy only)?
3. Do you accept DOE status costs as the base, with 950 and 500 USD/kW as scenarios?
4. Interview question: SOEC uses 11 kWh/kg less electricity than alkaline yet costs more per kg. Which two numbers decide that, and what would make it flip?
