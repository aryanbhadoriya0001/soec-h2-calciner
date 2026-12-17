/**
 * Calibration of the dynamic training plant from the steady-state engine.
 *
 * Every static gain used by the dynamic models below is obtained by finite differences of the
 * steady-state unit models (not typed in): e.g. dCIT/d(fouling) from runCduVdu with clean / design /
 * doubled fouling resistances, d(lift)/dCOT from a +5 K COT run, d ln S / dWABT from runHdt at WABT+5 K.
 * Time constants and dead times remain illustrative [A]; they are listed with the plant tags.
 */
import type { RefineryResult } from "../flowsheet/refinery";
import { runCduVdu, CDU_PARAMS, PREHEAT, RF_DESIGN, desalterEfficiency } from "../units/cdu";
import { runHdt } from "../units/hdt";
import { FCC_PARAMS } from "../units/fcc";
import { reader } from "../config/param";
import { tvp } from "../units/pools";
import { Stream } from "../stream/stream";
import type { UnitResult } from "../unitops/types";
import type { FccBase } from "./fccDyn";

const kv = (u: UnitResult, label: string) => {
  const k = Object.values(u.kpis).find((x) => x.label === label);
  if (!k) throw new Error(`calibration: KPI '${label}' missing in ${u.id}`);
  return k.value;
};

export interface DynCalibration {
  cdu: {
    F0: number; Tcrude: number; CIT0: number; COT0: number; Qabs0: number; fired0: number; eff0: number; cpEff: number;
    foulMult: number[]; foulCIT: number[]; lift0: number; liftPerK: number; ar0: number; arPerK: number; Ttop0: number;
    Tdrum0: number; Pdrum0: number; tvpT: number[]; tvpP: number[]; desT0: number; desEffMax: number; desTopt: number; desEff0: number; salt0: number; hcl0: number;
    vduPflash0: number; vgo0: number; vgoPerMmHg: number; distillate0: number;
  };
  fcc: FccBase;
  dhdt: { F0: number; WABT0: number; S0: number; dlnS_dT: number; dlnS_dlnGas: number; dlnS_dAct: number; dlnS_dPurity: number; h2: number; dTad0: number; purity0: number };
  h2: { producers: { name: string; kgps: number }[]; consumers: { name: string; kgps: number }[]; smr: number };
  steam: { processGen: number; users: number; boilers: number };
  tank: { gasoline: number };
  products: { name: string; kgps: number }[];
}

export function calibrateDynamics(r: RefineryResult): DynCalibration {
  const crude = r.streams.crude;
  const cfg = r.config;
  const base = r.details.cdu;
  const pc = reader(CDU_PARAMS, cfg.ov.CDU);
  const pf = reader(FCC_PARAMS, cfg.ov.FCC);
  // ---------------- CDU / VDU gains from the steady-state column model
  const scaleRf = (m: number) => ({ Rf: Object.fromEntries(PREHEAT.map((h) => [h.id, (RF_DESIGN[h.id] ?? 0) * m])) });
  const clean = runCduVdu(crude, cfg.ov.CDU, cfg.ov.VDU, scaleRf(0));
  const mid = runCduVdu(crude, cfg.ov.CDU, cfg.ov.VDU, scaleRf(3));
  const dirty = runCduVdu(crude, cfg.ov.CDU, cfg.ov.VDU, scaleRf(6));
  const cotUp = runCduVdu(crude, { ...(cfg.ov.CDU ?? {}), COT: pc.raw("COT") + 5 }, cfg.ov.VDU);
  const pv0 = (cfg.ov.VDU?.Pflash as number | undefined) ?? 35;
  const vacUp = runCduVdu(crude, cfg.ov.CDU, { ...(cfg.ov.VDU ?? {}), Pflash: pv0 + 15 });
  const c = base.cdu;
  const COT0 = kv(c, "Coil outlet temperature"), CIT0 = kv(c, "Furnace inlet temperature (CIT)");
  const Qabs0 = kv(c, "CDU furnace absorbed duty") * 1e6, fired0 = kv(c, "CDU furnace fired duty (LHV)") * 1e6;
  const F0 = crude.mass;
  const vgo = (x: ReturnType<typeof runCduVdu>) => kv(x.vdu, "LVGO yield") + kv(x.vdu, "HVGO yield");
  // overhead drum liquid (unstabilised naphtha) bubble-pressure table by Peng-Robinson
  const ovhd = new Stream("CDU overhead liquid", 318.15, 2e5);
  ovhd.addFlows(base.products.lpg).addFlows(base.products.ln).addFlows(base.products.hn);
  const tvpT = [25, 35, 45, 55, 65, 75], tvpP = tvpT.map((T) => tvp(ovhd, T + 273.15) / 1e5);
  const desT0 = kv(c, "Desalter temperature");
  // ---------------- DHDT sensitivities from the hydrotreater kinetic model
  const dh = r.details.hdt.DHDT;
  const feed = dh.unit.inlets.feed;
  const ovD = cfg.ov.DHDT ?? {};
  const Sof = (ov: Record<string, number>) => runHdt("DHDT", "DHDT", feed, { ...ovD, ...ov }).product.sulphurPpm;
  const S0 = dh.product.sulphurPpm;
  const W0 = kv(dh.unit, "WABT"), gas0 = (ovD.gasOil as number | undefined) ?? 350, pur0 = (ovD.purity as number | undefined) ?? 88;
  const dlnS_dT = (Math.log(Sof({ WABT: W0 + 5 })) - Math.log(S0)) / 5;
  const dlnS_dlnGas = (Math.log(Sof({ gasOil: gas0 * 0.8 })) - Math.log(S0)) / Math.log(0.8);
  const dlnS_dAct = (Math.log(Sof({ activity: 80 })) - Math.log(S0)) / -0.2;
  const dlnS_dPurity = (Math.log(Sof({ purity: pur0 - 8 })) - Math.log(S0)) / -8;
  // ---------------- FCC base point
  const fu = r.details.fcc.unit;
  const feedF = fu.inlets.feed;
  const ccr = feedF.ccr.reduce((a, b) => a + b, 0) / Math.max(1e-12, feedF.mass);
  const fcc: FccBase = {
    F: kv(fu, "Feed rate") / 3.6, Tfeed: pf.si("Tfeed"), ROT: kv(fu, "Riser outlet temperature") + 273.15, Treg: kv(fu, "Regenerator dense-bed temperature") + 273.15,
    G: (kv(fu, "Catalyst circulation") * 1000) / 60, cokeYield: kv(fu, "Coke") / 100, air: kv(fu, "Regenerator air") / 3.6,
    dHcr: kv(fu, "Heat of cracking (from formation enthalpies)"), conv: kv(fu, "Conversion (100 - LCO - slurry)") / 100, Tair: pf.si("Tair"), ccrCoke: ccr * pf.si("ccrToCoke"),
  };
  // ---------------- networks
  const hpGen = Math.max(0, -r.utilities.steamHP) / 3.6, users = (Math.max(0, r.utilities.steamMP) + Math.max(0, r.utilities.steamLP)) / 3.6;
  return {
    cdu: {
      F0, Tcrude: pc.raw("Tcrude"), CIT0, COT0, Qabs0, fired0, eff0: pc.raw("heaterEff"), cpEff: Qabs0 / (F0 * (COT0 - CIT0)),
      foulMult: [0, 1, 3, 6], foulCIT: [kv(clean.cdu, "Furnace inlet temperature (CIT)"), CIT0, kv(mid.cdu, "Furnace inlet temperature (CIT)"), kv(dirty.cdu, "Furnace inlet temperature (CIT)")],
      lift0: kv(c, "Flash-zone vaporisation"), liftPerK: (kv(cotUp.cdu, "Flash-zone vaporisation") - kv(c, "Flash-zone vaporisation")) / 5,
      ar0: kv(c, "Atmospheric residue yield"), arPerK: (kv(cotUp.cdu, "Atmospheric residue yield") - kv(c, "Atmospheric residue yield")) / 5,
      Ttop0: kv(c, "Top temperature"), Tdrum0: pc.raw("Tdrum"), Pdrum0: pc.raw("Pdrum"), tvpT, tvpP,
      desT0, desEffMax: pc.raw("desaltEffMax"), desTopt: pc.raw("desaltTopt"), desEff0: desalterEfficiency(desT0, pc.raw("desaltEffMax"), pc.raw("desaltTopt")),
      salt0: kv(c, "Desalted crude salt"), hcl0: kv(c, "HCl in overhead water (indicator)"),
      vduPflash0: pv0, vgo0: vgo(base), vgoPerMmHg: (vgo(vacUp) - vgo(base)) / 15,
      distillate0: base.products.ln.mass + base.products.hn.mass + base.products.lpg.mass,
    },
    fcc,
    dhdt: { F0: feed.mass, WABT0: W0, S0, dlnS_dT, dlnS_dlnGas, dlnS_dAct, dlnS_dPurity, h2: dh.h2Makeup, dTad0: kv(dh.unit, "Adiabatic temperature rise (total)"), purity0: pur0 },
    h2: {
      producers: r.h2.producers.filter((p) => !p.name.startsWith("SMR") && !p.name.startsWith("SHORTFALL")).map((p) => ({ name: p.name, kgps: p.tph / 3.6 })),
      consumers: r.h2.consumers.map((p) => ({ name: p.name, kgps: p.tph / 3.6 })), smr: r.h2.smr / 3.6,
    },
    steam: { processGen: hpGen, users, boilers: Math.max(5, users - hpGen) },
    tank: { gasoline: r.pools.gasoline.stream.mass },
    products: r.products.map((p) => ({ name: p.name, kgps: p.tph / 3.6 })),
  };
}
