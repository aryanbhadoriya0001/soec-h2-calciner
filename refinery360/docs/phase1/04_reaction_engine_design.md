# 04 Reaction engineering engine design

## 1. Common framework

```
ReactionSet     stoichiometry matrix ν (species × reactions), element matrix check (ν·E = 0 is tested),
                rate laws, ΔH_r from the thermo engine's formation enthalpies, equilibrium constants from ΔG_f
RateLaw         Arrhenius k = k0 · exp(−Ea/RT) · activity(t) · inhibition terms; units declared and checked
ActivityModel   time-on-stream decay, coke-on-catalyst decay, poisoning (metals, N) multiplier
Reactor shells  CSTR | PFR (ODE in volume or length) | PackedBedPFR (catalyst mass, LHSV, adiabatic/quench)
                | Gibbs (constrained minimisation, element balances as constraints) | YieldCorrelation
Integrator      RK45 (Dormand-Prince) with error control; BDF / implicit Euler for stiff sets (cracker radicals, polymer moments)
ValidityWindow  declared ranges of T, P, LHSV, feed properties; outside -> warning shown on the unit and in the trend
```

The **stoichiometry test** `ν·E = 0` (every reaction conserves C, H, S, N, O) runs for every reaction set.
It catches typos in lumped stoichiometry, which are the most common error in lumped kinetic models.

For lumped reactions (e.g. "VGO → gasoline"), the stoichiometric coefficients are **computed** from the lumps'
element compositions, so H2 make or consumption closes. They are never typed by hand.

Kinetic constants are taken from the published papers named below and tagged [L] with their **validity range**.
If a paper's constants were fitted to a different feed or catalyst, the model is labelled "illustrative kinetics, not calibrated to this feed".

## 2. Unit models

### 2.1 FCC (U-200): the flagship model
- **Lumps:** gas oil (VGO), gasoline, LPG, dry gas, coke. 5-lump scheme of Ancheyta-Juárez et al. (1997):
  VGO → gasoline, LPG, dry gas, coke (second order in VGO); gasoline → LPG, dry gas, coke (first order).
- **Riser:** 1-D PFR along height. States: lump mass fractions, T, catalyst residence time. Catalyst decay φ(t_c)
  per the source's deactivation function. Heat sinks: feed vaporisation, endothermic cracking; source: hot catalyst.
- **Regenerator:** coke (C and H fractions) burned with air; CO/CO2 ratio as [A] for full or partial burn;
  dense-bed temperature from the energy balance; excess O2 from the air rate.
- **Heat balance closure (the key teaching point):** catalyst circulation is set by the riser-outlet-temperature
  controller acting on the regenerated catalyst slide valve. Coke make → regenerator T → circulation needed → C/O
  → conversion → coke make. The engine solves this fixed point with a damped secant on circulation. When no
  solution exists in the feasible window (e.g. too little coke to keep the regenerator hot), the result is
  "heat-balance infeasible", with the reason.
- **Outputs:** yields, conversion (wt% of feed converted to 216 °C-minus + coke), C/O, regen T, air rate, flue-gas CO2 (from coke carbon), delta-coke.
- **Teaching outputs:** delta-coke vs regenerator T curve; "why you can't just raise C/O"; FCC vs hydrocracking comparison.

### 2.2 Hydrotreaters (U-310/320/330/340, U-210)
- **HDS:** each pseudo-component carries two sulphur lumps, **reactive** (thiols, sulphides, thiophenes) and
  **refractory** (alkyl-dibenzothiophenes). The refractory share rises with boiling point. Rate:
  `r_S,j = k_j · φ · C_S,j^n · p_H2^m / (1 + K_H2S · p_H2S)²`. This is the Langmuir-Hinshelwood form of Korsten and Hoffmann (1996), simplified to a pseudo-homogeneous PFR in catalyst volume (LHSV).
  It shows why diesel to 10 ppm is hard: the reactive lump is gone early and the refractory lump controls.
- **HDN:** first order in organic N, inhibits HDS (N-inhibition term).
- **Aromatics saturation:** reversible, equilibrium-limited at high T. This explains why raising WABT late in the run stops helping cetane.
- **H2 consumption:** chemical (from element balance) + dissolved losses in separator liquid + purge/solution losses. Reported by category.
- **Bed temperature rise:** adiabatic, with quench between beds; WABT computed.
- **Deactivation (dynamic, slow):** activity decays with time-on-stream; a WABT-ramp controller holds product S. End of run = WABT limit, which gives a "catalyst life" estimate on an illustrative time axis.

### 2.3 Hydrocracker (U-300)
- **Pretreat bed:** the HDS/HDN model above (organic N must be low before the cracking bed).
- **Cracking bed:** discrete-lump version of continuous-lumping theory (Laxminarasimhan, Verma and Ramachandran 1996):
  each pseudo-component i cracks with `k_i = k_max · θ_i^(1/α)`, θ = normalised boiling point, and its products are
  spread over lighter pseudo-components by a **distribution kernel** p(i→j). The kernel shape (skewness) controls light-ends make.
- **Recycle:** unconverted oil recycled to extinction or bled to the cracker (S-307); per-pass vs overall conversion shown separately.
- **H2 partial-pressure effect:** rate multiplier p_H2^m and a coke-deactivation rate that falls with p_H2. Shows why HCUs run at 100+ bar.
- **Contrast with FCC (teaching panel):** acid cracking with H2 and no coke rejection (HCU, hydrogen addition) vs carbon rejection (FCC). Product slates: middle-distillate selective vs gasoline/olefin selective.

### 2.4 CCR reformer (U-350)
- **Lumps by carbon number class:** paraffins, naphthenes, aromatics (C6-C10), plus light gas and H2.
- **Reactions (Smith 1959 scheme):** N ⇌ A + 3H2 (fast, very endothermic), N + H2 ⇌ P, P + H2 → light gas (hydrocracking), N + H2 → light gas.
- **Reactors:** 3-4 adiabatic packed beds with interheaters. The large ΔT drop in reactor 1 (naphthene dehydrogenation) is a direct check that the model is right.
- **Outputs:** reformate yield, aromatics, RON by blending-index method, H2 yield and purity, LPG.
- **Catalyst:** CCR (steady coke level, continuous regeneration) vs semi-regen (coke builds, activity falls) as a switch.

### 2.5 Steam cracker (U-600)
- **Ethane/propane feeds:** molecular reaction scheme of Sundaram and Froment (1977), with published rate constants, in a tubular PFR.
- **Naphtha feed:** lumped primary decomposition (first order) with product distribution coefficients plus secondary olefin reactions, in the class of Kumar and Kunzru (1985). Labelled "illustrative" until it is checked against a published yield set.
- **Coil model:** PFR in length; T from an imposed heat-flux profile (firebox not modelled radiatively); pressure drop by Fanning friction; residence time computed, not specified.
- **Outputs:** ethylene, propylene, butadiene, pygas, fuel oil, H2, CH4; conversion; P/E severity index; specific energy (GJ/t ethylene, labelled illustrative); coking-rate indicator.
- **Dilution steam:** lowers hydrocarbon partial pressure, which favours olefins, and lowers coking. Its cost is in the utilities engine.

### 2.6 Delayed coker (U-400)
- Yields from published correlations in feed CCR (Gary, Handwerk and Kaiser), with coefficients entered from the book.
- Coke drum fill-and-switch cycle as a **batch dynamic** (drum level vs time, switching every cycle).
  This is shown conceptually. **No operating or decoking procedure is simulated.**

### 2.7 SMR + PSA (U-500)
- Reformer outlet: equilibrium of CH4 + H2O ⇌ CO + 3H2 and CO + H2O ⇌ CO2 + H2, with an approach-to-equilibrium ΔT [A].
- HT shift: equilibrium with approach ΔT. PSA: H2 recovery and purity specs [A].
- CO2 emissions: process CO2 (from carbon in feed) and combustion CO2 (from fuel), computed by element balance.

### 2.8 Claus SRU (U-540)
- Thermal stage: Gibbs minimisation over H2S, SO2, H2O, S2, S6, S8, COS, CS2, H2, CO, CO2, N2, O2, NH3 (NH3 destruction).
- Catalytic converters: Gibbs at converter T; condensers remove liquid sulphur.
- Air demand control on the H2S/SO2 = 2 ratio. Recovery reported per stage and overall, plus TGTU recovery as a spec [A].

### 2.9 Polymerisation (U-700, U-710, U-720)
- **PE (slurry loop or gas phase) and PP (gas phase or bulk loop):** CSTR with multi-site Ziegler-Natta kinetics:
  site activation, propagation `R_p = k_p [M][C*]`, chain transfer to H2/monomer/spontaneous, deactivation.
  **Method of moments** gives Mn, Mw and PDI. Catalyst productivity (kg polymer/g cat) is computed.
- **MFI** from Mw by a log-log correlation (Bremner, Rudin and Cook 1990 class). PE **density** from comonomer content (correlation, tagged).
- **Heat-removal limit:** production rate is capped by the reactor's heat-removal capacity, which is the real bottleneck in polyolefin reactors.
- **Third polymer (D-005):** SM route: EB alkylation (benzene + ethylene) → EB dehydrogenation (equilibrium-limited, steam-diluted) → free-radical styrene polymerisation (thermal initiation). PVC route: EDC → VCM → suspension PVC (batch). Shown with its Cl2 boundary.

### 2.10 Separation units that are "reaction-free" but need models
- Amine absorber/regenerator: rich and lean loading balance, H2S slip spec, reboiler duty per unit acid gas [A/L].
- Sour water stripper: NH3/H2S stripping recovery [A], steam ratio.
- Aromatics extraction: stage-wise partition coefficients (aromatics vs non-aromatics) [A/L], solvent-to-feed ratio.
- PX recovery: recovery and purity spec; xylene isomerisation to equilibrium xylene distribution (from ΔGf, computed).

## 3. Validation strategy for reactors

| Model | Validation reference |
|---|---|
| Stoichiometry | ν·E = 0 for every reaction set (automatic) |
| FCC 5-lump | Reproduce the yield curves published with the kinetic constants (same feed, same conditions) |
| Ethane cracking | Reproduce published Sundaram-Froment simulation results for their reference coil |
| Reformer | Qualitative: ΔT signature per reactor, H2 yield vs severity trend; quantitative vs a published case if found |
| HDS | Order-of-magnitude check vs textbook LHSV/WABT design ranges; refractory-S behaviour vs literature trend |
| Gibbs reactors | SMR and Claus equilibrium vs hand calculation and vs NIST-based equilibrium constants |
| Polymer moments | Analytic CSTR single-site solution (PDI = 2 for single-site steady state) as an exact test |

A model that has only passed qualitative checks is labelled **"trend-validated"** in the UI, never "validated".
