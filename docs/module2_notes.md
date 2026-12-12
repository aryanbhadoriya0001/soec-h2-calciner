# Module 2 - Electrolyzer model (Rev A, draft for review)
Structure: V = E_Nernst + eta_act + eta_ohm + eta_conc. Thermo from NIST-JANAF (H-064, H-065).
CALIBRATION, NOT DATA: SOEC ASR solved so V=1.30 V at 0.75 A/cm2 and 750 C (target is an assumption, S10-informed);
PEM j0 solved so V=2.0 V at 2 A/cm2 (HIAT S3); alkaline t1 solved so V=1.78 V at 0.4 A/cm2 (assumption).
Other parameters (j0, Ea, j_lim, r) are [A] placeholders to be replaced by sourced values in Module 2C follow-up.
Efficiencies are STACK-level DC. System SEC adds rectifier 97% and auxiliaries (assumed 3.2 / 3.0 / 3.0 kWh/kg).
Open: SOEC steam-generation energy not in system SEC (reported separately), compression to burner pressure, degradation rate.
