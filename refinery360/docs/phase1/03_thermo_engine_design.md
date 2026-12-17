# 03 Thermodynamic engine design

Purpose: give every unit model consistent K-values, enthalpies, densities and phase splits, using models
that are **appropriate and documented**, without claiming commercial-package rigour.

## 1. Layered interface

```
PropertyPackage (interface)
 ├─ IdealPackage        ideal gas + Raoult (Antoine/Lee-Kesler Psat) + ideal-solution liquid      -> teaching baseline
 ├─ CubicPackage(PR)    Peng-Robinson 1976, kappa from Peng-Robinson 1978 for heavy components    -> default
 ├─ CubicPackage(SRK)   Soave 1972                                                                 -> alternative
 └─ (later) GraysonStreed or BraunK10 as a refinery-specific comparison, if a verified source is in hand
Services: Z roots, ln(phi_i), H and S departures, Cp, density (with Peneloux volume shift for liquids),
flash(PT|PH|PS|TVF|PVF), bubble/dew T and P, stability test.
```

The UI can switch package on a unit and **show the difference**. This teaches why EOS choice matters.

## 2. Equations (to be unit-tested against hand calculations)

**Peng-Robinson.**
`P = RT/(v − b) − a(T) / (v² + 2bv − b²)`;
`a_i = 0.45724 R²Tc_i²/Pc_i · α_i(T)`, `b_i = 0.07780 R Tc_i/Pc_i`;
`α_i = [1 + κ_i(1 − √(T/Tc_i))]²`, `κ = 0.37464 + 1.54226ω − 0.26992ω²` (ω ≤ 0.49);
for ω > 0.49 the 1978 form `κ = 0.379642 + 1.48503ω − 0.164423ω² + 0.016666ω³`.
Mixing: `a = ΣΣ x_i x_j √(a_i a_j)(1 − k_ij)`, `b = Σ x_i b_i`.
Cubic in Z: `Z³ − (1 − B)Z² + (A − 3B² − 2B)Z − (AB − B² − B³) = 0`, with A = aP/(RT)², B = bP/(RT).
Root selection: largest real root for vapour, smallest for liquid; if only one root, the phase label is
decided by the stability test, not by the root.

**Fugacity coefficient (PR).**
`ln φ_i = (b_i/b)(Z − 1) − ln(Z − B) − A/(2√2 B) · (2Σ_j x_j a_ij / a − b_i/b) · ln[(Z + (1+√2)B)/(Z + (1−√2)B)]`.

**Enthalpy departure (PR).**
`H − H^ig = RT(Z − 1) + (T·da/dT − a)/(2√2 b) · ln[(Z + (1+√2)B)/(Z + (1−√2)B)]`.
Ideal-gas enthalpy from ΔHf°(298) + ∫Cp dT, so reaction heats come out of the same enthalpy function
(one consistent reference state: elements at 298.15 K, 1 atm). Energy balances around reactors are therefore exact by construction.

**SRK.** `a_i = 0.42748 R²Tc_i²/Pc_i · α_i`, `b_i = 0.08664 R Tc_i/Pc_i`, `m = 0.480 + 1.574ω − 0.176ω²`.

**Wilson K-value initialisation.** `K_i = (Pc_i/P) · exp[5.373(1 + ω_i)(1 − Tc_i/T)]`.

**Rachford-Rice.** `Σ z_i(K_i − 1) / (1 + β(K_i − 1)) = 0`, solved for β on the bracket set by the
asymptotes (Whitson-Michelsen bounds) using safeguarded Newton. A plain Newton step without the bracket diverges for wide-boiling crude.

**Watson characterisation factor.** `K_W = Tb^(1/3) / SG` with Tb in °R.

## 3. Flash algorithms

| Flash | Method | Notes |
|---|---|---|
| PT | Michelsen tangent-plane stability test → SS iterations → GDEM acceleration → Newton on ln K if slow | Stability test decides single vs two phase |
| PH, PS | Nested: outer Brent on T, inner PT; or direct Newton on (T, β) once near the solution | Used by valves, columns, adiabatic reactors |
| Bubble / dew | Newton on T (or P) using Σ K_i x_i = 1 / Σ y_i/K_i = 1 with EOS K | Fails near the cricondentherm: must report, not hide |
| Free water | Water removed as a pure liquid phase if its partial pressure exceeds Psat(T); the hydrocarbon VLE runs on the remainder | Standard refinery simplification; documented as such |

## 4. Petroleum pseudo-component properties

| Property | Correlation | Source id |
|---|---|---|
| MW, Tc, Pc from (Tb, SG) | Riazi-Daubert (1980 / 1987 forms) | R-RIAZI-2005 |
| Acentric factor | Lee-Kesler (1975) | R-LK-1975 |
| Ideal-gas Cp, enthalpy | Kesler-Lee (1976) | R-KL-1976 |
| Liquid density | Rackett / PR with Peneloux shift calibrated to SG at 15 °C | R-POLING-2001 |
| H/C ratio | Riazi correlation in (Tb, SG) | R-RIAZI-2005 |
| PNA split | n-d-M type or Riazi-Daubert (Tb, SG, RI) correlations | R-RIAZI-2005 |
| Viscosity (screening only) | ASTM D341-style Walther blending, labelled screening | R-API-TDB |

Correlation **coefficients** are entered only from the source tables (Riazi 2005 for the petroleum correlations),
and checked against the book's worked examples in a unit test. **No coefficient is entered from memory.**

## 5. Binary interaction parameters

- Hydrocarbon-hydrocarbon k_ij = 0 by default (documented).
- H2-HC, H2S-HC, CO2-HC, N2-HC, H2O-HC from published PR tables (sources to be fixed in Phase 4, tagged [L]).
- Any k_ij that is fitted in this project is tagged [A] and its fitting data are recorded.

## 6. Supported compounds and validity (stated in the UI)

| Domain | Supported | Not supported / caution |
|---|---|---|
| Light gases and hydrocarbons to C8 | PR/SRK, good for VLE away from the critical point | Near-critical flashes may converge slowly; the engine reports this |
| Petroleum fractions | Pseudo-components from TBP; consistent but approximate | No asphaltene precipitation; residue properties are screening-grade |
| Water-hydrocarbon | Free-water approximation | No rigorous VLLE, no hydrate prediction |
| H2S / NH3 / CO2 in water (sour water, amine) | Not by EOS | Empirical loading and split models only |
| Polymers | Not in the EOS | Polymer properties come from kinetics and moments, not phase equilibrium |
| Electrolytes, salts | Not supported | Desalter is an empirical efficiency model |

## 7. Validation plan (Phase 4)

1. Hand calculation of Z, φ, H departure for pure methane and propane at one state point (worked in a notebook, then frozen as a test).
2. Pure-component vapour pressures vs NIST WebBook data for methane, ethane, propane, n-butane, n-hexane, benzene, toluene, water. Report the % deviation table. Do not tune to hide it.
3. Binary VLE vs published experimental data (e.g. propane/n-butane, ethylene/ethane, H2/CH4) with sources in the register.
4. **Cross-implementation check:** TypeScript engine vs the Python reference (`python/refsim`) and vs the open-source
   `thermo` Python library (MIT licence) for the same inputs. Agreement to 1e-8 (same model) is a code check;
   agreement with experiment is a model check. These are different claims and are reported separately.
5. Flash robustness sweep: 10,000 random (T, P, z) points over the crude envelope. Record failure rate and iterations.
