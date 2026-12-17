/**
 * Light-ends upgrading: C5/C6 isomerisation and alkylation.
 *
 * Isomerisation (once-through, chlorided-alumina / zeolite type): nC5 <=> iC5 brought to an approach of the
 * EQUILIBRIUM computed from the component database at the reactor temperature (low temperature favours the
 * branched isomer - the reason these units run cold). The C6 cut part is upgraded by an assumed octane gain [A].
 * Alkylation (sulphuric / HF acid, lumped): i-C4H10 + C4H8 -> C8H18 (trimethylpentanes) with exact stoichiometry;
 * alkylate is put in the 110-130 C cut as iso-paraffin with an assumed blending RON [A]. Propylene is NOT
 * alkylated here (it goes to polypropylene). The iC4/olefin external ratio sets the iC4 demand.
 */
import { Stream } from "../stream/stream";
import { comp, gApparent } from "../thermo/db";
import { R, MW_ELEM } from "../core/constants";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { putHydrocarbon } from "./chem";
import { kpi, unitResult } from "./common";
import { CUT_EDGES_C, familyH } from "../thermo/cuts";
import type { UnitResult } from "../unitops/types";

export const LIGHT_PARAMS: ParamSet = {
  Tisom: P(150, "C", "A", "Isomerisation reactor temperature", 110, 260),
  approach: P(90, "%", "A", "Approach to nC5/iC5 equilibrium", 50, 100),
  c6Gain: P(18, "-", "A", "RON gain of the C6 cut fraction by isomerisation (once-through)", 0, 30),
  alkRON: P(95, "-", "A", "Alkylate blending RON", 90, 98),
  ic4Ratio: P(1.0, "mol/mol", "A", "iC4 consumed per mol C4 olefin (stoichiometric = 1)", 1, 1.2),
};

/** Isomerise a hydrotreated light naphtha. Returns isomerate and its RON uplift for the pool model. */
export function isomerise(ln: Stream, ov?: Overrides): { isomerate: Stream; ronBoost: number; xEq: number; unit: UnitResult } {
  const p = reader(LIGHT_PARAMS, ov);
  const T = p.si("Tisom");
  const K = Math.exp(-(gApparent(comp("iC5"), T) - gApparent(comp("nC5"), T)) / (R * T)); // iC5/nC5 at equilibrium
  const xEq = K / (1 + K); // equilibrium iC5 share of pentanes
  const out = ln.clone("C5/C6 isomerate");
  const c5 = out.dk("iC5") + out.dk("nC5");
  const iNow = c5 > 0 ? out.dk("iC5") / c5 : 0;
  const iNew = iNow + (xEq - iNow) * p.si("approach");
  out.setD("iC5", c5 * iNew); out.setD("nC5", c5 * (1 - iNew));
  // C6 cut (36-90 C cuts) octane gain [A]; reported to the pool as a RON uplift weighted by its volume share
  let c6 = 0;
  for (let i = 0; i < 2; i++) c6 += out.m[i];
  const ronBoost = out.mass > 0 ? (p.raw("c6Gain") * c6) / out.mass : 0;
  const unit = unitResult({
    id: "U-315", name: "C5/C6 isomerisation", inlets: { ln }, outlets: { out },
    kpis: { xEq: kpi("Equilibrium iC5 share of pentanes", 100 * xEq, "%", 1, `from DB dG at ${p.raw("Tisom")} C (falls as T rises)`), iC5: kpi("iC5 share achieved", 100 * iNew, "%", 1), feed: kpi("Feed", ln.mass * 3.6, "t/h", 1) },
    model: { name: "nC5/iC5 DB equilibrium + C6 octane gain", status: "illustrative", basis: "Equilibrium from component DB; C6 gain [A]" },
    utilities: { power: 5e3 * ln.mass * 3.6, steamLP: 0.05 * ln.mass },
  });
  void CUT_EDGES_C;
  return { isomerate: out, ronBoost, xEq, unit };
}

/** Alkylation of C4 olefins with isobutane drawn from the LPG pool. Mutates nothing; returns the streams. */
export function alkylate(olefinSrc: Stream, ic4Src: Stream, ov?: Overrides) {
  const p = reader(LIGHT_PARAMS, ov);
  const ole = ["1C4=", "2C4=", "iC4="];
  const kmolOle = ole.reduce((a, id) => a + olefinSrc.dk(id) / comp(id).MW, 0);
  const kmolIC4 = ic4Src.dk("iC4") / comp("iC4").MW;
  const react = Math.min(kmolOle, kmolIC4 / p.raw("ic4Ratio"));
  const fOle = kmolOle > 0 ? react / kmolOle : 0;
  const usedOle = new Stream("C4 olefins to alky", 313, 8e5), usedIC4 = new Stream("iC4 to alky", 313, 8e5);
  for (const id of ole) usedOle.setD(id, olefinSrc.dk(id) * fOle);
  usedIC4.setD("iC4", react * comp("iC4").MW);
  // C8H18: carbon = 8 * react kmol, placed in the 110-130 C cut as iso-paraffin with exact H
  const alky = new Stream("Alkylate", 313, 5e5);
  const C = react * 8 * MW_ELEM.C;
  const j = CUT_EDGES_C.findIndex((e, i) => e >= 110 && i < CUT_EDGES_C.length - 1);
  const hC8 = (18 * MW_ELEM.H) / (8 * MW_ELEM.C + 18 * MW_ELEM.H);
  putHydrocarbon(alky, j, C, hC8, 0, 0);
  const H = react * 18 * MW_ELEM.H;
  alky.h[j] = H; alky.m[j] = C + H; // exact C8H18
  void familyH;
  const unit = unitResult({
    id: "U-220", name: "Alkylation", inlets: { usedOle, usedIC4 }, outlets: { alky },
    kpis: { alky: kpi("Alkylate", alky.mass * 3.6, "t/h", 1), ron: kpi("Alkylate RON (assumed)", p.raw("alkRON"), "-", 0), ole: kpi("C4 olefins alkylated", 100 * fOle, "%", 0, fOle < 0.99 ? "limited by isobutane" : "") },
    model: { name: "Stoichiometric iC4 + C4= -> C8H18", status: "illustrative", basis: "Stoichiometry exact; RON [A]" },
    utilities: { power: 40e3 * alky.mass * 3.6, steamLP: 1.0 * alky.mass, coolingDuty: 1.0e6 * alky.mass },
  });
  return { alky, usedOle, usedIC4, ron: p.raw("alkRON"), unit };
}
