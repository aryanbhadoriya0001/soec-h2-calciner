/**
 * Zone J - Polymers: HDPE (slurry, Ziegler-Natta), polypropylene (bulk/gas phase), ethylbenzene/styrene + GPPS.
 *
 * Molecular weight by the method of moments with a single equivalent catalyst site (R-SOARES-2012, R-ODIAN):
 *   number-average chain length  1/nu = 1/nu0 + c_H (H2/monomer)^0.5        (hydrogen is the chain-transfer agent)
 *   Mn = nu * M_monomer ;  Mw = PDI * Mn  (PDI of a multi-site Ziegler-Natta catalyst [A])
 * Melt flow index from weight-average molecular weight: MFI = MFI_ref (Mw / Mw_ref)^-3.4 (power law of the
 * Bremner-Rudin-Cook type, R-BRC-1990); reference points and nu0, c_H are ASSUMPTIONS [A] calibrated so that
 * typical H2/monomer ratios give typical commercial grades. This is the classic operator lever: more H2 -> shorter
 * chains -> higher MFI.
 * Heats of polymerisation: ethylene -93.6, propylene -85.8, styrene -73 kJ/mol (R-ODIAN) [L, verify].
 * Styrene: EB + C2H4 alkylation (benzene from the aromatics complex), EB <=> SM + H2 dehydrogenation with steam at
 * EQUILIBRIUM from the component database (approach factor [A]), EB recycled to extinction; GPPS by thermal bulk
 * polymerisation with SM recycle.
 * Polymer is represented as the heaviest pseudo-cut with the exact CH2 / CH hydrogen fraction, so C and H close.
 */
import { Stream } from "../stream/stream";
import { NCUT } from "../thermo/cuts";
import { comp, gApparent } from "../thermo/db";
import { R, MW_ELEM } from "../core/constants";
import { brent } from "../core/numerics";
import { SimError, SimWarning } from "../core/errors";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { kpi, unitResult } from "./common";
import type { UnitResult } from "../unitops/types";

export const POLY_PARAMS: ParamSet = {
  peH2: P(0.30, "mol/mol", "A", "HDPE reactor H2/C2H4 ratio (MFI control)", 0.01, 1.5),
  peComon: P(0.6, "mol%", "A", "1-Butene comonomer in HDPE (density control)", 0, 5),
  peT: P(85, "C", "A", "HDPE slurry reactor temperature", 70, 100),
  peConv: P(98.5, "%", "A", "Ethylene to polymer (overall, purge losses to fuel gas)", 90, 99.9),
  ppH2: P(0.004, "mol/mol", "A", "PP reactor H2/C3H6 ratio (MFR control)", 0.0002, 0.05),
  ppConv: P(98, "%", "A", "Propylene to polymer (overall)", 90, 99.9),
  ppIso: P(97, "%", "A", "Isotacticity index (xylene insolubles)", 90, 99.5),
  smT: P(620, "C", "A", "Styrene dehydrogenation mean bed temperature", 560, 650),
  smSteam: P(1.3, "kg/kg", "A", "Steam to EB ratio", 0.8, 2.5),
  smApproach: P(85, "%", "A", "Approach to equilibrium conversion", 50, 98),
  smSel: P(95, "%", "A", "Styrene selectivity", 85, 99),
  psT: P(140, "C", "A", "GPPS reactor temperature", 110, 170),
};

const DH = { C2H4: -93.6e3, C3H6: -85.8e3, SM: -73e3 }; // J/mol [L, verify] R-ODIAN

/** Put polymer (formula CxHy repeat unit) as the heaviest pseudo-cut with exact element content. */
function polymerStream(name: string, carbon: number, hFrac: number): Stream {
  const s = new Stream(name, 313.15, 1e5);
  const j = NCUT - 1;
  const m = carbon / (1 - hFrac);
  s.m[j] = m; s.h[j] = m - carbon; s.na[j] = 0; s.ar[j] = 0;
  return s;
}
const cOf = (id: string, flow: number) => (flow * comp(id).atoms.C * MW_ELEM.C) / comp(id).MW;
const hFracOf = (id: string) => (comp(id).atoms.H * MW_ELEM.H) / comp(id).MW;

export interface PolymerGrade { Mn: number; Mw: number; PDI: number; MFI: number; density?: number; rate: number }
export interface PolyResult {
  pe: { unit: UnitResult; polymer: Stream; purge: Stream; grade: PolymerGrade };
  pp: { unit: UnitResult; polymer: Stream; purge: Stream; grade: PolymerGrade };
  sm: { unit: UnitResult; styrene: number; polymer: Stream; offgas: Stream; grade: PolymerGrade; eqConv: number } | null;
}

/** HDPE: chain length, MFI (190 C / 2.16 kg) and density vs H2 and comonomer. */
export function peGrade(h2ratio: number, comonMol: number, Tc: number) {
  const nu0 = 10000 * Math.exp(-0.02 * (Tc - 85)); // [A]
  const cH = 1.64e-3; // [A] calibrated: H2/C2 0.3 -> MFI ~ 2-3
  const nu = 1 / (1 / nu0 + cH * Math.sqrt(Math.max(0, h2ratio)));
  const Mn = nu * 28.054, PDI = 4.0, Mw = PDI * Mn;
  const MFI = Math.pow(Mw / 1.6e5, -3.4); // g/10 min at 190 C, 2.16 kg [A]
  const density = 0.968 - 0.0075 * Math.pow(Math.max(0, comonMol), 0.85); // g/cm3 [A]
  return { Mn, Mw, PDI, MFI, density };
}
/** PP: MFR (230 C / 2.16 kg) vs H2. */
export function ppGrade(h2ratio: number) {
  const nu0 = 15000, cH = 1.0e-3; // [A]
  const nu = 1 / (1 / nu0 + cH * Math.sqrt(Math.max(0, h2ratio)) * 15);
  const Mn = nu * 42.081, PDI = 5.0, Mw = PDI * Mn;
  return { Mn, Mw, PDI, MFI: Math.pow(Mw / 4.2e5, -3.5) };
}

export function runPolymers(ethylene: Stream, propylene: Stream, benzene: Stream | null, ov?: Overrides): PolyResult {
  const p = reader(POLY_PARAMS, ov);
  const warnings: SimWarning[] = [];
  // ---------------------------------------------------------------- HDPE
  const c2 = ethylene.dk("C2H4");
  const ethForSM = benzene && benzene.dk("BZ") > 0 ? (benzene.dk("BZ") / comp("BZ").MW) * comp("C2H4").MW : 0; // 1:1 molar
  if (ethForSM > 0.4 * c2) warnings.push({ where: "U-700", severity: "info", message: "More than 40 % of the ethylene goes to ethylbenzene" });
  const c2toPE = Math.max(0, c2 - ethForSM);
  const peConv = p.si("peConv");
  const pePolyC = cOf("C2H4", c2toPE * peConv);
  const pe = polymerStream("HDPE pellets", pePolyC, hFracOf("C2H4"));
  const pePurge = ethylene.clone("HDPE purge to fuel gas"); pePurge.setD("C2H4", c2toPE * (1 - peConv));
  const peFeed = ethylene.clone("Ethylene to HDPE"); peFeed.setD("C2H4", c2toPE);
  const peG = peGrade(p.raw("peH2"), p.raw("peComon"), p.raw("peT"));
  const peHeat = (-DH.C2H4 * (c2toPE * peConv)) / (comp("C2H4").MW / 1000);
  const peUnit = unitResult({
    id: "U-700", name: "HDPE (slurry)", inlets: { peFeed }, outlets: { pe, pePurge },
    kpis: {
      rate: kpi("HDPE production", pe.mass * 3.6 * 8000 / 1000, "kt/y (8000 h)", 0),
      Mn: kpi("Mn", peG.Mn / 1000, "kg/mol", 1), Mw: kpi("Mw", peG.Mw / 1000, "kg/mol", 0),
      MFI: kpi("Melt flow index (190 C/2.16 kg)", peG.MFI, "g/10 min", 2, "more H2 -> shorter chains -> higher MFI"),
      rho: kpi("Density", peG.density, "g/cm3", 3, "more comonomer -> lower density"),
      heat: kpi("Heat of polymerisation removed", peHeat / 1e6, "MW", 1),
    },
    utilities: { coolingDuty: peHeat, power: 450e3 * pe.mass * 3.6 /* 450 kWh/t [A] */, steamLP: 0.15 * pe.mass },
    model: { name: "Moments, single equivalent site + PDI, MFI power law", status: "illustrative", basis: "R-SOARES-2012 / R-BRC-1990 structure; constants [A]" },
  });
  // ---------------------------------------------------------------- PP
  const c3 = propylene.dk("C3H6");
  const ppConv = p.si("ppConv");
  const pp = polymerStream("Polypropylene pellets", cOf("C3H6", c3 * ppConv), hFracOf("C3H6"));
  const ppPurge = propylene.clone("PP purge (propane-rich) to LPG/fuel"); ppPurge.setD("C3H6", c3 * (1 - ppConv));
  const ppG = ppGrade(p.raw("ppH2"));
  const ppHeat = (-DH.C3H6 * c3 * ppConv) / (comp("C3H6").MW / 1000);
  const ppUnit = unitResult({
    id: "U-710", name: "Polypropylene", inlets: { propylene }, outlets: { pp, ppPurge },
    kpis: {
      rate: kpi("PP production", pp.mass * 3.6 * 8000 / 1000, "kt/y (8000 h)", 0),
      Mw: kpi("Mw", ppG.Mw / 1000, "kg/mol", 0), MFR: kpi("Melt flow rate (230 C/2.16 kg)", ppG.MFI, "g/10 min", 1),
      iso: kpi("Isotacticity", p.raw("ppIso"), "%", 1), heat: kpi("Heat of polymerisation removed", ppHeat / 1e6, "MW", 1),
    },
    utilities: { coolingDuty: ppHeat, power: 380e3 * pp.mass * 3.6 /* 380 kWh/t [A] */ },
    model: { name: "Moments + MFR power law", status: "illustrative", basis: "R-SOARES-2012 structure; constants [A]" },
  });
  // ---------------------------------------------------------------- EB / SM / GPPS
  let sm: PolyResult["sm"] = null;
  if (benzene && benzene.dk("BZ") > 0) {
    const bzKmol = benzene.dk("BZ") / comp("BZ").MW;
    const ebKmol = bzKmol; // alkylation + transalkylation: ~100 % to EB [A]
    // dehydrogenation equilibrium EB <=> SM + H2 with steam dilution (per mol EB: S mol steam)
    const T = p.si("smT"), Pbar = 0.6; // vacuum reactors ~ 0.4-0.7 bar [A]
    const K = Math.exp(-(gApparent(comp("SM"), T) + gApparent(comp("H2"), T) - gApparent(comp("EB"), T)) / (R * T));
    const Sm = (p.raw("smSteam") * comp("EB").MW) / comp("H2O").MW; // mol steam per mol EB
    const f = (x: number) => (x * x * Pbar) / ((1 - x) * (1 + x + Sm)) - K;
    const xEq = brent(f, 1e-9, 1 - 1e-9, 1e-14);
    const xPass = xEq * p.si("smApproach");
    const sel = p.si("smSel");
    // EB recycled to extinction: every EB ends as SM (sel) or byproducts BZ+C2H4 (60 %) / TOL+CH4 (40 %) of the rest
    const smKmol = ebKmol * sel;
    const byp = ebKmol * (1 - sel);
    const offgas = new Stream("Styrene off-gas (H2-rich)", 313, 1.2e5);
    offgas.setD("H2", smKmol * comp("H2").MW);
    // byproducts: EB -> BZ + C2H4 (no H2) ; EB + H2 -> TOL + CH4
    const bzBack = 0.6 * byp, tolK = 0.4 * byp;
    offgas.addD("C2H4", bzBack * comp("C2H4").MW); offgas.addD("CH4", tolK * comp("CH4").MW); offgas.addD("H2", -tolK * comp("H2").MW);
    const smBz = Stream.of("SM byproducts", 313, 2e5, { BZ: bzBack * comp("BZ").MW, TOL: tolK * comp("TOL").MW });
    const smMass = smKmol * comp("SM").MW;
    const psConv = 0.995; // with devolatilisation and SM recycle [A]
    const ps = polymerStream("GPPS pellets", cOf("SM", smMass * psConv), hFracOf("SM"));
    const smOut = Stream.of("Styrene (merchant / losses)", 313, 2e5, { SM: smMass * (1 - psConv) });
    const MnPS = 1.1e5 * Math.exp(-0.04 * (p.raw("psT") - 140)), PDIps = 2.3; // [A] thermal initiation
    const psG = { Mn: MnPS, Mw: MnPS * PDIps, PDI: PDIps, MFI: 8 * Math.pow((MnPS * PDIps) / 2.5e5, -3.4), rate: ps.mass };
    const ethIn = Stream.of("Ethylene to EB", 313, 20e5, { C2H4: ebKmol * comp("C2H4").MW });
    const smHeat = (-DH.SM * smMass * psConv) / (comp("SM").MW / 1000);
    const steamSM = p.raw("smSteam") * ebKmol * comp("EB").MW / xPass; // steam per pass x passes
    const smUnit = unitResult({
      id: "U-720", name: "EB / Styrene / GPPS", inlets: { benzene, ethIn }, outlets: { ps, smOut, offgas, smBz },
      kpis: {
        sm: kpi("Styrene monomer", smMass * 3.6, "t/h", 2),
        eq: kpi("Equilibrium EB conversion", 100 * xEq, "%", 1, `from DB dG at ${p.raw("smT")} C, ${Pbar} bar, steam ${p.raw("smSteam")} kg/kg`),
        pass: kpi("EB conversion per pass", 100 * xPass, "%", 1),
        rate: kpi("GPPS production", ps.mass * 3.6 * 8000 / 1000, "kt/y (8000 h)", 0),
        Mw: kpi("GPPS Mw", psG.Mw / 1000, "kg/mol", 0), MFI: kpi("GPPS melt flow (200 C/5 kg)", psG.MFI, "g/10 min", 1),
        steam: kpi("Dehydrogenation steam", steamSM * 3.6, "t/h", 0),
      },
      utilities: { steamMP: steamSM, firedDuty: steamSM * 0.9e6, firedEfficiency: 0.9, coolingDuty: smHeat + steamSM * 2.3e6, power: 300e3 * ps.mass * 3.6 /* 300 kWh/t [A] */ },
      model: { name: "Alkylation stoichiometry, DB dehydrogenation equilibrium, GPPS moments", status: "illustrative", basis: "Equilibrium from component DB; selectivity/approach/Mn [A]" },
    });
    sm = { unit: smUnit, styrene: smMass, polymer: ps, offgas, grade: psG, eqConv: xEq };
  }
  if (pe.mass <= 0 && pp.mass <= 0) throw new SimError("U-700", "no monomer");
  return {
    pe: { unit: peUnit, polymer: pe, purge: pePurge, grade: { ...peG, rate: pe.mass } },
    pp: { unit: ppUnit, polymer: pp, purge: ppPurge, grade: { ...ppG, rate: pp.mass } },
    sm,
  };
}
