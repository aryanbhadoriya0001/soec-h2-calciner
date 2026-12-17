# 02 Material balance architecture

## 1. Internal units and conventions

- SI internally: kg, s, K, Pa, J, mol (kmol for flows where noted in code). Engineering units (t/h, bbl/d, barg, °C, kWh/t) **only at the UI edge**, through one conversion module.
- Barrel = 0.158987 m3 at 15.6 °C (60 °F). Normal cubic metre = 0 °C, 101.325 kPa. Standard cubic foot = 60 °F, 14.696 psia. Each is stated wherever it is used.
- Efficiencies and intensities always state basis (LHV/HHV, per t crude / per t product).

## 2. Component slate

### 2.1 Discrete components (about 45)
H2, CH4, C2H6, C2H4, C2H2, C3H8, C3H6, propadiene/methylacetylene (MAPD lump), i-C4, n-C4, 1-butene, i-butene,
2-butenes, 1,3-butadiene, i-C5, n-C5, cyclopentane, n-C6, benzene, cyclohexane, toluene, ethylbenzene, o/m/p-xylene,
styrene, H2O, H2S, NH3, CO, CO2, N2, O2, Ar, SO2, COS, S (Sx lumped), CH3OH (optional), Cl2/HCl/EDC/VCM (PVC option only),
1-hexene (LLDPE comonomer).

Data per component: MW, Tc, Pc, ω, Zra, ideal-gas Cp polynomial, ΔHf°(298), ΔGf°(298), normal boiling point,
liquid density at 15 °C, elemental formula. Source per field (Poling et al.; DIPPR-class compilations; NIST WebBook).
Every value enters the component database with a source id and an [L] tag.

### 2.2 Petroleum pseudo-components (about 30-40)
Generated per crude from its TBP curve:
- Cut widths: about 10-15 K for C6-C10 range, 25 K middle distillate, 40-60 K for VGO and residue (in the style of Riazi's recommendations).
- Each cut is represented by NBP (mid-volume) and SG (from a Watson-K or SG distribution), giving MW, Tc, Pc, ω, Cp, H/C, then sulphur, nitrogen, CCR and metals distributed by assay-shaped curves.
- **Elemental content per pseudo-component:** C, H, S, N, O mass fractions. H/C comes from a correlation in (NBP, SG); S and N come from the cut's attribute curves; C closes the total.

**Why this matters:** when a hydrotreater removes sulphur, the engine moves S mass from the pseudo-component
to H2S, adds the hydrogen that replaced it, and checks that **C, H, S, N, O each balance to 1e-9 relative**.
Hydrogen consumption is therefore a **computed** quantity, not an assumed one.

### 2.3 Composition by structural lumps (for reactors that need it)
Reformer and cracker kinetics need PONA by carbon number. A pseudo-component therefore also carries a
**PNA split** (paraffin/naphthene/aromatic mass fractions) from an n-d-M-type or (NBP, SG, RI) correlation.
Reactors that convert P to N to A update this split, and the element balance still holds because each class has its own H/C.

## 3. Stream object

```ts
interface Stream {
  id: StreamId;                    // "S-115"
  from: PortRef | null; to: PortRef | null;
  T: number; P: number;            // K, Pa
  flows: Float64Array;             // kg/s per component, index = slate index (mass basis is primary)
  attributes?: {                   // per pseudo-component, kg/s of the element or property carrier
    S: Float64Array; N: Float64Array; CCR: Float64Array; NiV: Float64Array;
    pna?: Float64Array;            // [P,N,A] mass fractions per pseudo-component
  };
  phase: "V" | "L" | "VL" | "VLW" | "S";  // result of last flash
  derived: {                       // computed on demand, cached, invalidated on change
    massFlow: number; molarFlow: number; MW: number;
    vapFrac: number; density: number; H: number /* W */; S?: number;
    x?: Float64Array; y?: Float64Array;
  };
  meta: { basis: "calculated" | "specified" | "illustrative"; lastSolved: number; warnings: string[] };
}
```

Rules:
1. Mass flow by component is the **primary state**. Moles, volumes and properties are derived.
2. A stream is never edited by the UI directly, only through unit-operation specs or boundary feeds.
3. Normalisation: compositions are computed from flows, so they always sum to 1 (tested).
4. Negative flows raise an error at the unit that produced them, with the unit id in the message.

## 4. Unit-operation contract

```ts
interface UnitOp {
  id: string; type: string;
  inlets: PortRef[]; outlets: PortRef[];
  spec: UnitSpec;                    // validated with zod: units, ranges, tags, source ids
  solve(ctx: SolveContext): UnitResult;   // pure function of inlets + spec
  balances(): BalanceReport;         // mass, element, energy closure for this unit
  validity(): ValidityReport;        // inputs inside the model's documented window?
}
```

Generic building blocks: Mixer, Splitter (fraction or flow spec), ComponentSplitter (recoveries), Flash drum,
Heater/Cooler, HeatExchanger, Pump, Compressor, Valve, Column (rigorous / shortcut), Reactor (conversion /
yield / kinetic PFR / CSTR / Gibbs), Absorber, PSA (recovery spec), Tank (dynamic holdup).
Process units (CDU, FCC, etc.) are **composite** unit-ops built from these blocks, not monoliths.

## 5. Flowsheet solver

1. Build a directed graph of unit-ops and streams.
2. **Tarjan strongly connected components** find the recycle loops; select tear streams with a minimum-tear heuristic.
3. Solve in topological order; within each recycle block iterate on the tear streams with **Wegstein** acceleration (bounded q), falling back to direct substitution.
4. Convergence: max relative change in tear-stream component flows < 1e-8 and in T < 1e-4 K.
5. After convergence: plant-wide **mass, element and energy balance report** at the complex boundary.
6. Design specs (e.g. "H2 header purity ≥ 92 %") are solved by an outer secant/Brent loop on a chosen manipulated variable.

## 6. Balance tests (from day one)

| Test | Tolerance |
|---|---|
| Total mass closure per unit and plant-wide | 1e-9 relative |
| Element closure (C, H, S, N, O) for every reactor | 1e-9 relative |
| Component conservation for non-reacting units | 1e-12 relative per component |
| Composition normalisation | |Σx − 1| < 1e-12 |
| Energy closure per unit (with stated reference state) | 1e-6 relative of throughput enthalpy |
| Recycle convergence reached within N iterations on reference cases | Iteration count recorded |
| Modular scaling: 2× all boundary feeds gives 2× all flows (homogeneity) | 1e-9 relative |

## 7. Data-integrity rules (carried over from your SOEC project)

Every parameter lives in `config/*.yaml` with `value`, `unit`, `tag` (C/L/A/R/O), `source`, `confidence`,
`valid_range`. A config audit (like your `model/audit.py`) fails the build if a parameter has no tag or source,
or if an [O] parameter is used by a reported number without an "open" flag.
