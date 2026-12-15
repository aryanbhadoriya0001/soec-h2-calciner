# Source register
Tier A strong (peer-reviewed, official, manufacturer) | B usable with care | C background only.

| ID | Source | Tier | Use / caution |
|---|---|---|---|
| S1 | Abubakr, Shahid, Arman. A review on hydrogen production technologies and its future demand. arXiv 2410.08154 | C | Leads only. Contains placeholder and inconsistent efficiency statements. |
| S2 | Osman et al. Hydrogen production, storage, utilisation and environmental impacts: a review. Environ. Chem. Lett. 20:153-188 (2022). doi:10.1007/s10311-021-01322-8 | A | LCA values, LCOH bands, properties. Table 8 flammability and ignition-energy entries need checking. No SOEC data. |
| S3 | HIAT PEM electrolyzer datasheet (HYP40/HYP100) | A | PEM module benchmarks. Efficiency basis unstated. Read from a low-resolution scan. |
| S4 | Karbala Refinery process design basis (cover only) | Format | Document-control layout. |
| S5 | Electrolysis LCOH tool (Germany, alkaline defaults) | B | Cross-check of cost structure. |
| S6 | National Green Hydrogen Mission, MNRE, Jan 2023 (cover only) | Policy | Anchor. Pull standard and emissions threshold in Module 7. |
| S7 | Project outline (user planning document, 2026-12-12) | B | Flow. Coal baseline and some figures corrected. |
| S8 | Rio Tinto / Sumitomo Yarwun Hydrogen Calcination Pilot, Construction and Commissioning Report (ARENA, 2026) https://arena.gov.au/assets/2026/06/Rio-Tinto-and-Sumitomo-Yarwun-Hydrogen-Calcination-Pilot-Demonstration-Program-Construction-and-Commissioning-Report.pdf ; ARENA project page https://arena.gov.au/projects/yarwun-hydrogen-calcination-pilot-demonstration-program | A | Validation case. Check cost and CO2 figures against primary text. |
| S9 | FLS, "Embracing Net Zero" (ICSOBA 2025, AA42); "Carbon Footprint Reduction in Alumina Calciners" (ICSOBA 2023, AA23S) https://icsoba.org | A/B | Calciner energy (about 2.65 to 3.1 GJ/t) and Indian fuel conversion. |
| S10 | SOEC data: ISPT "Next Level Solid Oxide Electrolysis" (2023) https://ispt.eu/media/20230508-FINAL-SOE-public-report-ISPT.pdf ; Sunfire HyLink fact sheets https://www.sunfire.de ; SolydEra/OST presentation (2023) | A/B | System kWh/kg with steam about 40; fully electric about 48; vendor figures are expected values. |
| S11 | Ning, S. PhD thesis, Univ. of Adelaide, steam recovery in the Bayer process; Mohammed, R. MSc thesis, Khalifa Univ. (2023) | B | H2 calcination energy vs gas (2.89-2.96 vs 2.88 GJ/t). |
| S12 | NIST Chemistry WebBook, gas-phase thermochemistry (Shomate equations) for H2O, H2, O2, N2; latent heat of vaporisation of water https://webbook.nist.gov | A | Constants entered from the WebBook tables and cross-checked against NIST-JANAF reaction enthalpies (tests). Steam constants valid 500-1700 K, extrapolated to 373 K. |
| S13 | Linnhoff and Hindmarsh, "The pinch design method for heat exchanger networks", Chem. Eng. Sci. 38 (1983) 745; Kemp, Pinch Analysis and Process Integration, 2nd ed. (2007) | A | Problem-table (heat cascade) method used in model/heat_integration.py. |
| S14 | IAPWS-IF97 saturated steam (T_sat, h_fg at 10, 20, 40 bar), rounded values in model/balances.py | A | Rounded from memory-checked standard tables; VERIFY against an official steam table before the report. |
| S15 | Standards to verify (edition and applicability) in Module 7: ASME BPVC VIII Div. 1 (UG-27 shell formula), ASME B31.3 and B31.12 (process and hydrogen piping), API 618 (reciprocating compressors), ISO 22734 (water electrolysis hydrogen generators), IEC 60079 (hazardous areas), NFPA 2 | A | Named, NOT yet read. No clause is quoted as verified. |
| S16 | Souders-Brown separator sizing; GPSA Engineering Data Book (K values) | A | K = 0.07 m/s is an [A] value; verify against the data book. |
| S17 | Abel-Noble equation of state for H2 (covolume 15.84e-6 m3/mol); ASME II-D allowable stress for SA-516-70 | A/B | Values entered as [L]; verify against primary tables before the report. |
| S18 | US DOE, Hydrogen Shot: Water Electrolysis Technology Assessment (Dec 2024) https://www.energy.gov/sites/default/files/2024-12/hydrogen-shot-water-electrolysis-technology-assessment.pdf | A | Table 2 (p.22): stack and system uninstalled cost, stack life, degradation, efficiency for PEM, alkaline, O-SOEC; text p.26, 30, 34 ranges. Read through text extraction; verify against the PDF. USD year not stated. |
| S19 | Renewa News, "India's latest green-hydrogen bid ..." (2025) https://renewanews.com/blog/indias-latest-green-hydrogen-bid-shows-power-firming-not (quotes ETEnergyworld, 6 June 2025, for 2.5-3 INR/kWh solar tariffs) | C | Press secondary source; electricity price anchor only. |
| S20 | Business Standard, "Green hydrogen cost in India to fall to $2 per kg by 2032: Mission director" (9 Sep 2025) | B | Statement by the mission director, not a notified target. |
| S21 | JMK Research via Renewa News (May 2025): refinery offtake bids 387-397 INR/kg; grey H2 about 150-200 INR/kg | C | Secondary press report; original tender documents not seen. |
| S22 | Indian Green Hydrogen Standard, MNRE notification (Aug 2023); press reports a 2 kgCO2e/kg H2 limit (S&P Global, Argus, CEEW) | B | NOT yet read in the primary document. Module 7 must pull the notification text and boundary. |

