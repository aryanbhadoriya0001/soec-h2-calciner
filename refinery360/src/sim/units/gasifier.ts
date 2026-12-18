/**
 * Petcoke gasification to hydrogen (U-560), screening model.
 *
 * Overall stoichiometry per mole of coke carbon (exact element balance):
 *   share phi burnt for heat:        C + O2 -> CO2                       dH = -393.5 kJ/mol
 *   share (1-phi) gasified + shifted: C + 2 H2O -> CO2 + 2 H2           dH = +90.1 kJ/mol (water as vapour)
 *   coke hydrogen -> H2;  coke sulphur -> H2S (to sulphur recovery);  coke nitrogen -> N2;  coke oxygen offsets O2.
 * phi follows from a hydrogen efficiency eta = LHV(H2 product) / LHV(coke) [A]: the losses of a real gasifier,
 * shift, acid-gas removal, ASU and PSA are lumped into eta. PSA recovery splits H2 between product and tail gas
 * (tail gas to fuel). The ASU uses specPowerO2 [A].
 * Sources: standard heats of formation (NIST); typical gasification-to-H2 efficiency ranges from open literature
 * reviews are tagged [A] because they are generic, not data of any specific plant.
 */
import { Stream } from "../stream/stream";
import { MW_ELEM } from "../core/constants";
import { SimError } from "../core/errors";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { kpi, unitResult } from "./common";
import type { UnitResult } from "../unitops/types";

export const GASIFIER_PARAMS: ParamSet = {
  eta: P(55, "%", "A", "Hydrogen efficiency LHV(H2)/LHV(coke), whole train incl. ASU, shift, AGR, PSA", 35, 70),
  cokeLHV: P(34, "MJ/kg", "A", "Petcoke lower heating value", 28, 37),
  psaRec: P(90, "%", "A", "PSA hydrogen recovery (tail gas to fuel)", 70, 95),
  specPowerO2: P(0.4, "kWh/kg", "A", "ASU specific power per kg O2", 0.25, 0.6),
};
const LHV_H2 = 119.96; // MJ/kg [L]
const DH_COMB = 393.5, DH_GAS = 90.1; // kJ/mol [L]

export interface GasifierResult { unit: UnitResult; h2kgps: number; h2: Stream; tailGas: Stream; co2: Stream; acidS: number; o2: number; steam: number; cokeFeed: Stream }

/** Gasify the given coke stream completely. */
export function runGasifier(coke: Stream, ov?: Overrides): GasifierResult {
  const p = reader(GASIFIER_PARAMS, ov);
  if (coke.mass <= 0) throw new SimError("gasifier", "no coke to gasify");
  const e = coke.elements();
  const nC = e.C / MW_ELEM.C, nH = (e.H ?? 0) / MW_ELEM.H, nS = (e.S ?? 0) / MW_ELEM.S, nN = (e.N ?? 0) / MW_ELEM.N, nO = (e.O ?? 0) / MW_ELEM.O; // kmol/s
  // target H2 (gross, before PSA) from the efficiency: m_H2 * LHV_H2 = eta * m_coke * LHV_coke
  const h2Target = (p.si("eta") * coke.mass * p.raw("cokeLHV")) / LHV_H2 / 2.01588; // kmol/s
  // H2 = 2 (1-phi) nC + nH/2 - nS  ->  phi
  let phi = 1 - (h2Target - nH / 2 + nS) / (2 * nC);
  const phiMin = DH_GAS / (DH_GAS + DH_COMB); // adiabatic minimum (no losses)
  const warnings = [];
  if (phi < phiMin) { phi = phiMin; warnings.push({ where: "U-560", severity: "warning" as const, message: "Hydrogen efficiency above the adiabatic limit: phi set to its thermodynamic minimum." }); }
  if (phi >= 1) throw new SimError("gasifier", "efficiency too low: all carbon would be burnt");
  let h2Gross = 2 * (1 - phi) * nC + nH / 2 - nS;
  const h2o = 2 * (1 - phi) * nC;
  const o2 = Math.max(0, phi * nC - nO / 2);
  const oExcess = Math.max(0, nO / 2 - phi * nC); // coke O beyond the O2 need replaces steam oxygen (2 oExcess mol H2O less, so 2 oExcess mol H2 less)
  h2Gross -= 2 * oExcess;
  const rec = p.si("psaRec");
  const kg = (kmol: number, mw: number) => kmol * mw;
  const E = MW_ELEM, mH2 = 2 * E.H, mH2O = 2 * E.H + E.O, mO2 = 2 * E.O, mCO2 = E.C + 2 * E.O, mN2 = 2 * E.N, mH2S = 2 * E.H + E.S; // consistent with the element table
  const steam = Stream.of("Gasifier steam", 573, 40e5, { H2O: kg(h2o - 2 * oExcess, mH2O) });
  const oxygen = Stream.of("Oxygen from ASU", 300, 40e5, { O2: kg(o2, mO2) });
  const h2 = Stream.of("Hydrogen (gasifier PSA)", 313, 25e5, { H2: kg(h2Gross * rec, mH2) });
  const tail = Stream.of("PSA tail gas (H2)", 313, 3e5, { H2: kg(h2Gross * (1 - rec), mH2) });
  const co2 = Stream.of("Gasifier CO2 + N2 vent", 313, 1.2e5, { CO2: kg(nC, mCO2), N2: kg(nN / 2, mN2) });
  const acid = Stream.of("Acid gas H2S (to sulphur recovery)", 313, 2e5, { H2S: kg(nS, mH2S) });
  // ash: metals and salt leave as vitrified slag (pure mass of metal in the cut slot: hc = m - met = 0)
  const slag = new Stream("Gasifier slag (metals, salt)", 313, 1e5);
  slag.met.set(coke.met); slag.m.set(coke.met); slag.salt = coke.salt;
  const unit = unitResult({
    id: "U-560", name: "Petcoke gasification + shift + PSA (hydrogen)",
    inlets: { coke, steam, oxygen }, outlets: { h2, tail, co2, acid, slag },
    kpis: {
      coke: kpi("Petcoke gasified", coke.mass * 3.6, "t/h", 1),
      h2: kpi("Hydrogen product", h2.mass * 3.6, "t/h", 2),
      spec: kpi("Hydrogen per tonne coke", (h2.mass / coke.mass) * 1000, "kg/t", 0),
      o2: kpi("Oxygen (ASU)", oxygen.mass * 3.6, "t/h", 1),
      phi: kpi("Carbon burnt for heat", 100 * phi, "%", 1),
      co2: kpi("CO2 per kg H2", co2.dk("CO2") / h2.mass, "kg/kg", 1, "unabated; capture-ready concentrated CO2"),
    },
    utilities: { power: oxygen.mass * p.raw("specPowerO2") * 3.6e6, steamMP: steam.mass },
    warnings,
    model: { name: "Stoichiometric gasification-shift with lumped hydrogen efficiency", status: "illustrative", basis: "Element balance + heats of formation; eta, PSA recovery and ASU power are generic assumptions [A]" },
  });
  return { unit, h2kgps: h2.mass, h2, tailGas: tail, co2, acidS: nS * MW_ELEM.S, o2: oxygen.mass, steam: steam.mass, cokeFeed: coke };
}
