/**
 * Integrated refinery + petrochemical complex: the plant-wide flowsheet.
 *
 * Every outlet of every unit is routed explicitly (no stream disappears), so that plant-wide CARBON and SULPHUR
 * balances can be closed and shown: crude + natural gas carbon = product carbon + CO2 carbon.
 * Run order (feed-forward, with the H2 network closed by sizing the SMR to the deficit, and the steam-cracker /
 * aromatics raffinate recycle converged by successive substitution):
 *   crude -> desalter/CDU/VDU -> coker -> VGO-HT -> FCC -> HCU -> NHT -> CCR -> KHT -> DHDT -> FCC-gasoline HDS
 *   -> [cracker <-> pygas HT <-> aromatics] -> polymers -> H2 network/SMR -> amine/SWS/SRU -> fuel, steam, power
 *   -> emissions -> product pools -> economics.
 * Hydrogen header: all producers are assumed purified to H2 (header PSA); their impurities go to fuel gas [A].
 */
import { Stream } from "../stream/stream";
import { comp, COMPONENTS } from "../thermo/db";
import { MW_ELEM } from "../core/constants";
import type { SimWarning } from "../core/errors";
import type { Overrides } from "../config/param";
import { P, ParamSet, reader } from "../config/param";
import type { UnitResult } from "../unitops/types";
import { blendCrudes, CRUDES } from "../feed/crudes";
import { runCduVdu, RF_DESIGN } from "../units/cdu";
import { runHdt, HdtResult } from "../units/hdt";
import { runFcc } from "../units/fcc";
import { runHcu } from "../units/hcu";
import { runCoker } from "../units/coker";
import { runCcr } from "../units/reformer";
import { runCracker, CrackerResult } from "../units/cracker";
import { runAromatics, pygasHT, AroResult } from "../units/aromatics";
import { runPolymers } from "../units/polymers";
import { smrForH2, lhvW, naturalGas, SMR_PARAMS } from "../units/h2plant";
import { runGasifier, GasifierResult } from "../units/gasifier";
import { runSulphur } from "../units/sulphur";
import { isomerise, alkylate } from "../units/light";
import { brent } from "../core/numerics";
import { tvp } from "../units/pools";
import { gasolinePool, dieselPool, jetPool, fuelOilPool, simplePool, PoolResult, SPEC_PARAMS } from "../units/pools";
import { blendRON as blendRONx } from "../units/reformer";

export interface RefineryConfig {
  crudeRate: number; // t/h
  slate: Record<string, number>; // mass fractions by crude id
  route: { vrToCoker: number; hvgoToHcu: number; lnToCracker: number; reformateToAro: number; tdp: number; benzeneToSM: number };
  ov: Partial<Record<UnitKey, Overrides>>;
  econ?: Overrides;
  /** Preheat-train fouling, as a multiple of the design fouling resistances (1 = design, 0 = clean). */
  cduFouling?: number;
  /** Optional hydrogen plant capacity limit, t/h H2 (scenario: hydrogen supply constraint). */
  smrMaxH2?: number;
  /** Hydrogen make-up source: natural-gas SMR (default) or petcoke gasification fed from the coker, with SMR as back-up. */
  h2Source?: "smr" | "gasification";
  /** Largest share of coker petcoke that may go to the gasifier (default 1). */
  gasifierCokeMax?: number;
}
export type UnitKey = "LIGHT" | "LNHT" | "CDU" | "VDU" | "COKER" | "VGOHT" | "FCC" | "HCU" | "HCU1" | "NHT" | "CCR" | "KHT" | "DHDT" | "GHDS" | "CRACKER" | "ARO" | "POLY" | "SMR" | "SRU" | "SPECS" | "GASIFIER";

export const DEFAULT_CONFIG: RefineryConfig = {
  crudeRate: 1500,
  slate: { LSW: 0.3, MSO: 0.5, HSO: 0.2 },
  route: { vrToCoker: 1, hvgoToHcu: 0.5, lnToCracker: 0.7, reformateToAro: 0.6, tdp: 1, benzeneToSM: 1 },
  ov: {},
};

/** Prices: OPEN placeholders [O] for illustration only - NOT market data. Replace with your own. */
export const PRICE_PARAMS: ParamSet = {
  LSW: P(600, "USD/t", "O", "Light sweet crude (placeholder)"), MSO: P(570, "USD/t", "O", "Medium sour crude (placeholder)"), HSO: P(520, "USD/t", "O", "Heavy sour crude (placeholder)"),
  ng: P(400, "USD/t", "O", "Natural gas (placeholder)"), power: P(80, "USD/MWh", "O", "Imported power (placeholder)"), co2: P(0, "USD/t", "O", "CO2 cost (placeholder)"),
  lpg: P(550, "USD/t", "O", "LPG"), gasoline: P(780, "USD/t", "O", "Gasoline"), jet: P(760, "USD/t", "O", "Jet"), diesel: P(740, "USD/t", "O", "Diesel"),
  fuelOil: P(420, "USD/t", "O", "Fuel oil"), cokeFuel: P(100, "USD/t", "O", "Fuel-grade coke"), cokeAnode: P(300, "USD/t", "O", "Anode-grade green coke"),
  sulphur: P(80, "USD/t", "O", "Sulphur"), hdpe: P(1200, "USD/t", "O", "HDPE"), pp: P(1150, "USD/t", "O", "PP"), gpps: P(1300, "USD/t", "O", "GPPS"),
  benzene: P(900, "USD/t", "O", "Benzene"), toluene: P(750, "USD/t", "O", "Toluene"), px: P(1000, "USD/t", "O", "Paraxylene"), mx: P(800, "USD/t", "O", "Mixed xylenes"),
  c4: P(800, "USD/t", "O", "Crude C4"), styrene: P(1100, "USD/t", "O", "Styrene"), ethylene: P(1000, "USD/t", "O", "Ethylene (merchant)"), propylene: P(950, "USD/t", "O", "Propylene (merchant)"),
};

export interface ProductLine { key: string; name: string; group: "fuels" | "petrochemicals" | "polymers" | "by-products"; tph: number; price: number; value: number; stream: Stream }
export interface RefineryResult {
  config: RefineryConfig;
  units: Record<string, UnitResult>;
  streams: Record<string, Stream>;
  pools: Record<string, PoolResult>;
  products: ProductLine[];
  h2: { producers: { name: string; tph: number }[]; consumers: { name: string; tph: number }[]; smr: number; gasifier: number; shortfall: number };
  fuel: { demandMW: number; fuelGasMW: number; ngImportMW: number; ngImportTph: number; flareMW: number; boilerMW: number; chpFuelMW: number; chpPowerMW: number };
  utilities: { powerImportMW: number; powerMW: number; steamHP: number; steamMP: number; steamLP: number; coolingMW: number };
  emissions: { co2: { source: string; tph: number }[]; co2Total: number; so2tpd: number; noxTpd: number; co2PerTonneCrude: number };
  balances: { carbon: { inTph: number; outTph: number; rel: number; products: number; co2: number }; sulphur: { inTph: number; outTph: number; rel: number; fates: { name: string; tph: number }[] }; worstUnit: { id: string; rel: number } };
  economics: { revenue: number; crudeCost: number; ngCost: number; powerCost: number; co2Cost: number; h2ShortfallPenalty: number; margin: number; marginPerBbl: number; marginPerT: number };
  sankey: { nodes: string[]; links: { source: string; target: string; value: number }[] };
  warnings: SimWarning[];
  timings: Record<string, number>;
  details: { cdu: ReturnType<typeof runCduVdu>; fcc: ReturnType<typeof runFcc>; hcu: ReturnType<typeof runHcu>; coker: ReturnType<typeof runCoker> | null; ccr: ReturnType<typeof runCcr>; cracker: CrackerResult; aro: AroResult; poly: ReturnType<typeof runPolymers>; smr: ReturnType<typeof smrForH2>; gasifier: GasifierResult | null; sru: ReturnType<typeof runSulphur>; hdt: Record<string, HdtResult> };
}

const add = (name: string, ...ss: (Stream | null | undefined)[]) => { const s = new Stream(name, 313.15, 5e5); for (const x of ss) if (x) s.addFlows(x); return s; };
const frac = (s: Stream, f: number, name?: string) => { const c = s.clone(name ?? s.name); c.scale(Math.max(0, Math.min(1, f))); return c; };
const cOf = (s: Stream) => s.elements().C;
const sOf = (s: Stream) => s.elements().S;

export function runRefinery(cfgIn: Partial<RefineryConfig> = {}): RefineryResult {
  const cfg: RefineryConfig = { ...DEFAULT_CONFIG, ...cfgIn, route: { ...DEFAULT_CONFIG.route, ...(cfgIn.route ?? {}) }, ov: { ...DEFAULT_CONFIG.ov, ...(cfgIn.ov ?? {}) } };
  const T: Record<string, number> = {};
  const tic = (k: string, t0: number) => { T[k] = performance.now() - t0; };
  const units: Record<string, UnitResult> = {};
  const streams: Record<string, Stream> = {};
  const warnings: SimWarning[] = [];
  const fuelGas: Stream[] = [], sourGas: Stream[] = [], sourWater: Stream[] = [];
  const h2Cons: { name: string; kg: number }[] = [];
  const reg = (u: UnitResult) => { units[u.id] = u; warnings.push(...u.warnings); };
  const pureH2 = { H2: 1 };

  // ------------------------------------------------------------------ crude, CDU, VDU
  let t0 = performance.now();
  const sl = cfg.slate, tot = Object.values(sl).reduce((a, b) => a + b, 0);
  const slate = Object.fromEntries(Object.entries(sl).map(([k, v]) => [k, v / tot]));
  const crude = blendCrudes(slate, cfg.crudeRate / 3.6);
  streams.crude = crude;
  const foulM = cfg.cduFouling ?? 1;
  const cdu = runCduVdu(crude, cfg.ov.CDU, cfg.ov.VDU, { Rf: Object.fromEntries(Object.entries(RF_DESIGN).map(([k, v]) => [k, v * foulM])) });
  reg(cdu.cdu); reg(cdu.vdu); reg(cdu.preheat);
  const cp = cdu.products;
  sourGas.push(cp.offgas, cp.vacGas); sourWater.push(cp.sourWater);
  tic("CDU/VDU", t0);

  // ------------------------------------------------------------------ coker
  t0 = performance.now();
  const vrCoker = frac(cp.vr, cfg.route.vrToCoker, "VR to coker"), vrFO = frac(cp.vr, 1 - cfg.route.vrToCoker, "VR to fuel oil / bitumen");
  const coker = vrCoker.mass > 1e-6 ? runCoker(vrCoker, cfg.ov.COKER) : null;
  if (coker) { reg(coker.unit); sourGas.push(coker.products.fuelGas); sourWater.push(coker.products.sourWater); }
  tic("Coker", t0);

  // ------------------------------------------------------------------ VGO HT + FCC
  t0 = performance.now();
  const hvgoHcu = frac(cp.hvgo, cfg.route.hvgoToHcu, "HVGO to HCU"), hvgoFcc = frac(cp.hvgo, 1 - cfg.route.hvgoToHcu);
  const vgoFeed = add("VGO-HT feed", cp.lvgo, hvgoFcc, cp.slop);
  const hdt: Record<string, HdtResult> = {};
  const runH = (kind: Parameters<typeof runHdt>[0], id: string, feed: Stream, key: UnitKey) => {
    const r = runHdt(kind, id, feed, cfg.ov[key], pureH2);
    hdt[kind] = r; reg(r.unit);
    sourGas.push(r.offgas, r.purge); sourWater.push(r.sourWater);
    for (const w of [r.unit.outlets.water, r.unit.outlets.stripW]) if (w) sourWater.push(w);
    h2Cons.push({ name: r.unit.name, kg: r.h2Makeup });
    return r;
  };
  const vgoht = runH("VGOHT", "U-340", vgoFeed, "VGOHT");
  tic("VGO-HT", t0); t0 = performance.now();
  const fcc = runFcc(vgoht.product, cfg.ov.FCC);
  reg(fcc.unit);
  sourGas.push(fcc.products.dryGas); sourWater.push(fcc.products.sourWater);
  tic("FCC", t0);
  // propylene recovery unit on FCC LPG: 95 % of C3H6 at polymer grade [A]
  const fccLpg = fcc.products.lpg.clone("FCC LPG (after PRU)");
  const fccC3 = Stream.of("FCC propylene (PRU)", 313, 20e5, { C3H6: 0.95 * fccLpg.dk("C3H6") });
  fccLpg.addD("C3H6", -fccC3.dk("C3H6"));

  // ------------------------------------------------------------------ HCU
  t0 = performance.now();
  const hcuFeed = add("HCU feed", hvgoHcu, coker?.products.hcgo);
  const hcu = runHcu(hcuFeed, cfg.ov.HCU, cfg.ov.HCU1, pureH2);
  reg(hcu.unit); reg(hcu.stage1);
  sourGas.push(hcu.products.offgas, hcu.products.purge); sourWater.push(hcu.products.sourWater);
  for (const w of [hcu.stage1.outlets.water, hcu.stage1.outlets.stripW, hcu.unit.outlets.condW]) if (w) sourWater.push(w);
  // stage-1 wild naphtha and off-gas are already inside the HCU fractionator; stage-1 offgas is in hcu inlets
  h2Cons.push({ name: "Hydrocracker", kg: hcu.h2Makeup });
  // stage-2 losses (H2) to fuel gas
  fuelGas.push(hcu.unit.outlets.loss);
  tic("HCU", t0);

  // ------------------------------------------------------------------ naphtha: NHT -> CCR ; KHT ; DHDT ; GHDS
  t0 = performance.now();
  const nhtFeed = add("NHT feed", cp.hn, coker?.products.naphtha, hcu.products.naphtha, vgoht.wildNaphtha);
  const nht = runH("NHT", "U-310", nhtFeed, "NHT");
  const ccr = runCcr(nht.product, cfg.ov.CCR);
  reg(ccr.unit);
  const kht = runH("KHT", "U-320", cp.kero, "KHT");
  const dhdtFeed = add("DHDT feed", cp.diesel, cp.ago, fcc.products.lco, coker?.products.lcgo);
  const dhdt = runH("DHDT", "U-330", dhdtFeed, "DHDT");
  const ghds = runH("GHDS", "U-210", fcc.products.gasoline, "GHDS");
  tic("Hydrotreaters + CCR", t0);

  // ------------------------------------------------------------------ cracker <-> aromatics raffinate recycle
  t0 = performance.now();
  const lnCrk = frac(cp.ln, cfg.route.lnToCracker, "LN to cracker"), lnGas = frac(cp.ln, 1 - cfg.route.lnToCracker, "LN to gasoline");
  // reformate splitter: the benzene heart cut always goes to extraction (gasoline benzene limit) [A]
  const refAro = frac(ccr.products.reformate, cfg.route.reformateToAro, "Reformate to aromatics"), refGas = frac(ccr.products.reformate, 1 - cfg.route.reformateToAro, "Reformate to gasoline");
  refAro.addD("BZ", refGas.dk("BZ")); refGas.setD("BZ", 0);
  // light naphtha to gasoline: hydrotreat, then C5/C6 isomerisation
  const lnht = lnGas.mass > 1e-6 ? runH("NHT", "U-305", lnGas, "LNHT") : null;
  if (lnht) lnht.unit.name = "Light naphtha hydrotreater";
  const isom = lnht ? isomerise(add("isom feed", lnht.product, lnht.wildNaphtha), cfg.ov.LIGHT) : null;
  if (isom) reg(isom.unit);
  let raff = new Stream("raffinate");
  let crk!: CrackerResult, pht!: ReturnType<typeof pygasHT>, aro!: AroResult;
  for (let it = 0; it < 30; it++) {
    crk = runCracker([lnCrk, hcu.products.ucoBleed, raff], cfg.ov.CRACKER);
    pht = pygasHT(crk.products.pygas);
    aro = runAromatics([refAro, pht.product], { tdpMode: cfg.route.tdp, ...(cfg.ov.ARO ?? {}) });
    const d = Math.abs(aro.products.raffinate.mass - raff.mass);
    raff = aro.products.raffinate;
    if (d < 1e-10 * cfg.crudeRate) break;
  }
  reg(crk.unit); reg(pht.unit); reg(aro.unit);
  fuelGas.push(crk.products.fuelGas, aro.products.lights);
  sourGas.push(pht.offgas);
  h2Cons.push({ name: "Pygas HT", kg: pht.h2 }, { name: "Xylene isomerisation", kg: aro.unit.inlets.h2Use.dk("H2") });
  tic("Cracker + aromatics", t0);

  // ------------------------------------------------------------------ polymers
  t0 = performance.now();
  const bzSM = frac(aro.products.benzene, cfg.route.benzeneToSM, "Benzene to EB/SM"), bzSale = frac(aro.products.benzene, 1 - cfg.route.benzeneToSM, "Benzene (sales)");
  const propyleneAll = add("Propylene to PP", crk.products.propylene, fccC3);
  const poly = runPolymers(crk.products.ethylene, propyleneAll, bzSM.mass > 0 ? bzSM : null, cfg.ov.POLY);
  reg(poly.pe.unit); reg(poly.pp.unit); if (poly.sm) reg(poly.sm.unit);
  fuelGas.push(poly.pe.purge);
  if (poly.sm) fuelGas.push(poly.sm.offgas);
  tic("Polymers", t0);

  // ------------------------------------------------------------------ hydrogen network + SMR
  t0 = performance.now();
  const ccrH2 = ccr.products.netGas.dk("H2"), crkH2 = crk.products.h2.dk("H2");
  // impurities of producer gases -> fuel gas
  const ccrImp = ccr.products.netGas.clone("CCR net gas impurities"); ccrImp.setD("H2", 0);
  const crkImp = crk.products.h2.clone("Cracker H2 impurities"); crkImp.setD("H2", 0);
  fuelGas.push(ccrImp, crkImp);
  const demand = h2Cons.reduce((a, b) => a + b.kg, 0);
  const deficit = demand - ccrH2 - crkH2;
  // optional petcoke gasification (linear in coke fed, so the share f meets the deficit exactly unless capped)
  let gasf: GasifierResult | null = null, cokeToGas: Stream | null = null;
  if (cfg.h2Source === "gasification" && coker && deficit > 0 && coker.products.coke.mass > 0) {
    const probe = runGasifier(coker.products.coke, cfg.ov.GASIFIER);
    const f = Math.min(cfg.gasifierCokeMax ?? 1, deficit / probe.h2kgps);
    if (f > 1e-9) { cokeToGas = frac(coker.products.coke, f, "Petcoke to gasifier"); gasf = runGasifier(cokeToGas, cfg.ov.GASIFIER); reg(gasf.unit); fuelGas.push(gasf.tailGas); }
  }
  const gasH2 = gasf?.h2kgps ?? 0;
  const smrNeed = deficit - gasH2;
  const smrCap = cfg.smrMaxH2 !== undefined ? cfg.smrMaxH2 / 3.6 : Infinity;
  const h2Shortfall = Math.max(0, smrNeed - smrCap);
  let h2CutFeed = 0; // t/h of DHDT feed that cannot be treated (downgraded)
  const smr = smrForH2(Math.max(0, Math.min(smrNeed, smrCap)), cfg.ov.SMR);
  if (h2Shortfall > 0) {
    const dh = hdt.DHDT;
    const specific = dh ? dh.h2Makeup / Math.max(1e-9, dh.unit.inlets.feed.mass) : 0.01;
    h2CutFeed = (h2Shortfall / specific) * 3.6;
    warnings.push({ where: "U-700", severity: "warning", message: `Hydrogen shortfall ${(h2Shortfall * 3.6).toFixed(2)} t/h: the hydrogen plant is at its limit. The balance shown assumes demand is met; in reality about ${((h2Shortfall / specific) * 3.6).toFixed(0)} t/h of diesel hydrotreater feed (or equivalent hydroprocessing) would have to be cut or sent to lower-value outlets.` });
  }
  if (smr) { reg(smr.unit); const imp = smr.h2.clone("SMR H2 impurities"); imp.setD("H2", 0); fuelGas.push(imp); }
  const h2Surplus = Math.max(0, -deficit);
  if (h2Surplus > 0) fuelGas.push(Stream.of("Surplus hydrogen to fuel", 313, 6e5, { H2: h2Surplus }));
  tic("H2 network", t0);

  // ------------------------------------------------------------------ sulphur: amine + SWS + SRU
  t0 = performance.now();
  const sru = runSulphur(sourGas, sourWater, cfg.ov.SRU);
  reg(sru.unit);
  fuelGas.push(sru.sweetFuelGas);
  tic("Sulphur", t0);

  // ------------------------------------------------------------------ fuel, steam, power
  const allUnits = Object.values(units);
  let firedLHV = 0, steamHP = 0, steamMP = 0, steamLP = 0, power = 0, cooling = 0;
  for (const u of allUnits) {
    const ut = u.utilities;
    if (u.id === "U-500") { steamHP += ut.steamHP; power += ut.power; continue; } // SMR has its own fuel
    firedLHV += ut.firedDuty / Math.max(0.3, ut.firedEfficiency || 0.9);
    steamHP += ut.steamHP; steamMP += ut.steamMP; steamLP += ut.steamLP; power += ut.power; cooling += ut.coolingDuty;
  }
  // steam: net demand raised in utility boilers (2.8 MJ/kg, 90 % efficiency) [A]; surplus is assumed to let down / condense
  // steam: net demand raised in utility boilers (2.8 MJ/kg, 90 % efficiency) [A]; surplus fuel gas feeds a gas-turbine
  // CHP (35 % to power, 40 % to HP steam) [A], which displaces boiler steam and imported power. Fixed point:
  const steamNet = steamHP + steamMP + steamLP;
  const fg = add("Fuel gas header", ...fuelGas);
  const fgLHV = lhvW(fg);
  let chpFuel = 0, boilerMW = 0, demandW = 0;
  for (let k = 0; k < 50; k++) {
    const chpSteam = (0.4 * chpFuel) / 2.8e6;
    boilerMW = Math.max(0, steamNet - chpSteam) * 2.8e6 / 0.9;
    demandW = firedLHV + boilerMW;
    const next = Math.max(0, fgLHV - demandW);
    if (Math.abs(next - chpFuel) < 1) { chpFuel = next; break; }
    chpFuel = next;
  }
  const chpPower = 0.35 * chpFuel;
  const ngUnitLHV = lhvW(naturalGas(1, reader(SMR_PARAMS, cfg.ov.SMR)));
  const ngImportW = Math.max(0, demandW - fgLHV);
  const ngImportKg = ngImportW / ngUnitLHV;
  const ngImport = naturalGas(ngImportKg, reader(SMR_PARAMS, cfg.ov.SMR));
  const flareW = 0;
  const powerImport = power - chpPower;

  // ------------------------------------------------------------------ products
  const pr = reader(PRICE_PARAMS, cfg.econ);
  const products: ProductLine[] = [];
  const addP = (key: string, name: string, group: ProductLine["group"], s: Stream, priceKey: string) => {
    if (s.mass <= 1e-9) return;
    products.push({ key, name, group, tph: s.mass * 3.6, price: pr.raw(priceKey), value: s.mass * 3.6 * pr.raw(priceKey), stream: s });
  };
  // LPG gathering -> alkylation (C4 olefins + isobutane) -> butane blending to the gasoline vapour-pressure limit
  const lpgMix = add("LPG mix", cp.lpg, fccLpg, hcu.products.lpg, coker?.products.lpg, ccr.products.lpg, crk.products.propane, poly.pp.purge);
  const alky = alkylate(lpgMix, lpgMix, cfg.ov.LIGHT);
  reg(alky.unit);
  const lpgRest = lpgMix.clone("LPG after alkylation"); lpgRest.addFlows(alky.usedOle, -1); lpgRest.addFlows(alky.usedIC4, -1); lpgRest.validate("LPG");
  const ronFcc = 92 + 0.06 * ((cfg.ov.FCC?.ROT ?? 530) - 530); // FCC gasoline RON [A] (olefins not resolved by the cut model)
  const ronIsom = isom ? undefined : undefined;
  const gasParts = (but: Stream) => [
    { name: "C5/C6 isomerate", s: isom ? isom.isomerate : new Stream(), ron: isom ? undefined : undefined, boost: isom?.ronBoost ?? 0 },
    { name: "Reformate", s: refGas }, { name: "FCC gasoline (HDS)", s: add("FCC gasoline HDS", ghds.product, ghds.wildNaphtha), ron: ronFcc - 1.5 },
    { name: "Alkylate", s: alky.alky, ron: alky.ron },
    { name: "Heavy aromatics", s: aro.products.heavyAro }, { name: "HDT light naphtha", s: add("HDT wild naphtha", nht.wildNaphtha, kht.wildNaphtha, dhdt.wildNaphtha) },
    { name: "SM byproducts", s: poly.sm ? poly.sm.unit.outlets.smBz : new Stream() },
    { name: "Butanes (vapour-pressure blending)", s: but },
  ];
  void ronIsom;
  const butAll = new Stream("butanes", 313, 8e5); butAll.setD("nC4", lpgRest.dk("nC4")); butAll.setD("iC4", lpgRest.dk("iC4"));
  const specs = reader(SPEC_PARAMS, cfg.ov.SPECS);
  const tvpLimit = specs.raw("gasRVP") * 1000;
  const blendWith = (f: number) => { const b = butAll.clone("Butanes to gasoline"); b.scale(f); return b; };
  const tvpAt = (f: number) => { const pool = new Stream("tmp"); for (const x of gasParts(blendWith(f))) pool.addFlows(x.s); return tvp(pool); };
  let fBut = 0;
  try { if (butAll.mass > 0) fBut = tvpAt(1) <= tvpLimit ? 1 : tvpAt(0) >= tvpLimit ? 0 : brent((f) => tvpAt(f) - tvpLimit * 0.98, 0, 1, 1e-4); } catch { fBut = 0; }
  const butanes = blendWith(fBut);
  const lpgFinal = lpgRest.clone("LPG"); lpgFinal.addFlows(butanes, -1); lpgFinal.validate("LPG final");
  const lpgPool = simplePool("LPG", [{ name: "LPG (C3/C4 after alkylation and butane blending)", s: lpgFinal }]);
  const gp0 = gasParts(butanes);
  const gasPool = gasolinePool(gp0.map((x) => ({ name: x.name, s: x.s, ron: x.ron ?? ("boost" in x && x.boost ? blendRONx(x.s) + x.boost : undefined) })), cfg.ov.SPECS);
  const jet = jetPool([{ name: "KHT kerosene", s: kht.product }, { name: "HCU kerosene", s: hcu.products.kero }], cfg.ov.SPECS);
  const dsl = dieselPool([{ name: "DHDT diesel", s: dhdt.product }, { name: "HCU diesel", s: hcu.products.diesel }], cfg.ov.SPECS);
  const fo = fuelOilPool([{ name: "FCC slurry", s: fcc.products.slurry }, { name: "Pyrolysis fuel oil", s: crk.products.pfo }, { name: "VR (not coked)", s: vrFO }], cfg.ov.SPECS);
  addP("lpg", "LPG", "fuels", lpgPool.stream, "lpg");
  addP("gasoline", "Gasoline", "fuels", gasPool.stream, "gasoline");
  addP("jet", "Jet / kerosene", "fuels", jet.stream, "jet");
  addP("diesel", "Diesel (ULSD)", "fuels", dsl.stream, "diesel");
  addP("fuelOil", "Fuel oil", "fuels", fo.stream, "fuelOil");
  const cokeSale = coker ? (cokeToGas ? frac(coker.products.coke, 1 - cokeToGas.mass / coker.products.coke.mass, "Petroleum coke (sales)") : coker.products.coke) : null;
  if (coker && cokeSale) addP("coke", coker.anode.grade === "anode" ? "Petroleum coke (anode grade)" : "Petroleum coke (fuel grade)", "by-products", cokeSale, coker.anode.grade === "anode" ? "cokeAnode" : "cokeFuel");
  const sulphurS = Stream.of("Liquid sulphur", 413, 2e5, {}); sulphurS.m[0] = 0;
  addP("hdpe", "HDPE", "polymers", poly.pe.polymer, "hdpe");
  addP("pp", "Polypropylene", "polymers", poly.pp.polymer, "pp");
  if (poly.sm) { addP("gpps", "GPPS", "polymers", poly.sm.polymer, "gpps"); addP("styrene", "Styrene", "petrochemicals", poly.sm.unit.outlets.smOut, "styrene"); }
  addP("benzene", "Benzene", "petrochemicals", bzSale, "benzene");
  addP("toluene", "Toluene", "petrochemicals", aro.products.toluene, "toluene");
  addP("px", "Paraxylene", "petrochemicals", aro.products.px, "px");
  addP("mx", "Mixed xylenes", "petrochemicals", aro.products.mixedXylenesOut, "mx");
  addP("c4", "Crude C4", "petrochemicals", crk.products.crudeC4, "c4");
  const gasS = gasf?.acidS ?? 0; // kg/s S from gasifier acid gas, recovered (assumed same recovery route as the SRU)
  const sulphurTph = (sru.sulphur + gasS) * 3.6;
  products.push({ key: "sulphur", name: "Sulphur", group: "by-products", tph: sulphurTph, price: pr.raw("sulphur"), value: sulphurTph * pr.raw("sulphur"), stream: Stream.of("sulphur (as S)", 413, 2e5, {}) });

  // ------------------------------------------------------------------ emissions (CO2 by carbon balance)
  const co2 = (kgC: number) => (kgC / MW_ELEM.C) * comp("CO2").MW * 3.6; // t/h CO2
  const fgC = cOf(fg), ngC = cOf(ngImport);
  const burntFrac = fgLHV > 0 ? Math.min(1, demandW / fgLHV) : 1;
  const co2Rows = [
    { source: "Fired heaters + boilers (fuel gas)", tph: co2(fgC * burntFrac) },
    { source: "Gas-turbine CHP (surplus fuel gas)", tph: co2(fgC * (1 - burntFrac)) },
    { source: "SRU incinerator (acid-gas CO2)", tph: co2(cOf(sru.tailGasStack)) },
    { source: "Imported natural gas (fuel)", tph: co2(ngC) },
    { source: "FCC regenerator (coke burn)", tph: co2(cOf(fcc.products.flue)) },
    { source: "SMR (process + fuel)", tph: smr ? co2(cOf(smr.flue)) : 0 },
    { source: "Petcoke gasifier (hydrogen)", tph: gasf ? co2(cOf(gasf.co2)) : 0 },
    { source: "Cracker caustic wash (CO2)", tph: co2(cOf(crk.unit.outlets.spentCaustic)) },
  ];
  const co2Total = co2Rows.reduce((a, b) => a + b.tph, 0);
  const so2 = (sru.so2Stack + (sOf(fg) / MW_ELEM.S) * comp("SO2").MW + fcc.products.flue.dk("SO2")) * 3.6 * 24;
  const nox = ((demandW + (smr ? smr.unit.kpis.fired.value * 1e6 : 0)) * 3600 * 24 / 1e9) * 0.05 / 1000; // 0.05 kg/GJ [A] -> t/d

  // ------------------------------------------------------------------ plant-wide carbon and sulphur balance
  const prodC = products.reduce((a, p) => a + cOf(p.stream), 0);
  const otherC = cOf(sru.strippedWater);
  const carbonIn = cOf(crude) + (smr ? cOf(smr.ngFeed) + cOf(smr.ngFuel) : 0) + ngC;
  const carbonOut = prodC + (co2Total / 3.6) * (MW_ELEM.C / comp("CO2").MW) + otherC;
  // sulphur
  const sIn = sOf(crude);
  const sFates = [
    { name: "Liquid sulphur (SRU)", tph: sru.sulphur * 3.6 },
    ...(gasS > 0 ? [{ name: "Sulphur from gasifier acid gas", tph: gasS * 3.6 }] : []),
    { name: "In products", tph: products.reduce((a, p) => a + sOf(p.stream), 0) * 3.6 },
    { name: "SO2 to air (S)", tph: (so2 / 24) * (MW_ELEM.S / comp("SO2").MW) },
    { name: "Spent caustic / stripped water", tph: (sOf(crk.unit.outlets.spentCaustic) + sOf(sru.strippedWater)) * 3.6 },
  ];
  const sOut = sFates.reduce((a, b) => a + b.tph, 0) / 3.6;
  let worst = { id: "", rel: 0 };
  for (const u of allUnits) if (u.balance && u.balance.elementRel > worst.rel) worst = { id: u.id, rel: u.balance.elementRel };

  // ------------------------------------------------------------------ economics (illustrative)
  const revenue = products.reduce((a, p) => a + p.value, 0);
  const crudeCost = Object.entries(slate).reduce((a, [k, f]) => a + f * cfg.crudeRate * pr.raw(k), 0);
  const ngT = ngImportKg * 3.6 + (smr ? (smr.ngFeed.mass + smr.ngFuel.mass) * 3.6 : 0);
  const ngCost = ngT * pr.raw("ng");
  const powerCost = (powerImport / 1e6) * pr.raw("power");
  const co2Cost = co2Total * pr.raw("co2");
  // hydrogen shortfall: untreated diesel feed is downgraded from diesel to fuel-oil value (placeholder prices)
  const h2ShortfallPenalty = h2CutFeed * Math.max(0, pr.raw("diesel") - pr.raw("fuelOil"));
  const margin = revenue - crudeCost - ngCost - powerCost - co2Cost - h2ShortfallPenalty;
  const bblPerH = crude.liquidVolume60().V * 3600 / 0.158987294928;

  // ------------------------------------------------------------------ Sankey (t/h): crude -> units -> products
  const L: { source: string; target: string; value: number }[] = [];
  const link = (s: string, t: string, v: number) => { if (v > 1e-3) L.push({ source: s, target: t, value: v * 3.6 }); };
  link("Crude", "CDU/VDU", crude.mass);
  link("CDU/VDU", "Naphtha (NHT/CCR)", cp.hn.mass); link("CDU/VDU", "Light naphtha", cp.ln.mass); link("CDU/VDU", "Kero (KHT)", cp.kero.mass);
  link("CDU/VDU", "Gas oil (DHDT)", cp.diesel.mass + cp.ago.mass); link("CDU/VDU", "VGO (FCC)", vgoFeed.mass); link("CDU/VDU", "VGO (HCU)", hvgoHcu.mass);
  link("CDU/VDU", "Coker", vrCoker.mass); link("CDU/VDU", "Fuel oil", vrFO.mass); link("CDU/VDU", "LPG", cp.lpg.mass);
  link("Light naphtha", "Steam cracker", lnCrk.mass); link("Light naphtha", "Gasoline", lnGas.mass); link("LPG", "Gasoline", alky.alky.mass + butanes.mass);
  link("VGO (FCC)", "Gasoline", ghds.product.mass); link("VGO (FCC)", "LPG", fccLpg.mass); link("VGO (FCC)", "Polymers", fccC3.mass); link("VGO (FCC)", "Gas oil (DHDT)", fcc.products.lco.mass); link("VGO (FCC)", "Fuel oil", fcc.products.slurry.mass);
  link("VGO (HCU)", "Jet", hcu.products.kero.mass); link("VGO (HCU)", "Diesel", hcu.products.diesel.mass); link("VGO (HCU)", "Naphtha (NHT/CCR)", hcu.products.naphtha.mass); link("VGO (HCU)", "Steam cracker", hcu.products.ucoBleed.mass);
  if (coker) { link("Coker", "Coke", cokeSale?.mass ?? 0); if (cokeToGas) link("Coker", "Hydrogen (gasifier)", cokeToGas.mass); link("Coker", "Naphtha (NHT/CCR)", coker.products.naphtha.mass); link("Coker", "Gas oil (DHDT)", coker.products.lcgo.mass); link("Coker", "VGO (HCU)", coker.products.hcgo.mass); }
  link("Naphtha (NHT/CCR)", "Aromatics", refAro.mass); link("Naphtha (NHT/CCR)", "Gasoline", refGas.mass);
  link("Kero (KHT)", "Jet", kht.product.mass); link("Gas oil (DHDT)", "Diesel", dhdt.product.mass);
  link("Steam cracker", "Polymers", crk.products.ethylene.mass + crk.products.propylene.mass); link("Steam cracker", "Aromatics", pht.product.mass); link("Steam cracker", "Petrochemicals", crk.products.crudeC4.mass); link("Steam cracker", "Fuel oil", crk.products.pfo.mass);
  link("Aromatics", "Petrochemicals", aro.products.px.mass + bzSale.mass + aro.products.toluene.mass); link("Aromatics", "Polymers", bzSM.mass); link("Aromatics", "Gasoline", aro.products.heavyAro.mass);
  const nodes = Array.from(new Set(L.flatMap((l) => [l.source, l.target])));

  Object.assign(streams, { lpg: lpgPool.stream, gasoline: gasPool.stream, jet: jet.stream, diesel: dsl.stream, fuelOil: fo.stream, fuelGas: fg, ngImport, vr: cp.vr, ar: cdu.cdu.outlets.ar });
  return {
    config: cfg, units, streams,
    pools: { lpg: lpgPool, gasoline: gasPool, jet, diesel: dsl, fuelOil: fo },
    products,
    h2: {
      producers: [{ name: "CCR reformer", tph: ccrH2 * 3.6 }, { name: "Steam cracker", tph: crkH2 * 3.6 }, ...(gasf ? [{ name: "Petcoke gasifier", tph: gasf.h2kgps * 3.6 }] : []), { name: "SMR (sized to deficit)", tph: (smr?.h2kgps ?? 0) * 3.6 }, ...(h2Shortfall > 0 ? [{ name: "SHORTFALL (not available)", tph: h2Shortfall * 3.6 }] : [])],
      consumers: h2Cons.map((c) => ({ name: c.name, tph: c.kg * 3.6 })), smr: (smr?.h2kgps ?? 0) * 3.6, gasifier: gasH2 * 3.6, shortfall: h2Shortfall * 3.6,
    },
    fuel: { demandMW: demandW / 1e6, fuelGasMW: fgLHV / 1e6, ngImportMW: ngImportW / 1e6, ngImportTph: ngImportKg * 3.6, flareMW: flareW / 1e6, boilerMW: boilerMW / 1e6, chpFuelMW: chpFuel / 1e6, chpPowerMW: chpPower / 1e6 },
    utilities: { powerImportMW: powerImport / 1e6, powerMW: power / 1e6, steamHP: steamHP * 3.6, steamMP: steamMP * 3.6, steamLP: steamLP * 3.6, coolingMW: cooling / 1e6 },
    emissions: { co2: co2Rows, co2Total, so2tpd: so2, noxTpd: nox, co2PerTonneCrude: co2Total / cfg.crudeRate },
    balances: {
      carbon: { inTph: carbonIn * 3.6, outTph: carbonOut * 3.6, rel: Math.abs(carbonIn - carbonOut) / carbonIn, products: prodC * 3.6, co2: (co2Total) * (MW_ELEM.C / comp("CO2").MW) },
      sulphur: { inTph: sIn * 3.6, outTph: sOut * 3.6, rel: Math.abs(sIn - sOut) / sIn, fates: sFates },
      worstUnit: worst,
    },
    economics: { revenue, crudeCost, ngCost, powerCost, co2Cost, h2ShortfallPenalty, margin, marginPerBbl: margin / bblPerH, marginPerT: margin / cfg.crudeRate },
    sankey: { nodes, links: L },
    warnings, timings: T,
    details: { cdu, fcc, hcu, coker, ccr, cracker: crk, aro, poly, smr, gasifier: gasf, sru, hdt },
  };
}

export { CRUDES, COMPONENTS };
