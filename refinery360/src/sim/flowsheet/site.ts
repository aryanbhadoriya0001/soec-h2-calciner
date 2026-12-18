/**
 * Multi-refinery site model by modular scaling.
 *   Each refinery block is represented by the training flowsheet at a reference train size (crudeRate_ref) with the
 *   block's own configuration; extensive results are multiplied by k = capacity_bpd / train_bpd ("equivalent trains").
 *   Intensive results (yields, product qualities, specific energy, CO2 per tonne) are those of the train.
 *   Equation: Q_site = sum_b k_b * Q_train,b ; k_b = C_b / V_b, V_b = crude standard-volume rate of the train (bbl/d).
 * This is the CLAUDE.md "n modules gives n times flows" assumption: it ignores economies of scale and unit-size limits.
 */
import { runRefinery, RefineryConfig, RefineryResult, DEFAULT_CONFIG } from "./refinery";

export interface SiteBlock { id: string; name: string; capacityKbpd: number; capacityBasis: string; config: Partial<RefineryConfig>; assumptions: string[] }
export interface SiteCase { id: string; name: string; disclaimer: string; blocks: SiteBlock[]; hoursPerYear: number }

/** Hydrotreating / reforming severity raised so that a heavier, sourer slate still meets the product specifications [A]. */
const HEAVY_SLATE_OV = { DHDT: { LHSV: 0.65 }, VGOHT: { LHSV: 0.7, WABT: 395 }, CCR: { WAIT: 522 } };

const route = (o: Partial<RefineryConfig["route"]>) => ({ ...DEFAULT_CONFIG.route, ...o });

export const JAMNAGAR_CASE: SiteCase = {
  id: "jamnagar", name: "Jamnagar-type complex (public-data case)", hoursPerYear: 8400,
  disclaimer: "Independent educational approximation built from published nameplate information only. Not affiliated with or endorsed by the owner; contains no operating, design or confidential data. All process numbers are outputs of a generic training model and must not be read as the actual performance of the real site.",
  blocks: [
    {
      id: "R1", name: "Refinery 1 (domestic, commissioned 1999)", capacityKbpd: 660, capacityBasis: "Public: ~660 kbbl/d (Wikipedia)",
      config: { slate: { LSW: 0.15, MSO: 0.5, HSO: 0.35 }, route: route({ vrToCoker: 1, hvgoToHcu: 0.3, lnToCracker: 0.4, reformateToAro: 0.9 }), h2Source: "gasification", ov: HEAVY_SLATE_OV },
      assumptions: ["Slate 15/50/35 light-sweet/medium-sour/heavy-sour [A]", "All vacuum residue to delayed coking [A]", "30 % of heavy VGO to hydrocracking [A, not confirmed]", "90 % of reformate to aromatics (paraxylene focus) [A]", "Hydrogen make-up from petcoke gasification (public: syngas used for refinery hydrogen), SMR as back-up", "Higher hydrotreating / reforming severity for the sour slate: DHDT LHSV 0.65 1/h, VGO-HT LHSV 0.7 1/h at 395 C, reformer 522 C [A]"],
    },
    {
      id: "R2", name: "Refinery 2 (export-oriented SEZ, commissioned 2008)", capacityKbpd: 740, capacityBasis: "Derived: 1 400 (public total) - 660; initial design 580 kbbl/d",
      config: { slate: { LSW: 0.1, MSO: 0.45, HSO: 0.45 }, route: route({ vrToCoker: 1, hvgoToHcu: 0.25, lnToCracker: 0.4, reformateToAro: 0.9 }), h2Source: "gasification", ov: HEAVY_SLATE_OV },
      assumptions: ["Heavier slate 10/45/45 [A] (public: heavy-crude positioning)", "All vacuum residue to delayed coking [A]", "25 % of heavy VGO to hydrocracking [A, not confirmed]", "90 % of reformate to aromatics [A]", "Hydrogen make-up from petcoke gasification, SMR as back-up", "Same raised hydrotreating / reforming severity as refinery 1 [A]"],
    },
  ],
};

const bpd = (r: RefineryResult) => (r.economics.marginPerBbl !== 0 ? (r.economics.margin / r.economics.marginPerBbl) * 24 : NaN);
const kbpdOf = (r: RefineryResult, unit: string, inlet = "feed") => { const s = r.units[unit]?.inlets[inlet]; return s ? (s.liquidVolume60().V * 86400) / 0.158987294928 / 1000 : 0; };

export function runSite(c: SiteCase = JAMNAGAR_CASE, trainRate = 1500) {
  const blocks = c.blocks.map((b) => {
    const cfg: RefineryConfig = { ...DEFAULT_CONFIG, ...b.config, crudeRate: trainRate, route: { ...DEFAULT_CONFIG.route, ...(b.config.route ?? {}) }, ov: { ...DEFAULT_CONFIG.ov, ...(b.config.ov ?? {}) } };
    const r = runRefinery(cfg);
    const trainKbpd = bpd(r) / 1000;
    return { id: b.id, name: b.name, capacityKbpd: b.capacityKbpd, trainKbpd, k: b.capacityKbpd / trainKbpd, result: r, config: cfg };
  });
  const H = c.hoursPerYear;
  const sum = (f: (r: RefineryResult) => number) => blocks.reduce((a, b) => a + b.k * f(b.result), 0);
  const prodKeys = [...new Set(blocks.flatMap((b) => b.result.products.map((p) => p.key)))];
  const products = prodKeys.map((key) => {
    const p = blocks.map((b) => b.result.products.find((x) => x.key === key)).find(Boolean)!;
    const tph = sum((r) => r.products.find((x) => x.key === key)?.tph ?? 0);
    return { key, name: p.name, group: p.group, tph, mtpa: (tph * H) / 1e6 };
  });
  const ethylene = sum((r) => r.details.cracker.products.ethylene.mass * 3.6);
  const totals = {
    crudeTph: sum((r) => r.config.crudeRate), crudeKbpd: blocks.reduce((a, b) => a + b.capacityKbpd, 0), crudeMtpa: (sum((r) => r.config.crudeRate) * H) / 1e6,
    co2Tph: sum((r) => r.emissions.co2Total), co2Mtpa: (sum((r) => r.emissions.co2Total) * H) / 1e6, so2tpd: sum((r) => r.emissions.so2tpd),
    h2Tph: sum((r) => r.h2.consumers.reduce((a, c) => a + c.tph, 0)), h2GasifierTph: sum((r) => r.h2.gasifier), h2SmrTph: sum((r) => r.h2.smr),
    fuelMW: sum((r) => r.fuel.demandMW), powerImportMW: sum((r) => r.utilities.powerImportMW), marginUSDh: sum((r) => r.economics.margin),
    ethyleneMtpa: (ethylene * H) / 1e6,
  };
  // model vs public nameplate (only where a public number exists)
  const prod = (k: string) => products.find((p) => p.key === k)?.mtpa ?? 0;
  const r2 = blocks.find((b) => b.id === "R2")!;
  const compare = [
    { item: "Crude capacity", unit: "kbbl/d", model: totals.crudeKbpd, public: 1400, note: "model input (sum of blocks)" },
    { item: "Paraxylene", unit: "Mt/y", model: prod("px"), public: 4.6, note: "public nameplate capacity" },
    { item: "Benzene (sales + to styrene)", unit: "Mt/y", model: sum((r) => r.details.aro.products.benzene.mass * 3.6) * H / 1e6, public: 1.4, note: "public nameplate capacity" },
    { item: "Ethylene (cracker)", unit: "Mt/y", model: totals.ethyleneMtpa, public: 1.7, note: "public ROGC capacity; model cracker feed differs (naphtha + LPG, not only off-gas)" },
    { item: "Polypropylene", unit: "Mt/y", model: prod("pp"), public: 0.9, note: "public: 900 kt/y for the 2nd refinery's PP plant only (2007 design)" },
    { item: "FCC feed, refinery 2", unit: "kbbl/d", model: kbpdOf(r2.result, "FCC") * r2.k, public: 200, note: "2007 design figure" },
    { item: "Coker feed, refinery 2", unit: "kbbl/d", model: kbpdOf(r2.result, "U-400") * r2.k, public: 160, note: "2007 design figure" },
  ].map((x) => ({ ...x, ratio: x.public ? x.model / x.public : NaN }));
  return { case: { id: c.id, name: c.name, disclaimer: c.disclaimer, hoursPerYear: H }, blocks, products, totals, compare };
}
