/**
 * Zone I - Aromatics complex: pyrolysis-gasoline hydrotreater, aromatics extraction, BT fractionation,
 * toluene disproportionation (TDP), para-xylene separation (adsorption) and xylene isomerisation loop.
 *
 *  - Pygas HT: dienes/olefins (H-poor non-aromatic cuts) saturated to the paraffin/naphthene hydrogen content;
 *    styrene -> ethylbenzene; organic S -> H2S. H2 use is an OUTPUT of the element ledger.
 *  - Extraction (sulfolane type, lumped): aromatic recoveries and raffinate purity [A].
 *  - TDP:   2 C7H8 -> C6H6 + C8H10 (exact stoichiometry), conversion per pass [A], toluene recycled to extinction.
 *  - Xylene isomerisation: PX/MX/OX brought to EQUILIBRIUM at the isomerisation temperature from the component
 *    database (dG of formation), EB converted to xylenes with a fixed per-pass conversion [A]; xylene loss per pass
 *    to benzene/toluene [A]. The PX loop (adsorption -> isomerisation -> xylene column) is converged.
 * All products are discrete molecules, so C and H close exactly.
 */
import { Stream } from "../stream/stream";
import { COMPONENTS, comp, gApparent } from "../thermo/db";
import { CUT_TB_K, NCUT, familyH } from "../thermo/cuts";
import { R, MW_ELEM } from "../core/constants";
import { SimWarning } from "../core/errors";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { Ledger, hds, hdn, addByElement } from "./chem";
import { kpi, unitResult } from "./common";
import type { UnitResult } from "../unitops/types";

export const ARO_PARAMS: ParamSet = {
  bzRec: P(99.9, "%", "A", "Benzene recovery in extraction", 95, 99.99),
  tolRec: P(99.5, "%", "A", "Toluene recovery in extraction", 90, 99.99),
  tdpConv: P(46, "%", "A", "Toluene conversion per pass in TDP", 20, 55),
  tdpMode: P(1, "-", "A", "1 = toluene to TDP (to extinction), 0 = toluene product", 0, 1),
  pxRec: P(97, "%", "A", "PX recovery per pass in adsorption", 85, 99),
  Tiso: P(380, "C", "A", "Xylene isomerisation temperature", 330, 450),
  ebConv: P(30, "%", "A", "EB conversion per pass in isomerisation", 5, 70),
  xLoss: P(1.5, "%", "A", "Xylene loss per pass in isomerisation (to BZ + TOL)", 0, 5),
  solvent: P(4, "kg/kg", "A", "Extraction solvent-to-feed ratio", 2, 8),
};

const XYL = ["PX", "MX", "OX"] as const;
/** Equilibrium mole fractions of PX, MX, OX at T (ideal gas): x_i proportional to exp(-G_i/RT). */
export function xyleneEquilibrium(T: number): Record<string, number> {
  const w = XYL.map((id) => Math.exp(-gApparent(comp(id), T) / (R * T)));
  const s = w.reduce((a, b) => a + b, 0);
  return Object.fromEntries(XYL.map((id, k) => [id, w[k] / s]));
}

/** Pygas hydrotreater: saturate dienes/olefins of non-aromatic cuts, SM -> EB, HDS/HDN. */
export function pygasHT(raw: Stream): { product: Stream; offgas: Stream; h2: number; unit: UnitResult } {
  const out = raw.clone("Hydrotreated pygas");
  const L = new Ledger();
  for (let i = 0; i < NCUT; i++) {
    hds(out, i, "s1", out.s1[i], L); hds(out, i, "s2", out.s2[i], L); hdn(out, i, out.n[i], L);
    const hc = out.hc(i); if (hc <= 0) continue;
    const a = out.ar[i], nn = out.na[i], pp = Math.max(0, hc - a - nn);
    const fh = familyH(i);
    const hTarget = a * fh.A + nn * fh.N + pp * fh.P; // fully saturated non-aromatics
    const dH = Math.max(0, hTarget - out.h[i]);
    out.h[i] += dH; out.m[i] += dH; L.h2 += dH;
  }
  // SM + H2 -> EB (both C8): exact by carbon
  const sm = out.dk("SM");
  if (sm > 0) { const C = sm * (8 * MW_ELEM.C) / comp("SM").MW; out.setD("SM", 0); const eb = addByElement(out, "EB", "C", C); L.h2 += eb.flow - sm; }
  // other discrete olefins/dienes (if any) to paraffins
  for (const [o, pId] of [["BD", "nC4"], ["1C4=", "nC4"], ["2C4=", "nC4"], ["iC4=", "iC4"], ["1C6=", "nC6"]] as const) {
    const v = out.dk(o); if (v <= 0) continue;
    const C = v * (comp(o).atoms.C * MW_ELEM.C) / comp(o).MW; out.setD(o, 0); const r = addByElement(out, pId, "C", C); L.h2 += r.flow - v;
  }
  const offgas = new Stream("Pygas HT off-gas", 313, 5e5);
  for (const id of ["H2S", "NH3"]) { offgas.setD(id, out.dk(id)); out.setD(id, 0); }
  const h2In = Stream.of("pygas HT hydrogen", 313, 30e5, { H2: L.h2 });
  const unit = unitResult({
    id: "U-610", name: "Pyrolysis gasoline hydrotreater", inlets: { raw, h2In }, outlets: { product: out, offgas },
    kpis: { h2: kpi("Hydrogen consumption", L.h2 * 3.6, "t/h", 3), feed: kpi("Raw pygas", raw.mass * 3.6, "t/h", 1) },
    model: { name: "Diene/olefin saturation to family H content, SM->EB, exact ledger", status: "illustrative", basis: "Stoichiometric saturation [A]" },
  });
  return { product: out, offgas, h2: L.h2, unit };
}

export interface AroResult {
  unit: UnitResult;
  products: { benzene: Stream; toluene: Stream; px: Stream; mixedXylenesOut: Stream; raffinate: Stream; heavyAro: Stream; lights: Stream };
  pxEquil: Record<string, number>; loopIterations: number;
}

export function runAromatics(feeds: Stream[], ov?: Overrides): AroResult {
  const p = reader(ARO_PARAMS, ov);
  const warnings: SimWarning[] = [];
  const feed = new Stream("aromatics complex feed", 313, 5e5);
  for (const f of feeds) feed.addFlows(f);
  // C9+ aromatic cuts and heavy material -> heavy aromatics (gasoline blending); C5-C8 non-aromatic cuts -> raffinate
  const heavyAro = new Stream("Heavy aromatics (C9+)", 313, 5e5), raffinate = new Stream("Raffinate (to steam cracker)", 313, 5e5);
  for (let i = 0; i < NCUT; i++) {
    if (feed.m[i] <= 0) continue;
    const tb = CUT_TB_K[i] - 273.15;
    const to = tb > 150 ? heavyAro : raffinate;
    for (const f of ["m", "h", "s1", "s2", "n", "met", "ar", "na", "ccr"] as const) to[f][i] += feed[f][i];
  }
  // non-aromatic discrete species to raffinate; light gases to lights
  const lights = new Stream("Aromatics complex light ends", 313, 5e5);
  const aro = { BZ: 0, TOL: 0, EB: 0, PX: 0, MX: 0, OX: 0 } as Record<string, number>;
  for (let j = 0; j < COMPONENTS.length; j++) {
    const c = COMPONENTS[j], v = feed.d[j]; if (v <= 0) continue;
    if (c.id in aro) aro[c.id] += v;
    else if (c.Tb && c.Tb > 290 && c.atoms.C) raffinate.d[j] += v;
    else lights.d[j] += v;
  }
  // extraction losses to raffinate
  const bzLoss = aro.BZ * (1 - p.si("bzRec")), tolLoss = aro.TOL * (1 - p.si("tolRec"));
  raffinate.addD("BZ", bzLoss); raffinate.addD("TOL", tolLoss); aro.BZ -= bzLoss; aro.TOL -= tolLoss;
  // ---- TDP (toluene to extinction) and PX loop, both converged by successive substitution
  const mw = (id: string) => comp(id).MW;
  const eq = xyleneEquilibrium(p.si("Tiso"));
  const tdp = p.raw("tdpMode") >= 0.5;
  // steady state of the coupled TDP + PX loop (internal recycles: toluene and isomerate)
  let tolRec = 0, tolFromLoss = 0, isoOut: Record<string, number> = { PX: 0, MX: 0, OX: 0, EB: 0 };
  let bzTdp = 0, pxProd = 0, lossKmol = 0, it = 0;
  for (; it < 500; it++) {
    const tolIn = aro.TOL + tolFromLoss + (tdp ? tolRec : 0);
    const tdpX: Record<string, number> = { PX: 0, MX: 0, OX: 0, EB: 0 };
    let newTolRec = 0;
    if (tdp) {
      const kmolConv = (tolIn * p.si("tdpConv")) / mw("TOL"); // 2 TOL -> BZ + X
      bzTdp = (kmolConv / 2) * mw("BZ");
      for (const id of XYL) tdpX[id] = (kmolConv / 2) * eq[id] * mw(id); // TDP xylenes near equilibrium [A]
      newTolRec = tolIn - kmolConv * mw("TOL");
    }
    const x: Record<string, number> = {};
    for (const id of ["PX", "MX", "OX", "EB"]) x[id] = aro[id] + tdpX[id] + isoOut[id];
    const pxR = x.PX * p.si("pxRec");
    const isoIn = { PX: x.PX - pxR, MX: x.MX, OX: x.OX, EB: x.EB };
    const ebConv = isoIn.EB * p.si("ebConv");
    const xylTot = isoIn.PX + isoIn.MX + isoIn.OX + ebConv; // C8H10 isomers: same molar mass
    const loss = xylTot * p.si("xLoss"), keep = xylTot - loss;
    const newIso = { PX: keep * eq.PX, MX: keep * eq.MX, OX: keep * eq.OX, EB: isoIn.EB - ebConv };
    lossKmol = loss / mw("PX");
    const newTolFromLoss = 0.5 * lossKmol * mw("TOL");
    const err = ["PX", "MX", "OX", "EB"].reduce((a2, k) => a2 + Math.abs(newIso[k as "PX"] - isoOut[k]), 0) + Math.abs(newTolRec - tolRec) + Math.abs(newTolFromLoss - tolFromLoss);
    isoOut = newIso; tolRec = newTolRec; tolFromLoss = newTolFromLoss; pxProd = pxR;
    if (err < 1e-14 * (feed.mass + 1)) break;
  }
  // xylene loss: C8H10 + 0.75 H2 -> 0.5 C6H6 + 0.5 C7H8 + 0.75 C2H6  (C: 8 = 3 + 3.5 + 1.5 ; H: 10 + 1.5 = 3 + 4 + 4.5)
  const benzeneS = Stream.of("Benzene (99.9 %)", 313, 3e5, { BZ: aro.BZ + bzTdp + 0.5 * lossKmol * mw("BZ") });
  const toluS = Stream.of("Toluene", 313, 3e5, { TOL: tdp ? 0 : aro.TOL + tolFromLoss });
  const pxS = Stream.of("Para-xylene (99.7 %)", 313, 3e5, { PX: pxProd });
  const mx = Stream.of("Mixed xylenes", 313, 3e5, {}); // none: xylenes are isomerised to extinction
  const lightsOut = lights.clone(); lightsOut.addD("C2H6", 0.75 * lossKmol * mw("C2H6"));
  const h2Iso = 0.75 * lossKmol * mw("H2");
  const h2Use = Stream.of("isomerisation H2 makeup", 313, 20e5, { H2: h2Iso });
  const kpis = {
    feed: kpi("Aromatics feed (reformate + HT pygas)", feed.mass * 3.6, "t/h", 1),
    bz: kpi("Benzene", benzeneS.mass * 3.6, "t/h", 2),
    tol: kpi("Toluene (product)", toluS.mass * 3.6, "t/h", 2),
    px: kpi("Para-xylene", pxS.mass * 3.6, "t/h", 2),
    pxEq: kpi("PX share of xylenes at isomerisation equilibrium", 100 * eq.PX, "mol%", 1, `from DB dG at ${p.raw("Tiso")} C`),
    mxEq: kpi("MX share at equilibrium", 100 * eq.MX, "mol%", 1),
    oxEq: kpi("OX share at equilibrium", 100 * eq.OX, "mol%", 1),
    raff: kpi("Raffinate to cracker", raffinate.mass * 3.6, "t/h", 1),
    heavy: kpi("Heavy aromatics to gasoline", heavyAro.mass * 3.6, "t/h", 1),
    loop: kpi("PX loop iterations", it, "-", 0),
    solvent: kpi("Extraction solvent circulation", (p.raw("solvent") * (aro.BZ + aro.TOL)) * 3.6, "t/h", 0),
  };
  const unit = unitResult({
    id: "U-650", name: "Aromatics complex (extraction, TDP, PX loop)",
    inlets: { feed, h2Use },
    outlets: { benzene: benzeneS, toluene: toluS, px: pxS, mx, raffinate, heavyAro, lights: lightsOut },
    kpis, warnings,
    utilities: { steamMP: 1.2 * (aro.BZ + aro.TOL + aro.PX + aro.MX + aro.OX + aro.EB), firedDuty: 0.35e6 * (feed.mass), firedEfficiency: 0.88, power: 20e3 * feed.mass * 3.6, coolingDuty: 0.6e6 * feed.mass },
    model: { name: "Molecular split + TDP stoichiometry + DB xylene equilibrium, converged PX loop", status: "illustrative", basis: "Equilibrium from component DB; recoveries/conversions [A]" },
  });
  return { unit, products: { benzene: benzeneS, toluene: toluS, px: pxS, mixedXylenesOut: mx, raffinate, heavyAro, lights: lightsOut }, pxEquil: eq, loopIterations: it };
}
