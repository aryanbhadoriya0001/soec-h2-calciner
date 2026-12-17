/**
 * Petroleum fractionator (crude, vacuum, FCC main fractionator, hydrocracker and coker fractionators).
 *
 * Model (after the Packie / Watkins design method for crude towers, R-WATKINS-1979, R-GH-2007 ch. 4):
 *  1. Flash zone: the heater outlet is flashed adiabatically to the flash-zone pressure together with an
 *     effective share of the stripping steam (one equilibrium contact, steam lowers the hydrocarbon partial
 *     pressure). The hydrocarbon vapour formed is the LIFT: no product can be drawn that was not vaporised.
 *  2. Product allocation on the TBP scale: each boundary between neighbouring products k|k+1 has a TBP cut point
 *     EP_k and a spread sigma_k (gap/overlap from imperfect fractionation). The fraction of material at TBP T going
 *     to the lighter side is G(T) = 1/(1 + exp((T - EP)/sigma)); for a 20-50 K wide pseudo-component this is averaged
 *     over the cut assuming uniform distribution inside it (closed form with softplus).
 *  3. If the specified draws need more vapour than the lift (less a minimum overflash), the bottom cut point is
 *     lowered until they fit (lift-limited operation). This couples coil outlet temperature, steam and pressure
 *     to distillate yield exactly as in the plant.
 *  4. Temperatures: side draws at the bubble point of the product at the hydrocarbon partial pressure of the
 *     draw tray (steam dilution), top at the dew point of the overhead vapour, bottoms below the flash zone by
 *     the stripping cool-down [A].
 *  5. Column heat balance: Q_removed = H_feed + H_steam - sum H_products. It is removed by pumparounds (shares
 *     [A]) and the top reflux (rest). Pumparound duties are then available to the preheat train. Less top
 *     reflux means less internal reflux, so sigma is widened: sigma_eff = sigma (share_top,ref / share_top)^0.5 [A].
 *  6. Overhead: condenser + three-phase reflux drum (rigorous flash) -> off-gas, unstabilised naphtha, sour water.
 *     The water dew point at the top is checked (HCl/water corrosion margin).
 *
 *  Limitations: no tray-by-tray solution of the petroleum tower (the rigorous Wang-Henke solver is used for
 *  discrete-component columns); product sharpness is a calibrated property, not a computed one.
 */
import { Stream, CUT_FIELDS } from "../stream/stream";
import { COMPONENTS, ND, IDX } from "../thermo/db";
import { CUT_EDGES_C, NCUT } from "../thermo/cuts";
import { flashPT, flashPH, streamEnthalpy, splitByFlash, tAtVapourFraction } from "../thermo/flash";
import { tsatWater } from "../thermo/steam";
import { brent } from "../core/numerics";
import { SimError, SimWarning } from "../core/errors";
import { flashDrum, mixer } from "../unitops/basic";

export interface FracProduct {
  id: string;
  name: string;
  /** TBP cut point (degC) to the next heavier product; omitted for the bottoms product */
  epC?: number;
  /** spread of that boundary, K */
  sigma?: number;
  /** pumparound share of the column heat removal taken at this product's draw tray */
  paShare?: number;
  /** pumparound temperature drop, K */
  paDT?: number;
  /** side-stripper steam for this product, kg/s */
  stripSteam?: number;
}

export interface FractionatorSpec {
  id: string;
  name: string;
  Pflash: number; // Pa, flash zone
  Ptop: number; // Pa, top tray
  Pdrum: number; // Pa, reflux drum (or ejector suction for vacuum towers)
  Tdrum: number; // K
  bottomSteam: number; // kg/s
  steamT: number; steamP: number;
  steamContact: number; // share of bottom steam that contacts the flash-zone liquid at equilibrium [A]
  stripDT: number; // K, bottoms cool-down by stripping [A]
  minOverflash: number; // fraction of feed hydrocarbon [A]
  topShareRef: number; // reference top-reflux share of heat removal at which sigma is as given
  products: FracProduct[]; // light -> heavy; [0] = overhead, last = bottoms
  /** internal reflux / product molar ratio at the draw trays (Watkins partial-pressure method) [A] */
  internalReflux?: number;
  /** if true the overhead is drawn as vapour to the ejector/condenser system (vacuum tower) */
  vacuum?: boolean;
}

export interface FracResult {
  products: Stream[]; // [0] = overhead hydrocarbon liquid, then side draws, then bottoms
  offgas: Stream; sourWater: Stream;
  Tfz: number; Ttop: number; Tdraw: number[]; Tbottom: number;
  lift: number; overflash: number; liftLimited: boolean;
  epUsed: number[]; sigmaUsed: number[];
  Qremoved: number; Qcond: number; paDuty: number[]; topShare: number;
  paStreams: (Stream | null)[]; // hot pumparound streams at draw temperature (for preheat)
  waterDewT: number; waterDewMargin: number;
  steamTotal: number;
  warnings: SimWarning[];
  profile: { label: string[]; T: number[]; P: number[] };
}

const softplus = (x: number) => (x > 30 ? x : x < -30 ? Math.exp(x) : Math.log1p(Math.exp(x)));

/** Fraction of cut i (uniform TBP distribution across the cut) that goes to the light side of boundary EP. */
export function lightFractionCut(i: number, epC: number, sigma: number): number {
  const a = CUT_EDGES_C[i], b = CUT_EDGES_C[i + 1];
  if (sigma < 1e-6) return Math.min(1, Math.max(0, (epC - a) / (b - a)));
  const L = 1 - (sigma / (b - a)) * (softplus((b - epC) / sigma) - softplus((a - epC) / sigma));
  return Math.min(1, Math.max(0, L));
}
const lightFractionTb = (TbC: number, epC: number, sigma: number) => 1 / (1 + Math.exp(Math.min(60, (TbC - epC) / Math.max(1e-6, sigma))));

/** Allocation matrix: fraction of every discrete species / cut to every product. */
export function allocate(ep: number[], sig: number[]) {
  const n = ep.length + 1;
  const cut: number[][] = Array.from({ length: NCUT }, () => new Array(n).fill(0));
  const disc: number[][] = Array.from({ length: ND }, () => new Array(n).fill(0));
  for (let i = 0; i < NCUT; i++) {
    let prev = 0;
    for (let k = 0; k < n - 1; k++) { const Lk = Math.max(prev, lightFractionCut(i, ep[k], sig[k])); cut[i][k] = Lk - prev; prev = Lk; }
    cut[i][n - 1] = 1 - prev;
  }
  for (let j = 0; j < ND; j++) {
    const c = COMPONENTS[j];
    if (c.id === "H2O" || c.Tb == null || c.Tb < 250 || !c.atoms.C) { disc[j][0] = 1; continue; } // water, gases, H2S, NH3 overhead
    const TbC = c.Tb - 273.15;
    let prev = 0;
    for (let k = 0; k < n - 1; k++) { const Lk = Math.max(prev, lightFractionTb(TbC, ep[k], sig[k])); disc[j][k] = Lk - prev; prev = Lk; }
    disc[j][n - 1] = 1 - prev;
  }
  return { cut, disc };
}

export function buildProducts(feed: Stream, ep: number[], sig: number[], names: string[]): Stream[] {
  const { cut, disc } = allocate(ep, sig);
  const out = names.map((nm) => new Stream(nm, feed.T, feed.P));
  for (let i = 0; i < NCUT; i++) for (let k = 0; k < out.length; k++) {
    const f = cut[i][k];
    if (f > 0) for (const fld of CUT_FIELDS) out[k][fld][i] = feed[fld][i] * f;
  }
  for (let j = 0; j < ND; j++) for (let k = 0; k < out.length; k++) out[k].d[j] = feed.d[j] * disc[j][k];
  out[out.length - 1].salt = feed.salt;
  return out;
}

export function runFractionator(spec: FractionatorSpec, feed: Stream): FracResult {
  const warnings: SimWarning[] = [];
  const W = (m: string, sev: SimWarning["severity"] = "warning") => warnings.push({ where: spec.name, severity: sev, message: m });
  const prods = spec.products;
  const nP = prods.length;
  if (nP < 2) throw new SimError(spec.name, "a fractionator needs at least two products");
  for (let k = 0; k < nP - 1; k++) {
    if (prods[k].epC === undefined) throw new SimError(spec.name, `product ${prods[k].id} needs a cut point`);
    if (k > 0 && prods[k].epC! <= prods[k - 1].epC!) throw new SimError(spec.name, "cut points must increase from top to bottom");
  }
  const steamTot = spec.bottomSteam + prods.reduce((a, p) => a + (p.stripSteam ?? 0), 0);
  const steamIn = Stream.of("stripping steam", spec.steamT, spec.steamP, { H2O: steamTot });
  if (steamTot > 0) { const r = flashPT(steamIn, spec.steamT, spec.steamP); steamIn.vf = r.beta; steamIn.phase = r.phase; }
  const Hfeed = streamEnthalpy(feed), Hsteam = steamTot > 0 ? streamEnthalpy(steamIn) : 0;

  // ---- 1. flash zone with the contacting share of the bottom steam
  const contactSteam = Stream.of("contact steam", spec.steamT, spec.steamP, { H2O: spec.bottomSteam * spec.steamContact });
  if (contactSteam.mass > 0) { const r = flashPT(contactSteam, spec.steamT, spec.steamP); contactSteam.vf = r.beta; contactSteam.phase = r.phase; }
  const fz = mixer(`${spec.name} flash zone`, contactSteam.mass > 0 ? [feed, contactSteam] : [feed], spec.Pflash);
  if (contactSteam.mass <= 0) flashPH(fz, spec.Pflash, Hfeed, "PR", feed.T);
  const fzr = flashPT(fz, fz.T, spec.Pflash);
  const { vap: fzV } = splitByFlash(fz, fzr);
  const feedHC = feed.massHC;
  const lift = fzV.massHC;
  const Tfz = fz.T;

  // ---- 2./3. allocation and lift limit
  const topShare = Math.max(0.05, 1 - prods.reduce((a, p) => a + (p.paShare ?? 0), 0));
  const sigFactor = Math.sqrt(spec.topShareRef / topShare);
  const sig = prods.slice(0, -1).map((p) => (p.sigma ?? 8) * sigFactor);
  const ep = prods.slice(0, -1).map((p) => p.epC!);
  const distMass = (epv: number[]) => {
    const { cut, disc } = allocate(epv, sig);
    let m = 0;
    for (let i = 0; i < NCUT; i++) m += feed.m[i] * (1 - cut[i][nP - 1]);
    for (let j = 0; j < ND; j++) if (j !== IDX.H2O) m += feed.d[j] * (1 - disc[j][nP - 1]);
    return m;
  };
  const usable = lift - spec.minOverflash * feedHC;
  let liftLimited = false;
  if (distMass(ep) > usable) {
    liftLimited = true;
    const k = nP - 2;
    const orig = prods[k].epC!;
    // lower the bottom cut point x; any lighter boundary above x - 4 K (per position) is pushed down with it
    const epAt = (x: number) => ep.map((e, j) => Math.min(e, x - 4 * (k - j)));
    const lo = Math.max(ep[0] - 60, 40);
    const g = (x: number) => distMass(epAt(x)) - usable;
    let x: number;
    if (g(lo) > 0) { x = lo; W(`${spec.name}: flash-zone vapour (${(100 * lift / feedHC).toFixed(1)} wt%) is too small for any sensible draw: raise the coil outlet temperature or lower the pressure`, "error"); }
    else x = brent(g, lo, orig, 1e-6);
    const e2 = epAt(x);
    for (let j = 0; j <= k; j++) ep[j] = e2[j];
    W(`${spec.name} is lift-limited: bottom cut point reduced from ${orig.toFixed(0)} to ${ep[k].toFixed(0)} degC TBP (raise COT, steam or vacuum to recover distillate)`, "info");
  }
  const names = prods.map((p) => `${spec.name} ${p.name}`);
  const out = buildProducts(feed, ep, sig, names);
  const overflash = (lift - (feedHC - out[nP - 1].massHC)) / feedHC;

  // ---- 4. pressures and temperatures
  const Pk = (k: number) => spec.Ptop + ((spec.Pflash - spec.Ptop) * k) / (nP - 1);
  const molOf = (s: Stream) => s.molarFlow;
  const steamMol = (k: number) => (spec.bottomSteam + prods.slice(k + 1).reduce((a, p) => a + (p.stripSteam ?? 0), 0)) / 0.018015;
  const Tdraw: number[] = new Array(nP).fill(0);
  // Watkins: the draw tray liquid is at the 0 %-vaporised point of the (stripped) product at the PARTIAL
  // pressure of that product in the tray vapour: p_k = P_k n_k(1+IR) / (n_lighter + n_k(1+IR) + n_steam). IR = 1 [A]
  const IR = spec.internalReflux ?? 1.5;
  const hcMol = out.map((s) => { const x = s.clone(); x.setD("H2O", 0); return x.mass > 0 ? molOf(x) : 0; });
  for (let k = 1; k < nP - 1; k++) {
    const pr = out[k].clone(); pr.setD("H2O", 0);
    if (pr.mass <= 0) { Tdraw[k] = NaN; continue; }
    const lighter = hcMol.slice(0, k).reduce((a, b) => a + b, 0) + feed.dk("H2O") / 0.018015;
    // the draw-tray liquid is the product plus internal reflux; the reflux scales with the vapour traffic [A]
    const nk = hcMol[k] * (1 + IR) + 0.4 * hcMol.slice(0, k).reduce((a, b) => a + b, 0);
    const steamHere = steamMol(k) + prods.slice(1, k + 1).reduce((a, p) => a + (p.stripSteam ?? 0), 0) / 0.018015;
    const pk = (Pk(k) * nk) / (nk + lighter + steamHere);
    try { Tdraw[k] = tAtVapourFraction(pr, Math.max(50, pk), 0.001, "PR", 250, 900); }
    catch { Tdraw[k] = NaN; }
  }
  const Tbottom = Tfz - spec.stripDT;
  Tdraw[nP - 1] = Tbottom;
  // top: dew point of overhead vapour (hydrocarbon + all steam + water)
  const topVap = out[0].clone(`${spec.name} top vapour`);
  topVap.addD("H2O", steamTot);
  let Ttop: number;
  try { Ttop = tAtVapourFraction(topVap, spec.Ptop, 0.999, "PR", 250, 800); } catch { Ttop = NaN; }
  if (!Number.isFinite(Ttop)) Ttop = Tfz - 200;
  Tdraw[0] = Ttop;
  for (let k = 1; k < nP - 1; k++) if (!Number.isFinite(Tdraw[k])) Tdraw[k] = Ttop + ((Tfz - Ttop) * k) / (nP - 1);
  // physical ordering: top < draws < flash zone (draws capped 5 K below the flash zone)
  for (let k = 1; k < nP - 1; k++) Tdraw[k] = Math.min(Tfz - 5 * (nP - 1 - k), Math.max(Tdraw[k], Tdraw[k - 1] + 3));

  // water dew point at the top (corrosion margin)
  const nW = topVap.dk("H2O") / 0.018015, nTot = topVap.molarFlow;
  const yW = nW / nTot;
  const waterDewT = yW > 0 ? tsatWater(Math.max(611.7, yW * spec.Ptop)) : NaN;
  const waterDewMargin = Ttop - waterDewT;
  if (waterDewMargin < 15) W(`${spec.name}: top temperature only ${waterDewMargin.toFixed(1)} K above the water dew point: risk of HCl/water dew-point corrosion in the top section`);

  // ---- 5. heat balance
  for (let k = 1; k < nP; k++) { out[k].T = Tdraw[k]; out[k].P = Pk(k); const r = flashPT(out[k], out[k].T, out[k].P); out[k].vf = r.beta; out[k].phase = r.phase; }
  topVap.T = Ttop; topVap.P = spec.Ptop;
  { const r = flashPT(topVap, Ttop, spec.Ptop); topVap.vf = r.beta; topVap.phase = r.phase; }
  let Hout = streamEnthalpy(topVap);
  for (let k = 1; k < nP; k++) Hout += streamEnthalpy(out[k]);
  const Qremoved = Hfeed + Hsteam - Hout;
  if (Qremoved < 0) W(`${spec.name}: heat balance gives no reflux (Q removed ${(Qremoved / 1e6).toFixed(1)} MW): the feed is too cold for these draws`, "error");
  const paDuty = prods.map((p) => Math.max(0, (p.paShare ?? 0) * Qremoved));
  const paStreams: (Stream | null)[] = prods.map((p, k) => {
    if (!p.paShare || paDuty[k] <= 0 || k === 0) return null;
    const dT = p.paDT ?? 60;
    const unit = out[k].clone(`${spec.name} ${p.name} pumparound`);
    const m0 = unit.mass;
    if (m0 <= 0) return null;
    const hHot = streamEnthalpy(unit);
    const cold = unit.clone(); const r = flashPT(cold, unit.T - dT, unit.P);
    const dh = (hHot - r.H) / m0; // J/kg
    return unit.scale(paDuty[k] / (dh * m0));
  });

  // ---- 6. overhead condenser and drum
  const drum = flashDrum(`${spec.name} reflux drum`, topVap, spec.Tdrum, spec.Pdrum);
  const Hdrum = streamEnthalpy(drum.vap) + streamEnthalpy(drum.liq) + streamEnthalpy(drum.water);
  const Qcond = streamEnthalpy(topVap) - Hdrum + topShare * Math.max(0, Qremoved);
  const ovhdLiq = drum.liq; ovhdLiq.name = names[0];
  drum.vap.name = `${spec.name} off-gas`; drum.water.name = `${spec.name} sour water`;
  out[0] = ovhdLiq;

  // ---- balances (mass): feed + steam = products + gas + water
  const mIn = feed.mass + steamTot;
  const mOut = out.reduce((a, s) => a + s.mass, 0) + drum.vap.mass + drum.water.mass;
  if (Math.abs(mIn - mOut) > 1e-9 * mIn) throw new SimError(spec.name, `mass balance error ${((mIn - mOut) / mIn).toExponential(2)}`);

  const label = ["Top", ...prods.slice(1, -1).map((p) => `${p.name} draw`), "Flash zone", "Bottom"];
  const T = [Ttop, ...Tdraw.slice(1, -1), Tfz, Tbottom];
  const Pp = [spec.Ptop, ...prods.slice(1, -1).map((_, k) => Pk(k + 1)), spec.Pflash, spec.Pflash];
  return {
    products: out, offgas: drum.vap, sourWater: drum.water,
    Tfz, Ttop, Tdraw, Tbottom, lift: lift / feedHC, overflash, liftLimited, epUsed: ep, sigmaUsed: sig,
    Qremoved, Qcond, paDuty, topShare, paStreams, waterDewT, waterDewMargin, steamTotal: steamTot, warnings,
    profile: { label, T, P: Pp },
  };
}

/**
 * Two-product splitter (stabiliser, naphtha splitter, depropaniser, gas plant columns) on the volatility scale:
 * light fraction of each species = logistic in normal boiling point around the cut point (sharp, sigma ~ 3-6 K).
 * Duties: condenser Qc = (1 + R) x (H_D,vap - H_D,liq) at the top pressure; reboiler from the overall balance,
 * so the energy balance closes on the actual product streams. R is an input [A] (typical design values).
 */
export function simpleSplitter(name: string, feed: Stream, cutC: number, sigma: number, P: number, R: number, topVapour = false) {
  const prods = buildProducts(feed, [cutC], [sigma], [`${name} top`, `${name} bottom`]);
  const [top, bot] = prods;
  let Ttop: number, Tbot: number;
  try { Ttop = tAtVapourFraction(top, P, topVapour ? 0.999 : 0.001, "PR", 150, 800); } catch { Ttop = feed.T; }
  try { Tbot = tAtVapourFraction(bot, P * 1.03, 0.001, "PR", 150, 900); } catch { Tbot = feed.T; }
  top.T = Ttop; top.P = P; bot.T = Tbot; bot.P = P * 1.03;
  const rt = flashPT(top, Ttop, P); top.vf = rt.beta; top.phase = rt.phase;
  const rb = flashPT(bot, Tbot, bot.P); bot.vf = rb.beta; bot.phase = rb.phase;
  let dh = 0;
  if (top.mass > 0) {
    const dew = top.clone(); const Td = tAtVapourFraction(dew, P, 0.999, "PR", 150, 800);
    const bub = top.clone(); const Tb = tAtVapourFraction(bub, P, 0.001, "PR", 150, 800);
    dh = flashPT(dew, Td, P).H - flashPT(bub, Tb, P).H;
  }
  const Qc = (topVapour ? R : 1 + R) * Math.max(0, dh);
  const Qr = streamEnthalpy(top) + streamEnthalpy(bot) + Qc - streamEnthalpy(feed);
  return { top, bot, Qc, Qr, Ttop, Tbot };
}
