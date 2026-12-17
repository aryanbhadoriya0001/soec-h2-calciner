/**
 * Sulphur management: amine treating, sour water stripping, Claus sulphur recovery, tail-gas treating, incinerator.
 *
 * Amine (MDEA, lumped): H2S removed to a treated-gas specification; the rich/lean loading difference fixes the
 * solvent circulation and the regenerator steam (ratios [A], typical public ranges).
 * Sour water stripper: H2S and NH3 stripped with fixed recoveries [A]; steam per m3 of water [A].
 * Claus: the burner oxidises all NH3 and hydrocarbons, and one third of the H2S (air controlled to the tail-gas
 * H2S:SO2 = 2:1 ratio). The thermal stage and each catalytic converter are at CHEMICAL EQUILIBRIUM from the
 * component database:
 *   thermal (high T, sulphur vapour as S2):        2 H2S + SO2 <=> 3/2 S2 + 2 H2O
 *   catalytic (lower T, sulphur vapour as S8):     2 H2S + SO2 <=> 3/8 S8 + 2 H2O
 * Sulphur is condensed after every stage (complete condensation, no fog losses [A]). The famous behaviour
 * that conversion RISES as the converter temperature FALLS (exothermic) appears without any fitted number.
 * Tail-gas unit (hydrogenation + amine): recovers a fraction of the remaining sulphur as H2S, recycled to the
 * Claus inlet (recycle converged by successive substitution). Incinerator: everything left becomes SO2.
 */
import { Stream } from "../stream/stream";
import { COMPONENTS, comp, gApparent } from "../thermo/db";
import { R, MW_ELEM } from "../core/constants";
import { brent } from "../core/numerics";
import { SimWarning } from "../core/errors";
import { P, ParamSet, Overrides, reader } from "../config/param";
import { kpi, unitResult } from "./common";
import type { UnitResult } from "../unitops/types";

export const SULPHUR_PARAMS: ParamSet = {
  h2sSpec: P(100, "ppm", "A", "Treated fuel gas H2S (mol ppm) after amine absorber", 5, 1000),
  richLoad: P(0.45, "mol/mol", "A", "Rich amine loading (mol H2S per mol MDEA)", 0.2, 0.6),
  leanLoad: P(0.01, "mol/mol", "A", "Lean amine loading", 0.001, 0.05),
  amineWt: P(45, "wt%", "A", "MDEA concentration", 30, 50),
  regenSteam: P(110, "kg/m3", "A", "Regenerator steam per m3 of rich amine", 60, 200),
  swsH2S: P(99.5, "%", "A", "Sour water stripper H2S recovery", 90, 99.99),
  swsNH3: P(98, "%", "A", "Sour water stripper NH3 recovery", 80, 99.9),
  swsSteam: P(120, "kg/m3", "A", "Stripping steam per m3 of sour water", 60, 200),
  Tfurnace: P(1150, "C", "A", "Claus reaction furnace temperature", 950, 1400),
  Tc1: P(320, "C", "A", "Converter 1 outlet (COS/CS2 hydrolysis needs a hot first bed)", 250, 360),
  Tc2: P(240, "C", "A", "Converter 2 outlet", 200, 300),
  Tc3: P(215, "C", "A", "Converter 3 outlet (0 = only two converters)", 0, 260),
  tgu: P(98.5, "%", "A", "Tail-gas unit sulphur capture (recycled to Claus)", 0, 99.9),
};

const MS = MW_ELEM.S;
const lnK = (rx: Record<string, number>, T: number) => -Object.entries(rx).reduce((a, [id, nu]) => a + nu * gApparent(comp(id), T), 0) / (R * T);
const kmol = (s: Stream, id: string) => s.dk(id) / comp(id).MW;
const totalKmol = (s: Stream) => { let n = 0; for (let j = 0; j < COMPONENTS.length; j++) n += s.d[j] / COMPONENTS[j].MW; return n; };

/** Claus equilibrium stage: returns kmol/s of sulphur atoms formed (sulphur vapour species sx = S2 or S8). */
function clausStage(g: Stream, T: number, sx: "S2" | "S8"): number {
  const nx = sx === "S2" ? 2 : 8;
  const K = Math.exp(lnK({ [sx]: 3 / nx, H2O: 2, H2S: -2, SO2: -1 }, T)); // 1 bar standard state
  const h2s = kmol(g, "H2S"), so2 = kmol(g, "SO2"), h2o = kmol(g, "H2O"), nt = totalKmol(g);
  const Pbar = g.P / 1e5;
  if (h2s <= 0 || so2 <= 0) return 0;
  const xmax = Math.min(h2s / 2, so2) * (1 - 1e-12);
  // extent x: 2x H2S + x SO2 -> (3x/nx) Sx + 2x H2O; total moles change by (3/nx - 1) x
  const f = (x: number) => {
    const n = nt + (3 / nx - 1) * x;
    const yS = (3 * x) / nx / n, yW = (h2o + 2 * x) / n, yH = (h2s - 2 * x) / n, yO = (so2 - x) / n;
    return (3 / nx) * Math.log(Math.max(1e-300, yS)) + 2 * Math.log(yW) - 2 * Math.log(yH) - Math.log(yO) + (3 / nx - 2 - 1 + 2) * Math.log(Pbar) - Math.log(K);
  };
  const x = brent(f, 1e-14 * xmax + 1e-30, xmax, 1e-16);
  g.addD("H2S", -2 * x * comp("H2S").MW); g.addD("SO2", -x * comp("SO2").MW); g.addD("H2O", 2 * x * comp("H2O").MW);
  return 3 * x; // kmol S atoms (condensed afterwards)
}

export interface SulphurResult {
  unit: UnitResult; co2Stack: number;
  sweetFuelGas: Stream; sulphur: number; so2Stack: number; strippedWater: Stream; tailGasStack: Stream;
  recovery: number; clausRecovery: number; stageConv: { stage: string; T: number; conv: number }[];
  amineCirc: number; acidGasS: number;
}

export function runSulphur(sourGases: Stream[], sourWaters: Stream[], ov?: Overrides): SulphurResult {
  const p = reader(SULPHUR_PARAMS, ov);
  const warnings: SimWarning[] = [];
  // ---- amine absorber on the combined sour fuel gas
  const sour = new Stream("sour fuel gas", 313.15, 8e5);
  for (const g of sourGases) sour.addFlows(g);
  const spec = p.si("h2sSpec");
  const sweet = sour.clone("Sweet fuel gas"); sweet.setD("H2S", 0);
  const nSweet = totalKmol(sweet);
  const h2sLeft = Math.min(kmol(sour, "H2S"), (spec * nSweet) / (1 - spec));
  sweet.setD("H2S", h2sLeft * comp("H2S").MW);
  const acid = new Stream("amine acid gas", 323.15, 1.8e5);
  acid.setD("H2S", sour.dk("H2S") - sweet.dk("H2S"));
  // CO2 co-absorption [A] 20 % (MDEA is H2S-selective) and hydrocarbon carry-over 0.5 % of C2-C3 [A]
  const co2abs = 0.2 * sour.dk("CO2"); acid.setD("CO2", co2abs); sweet.addD("CO2", -co2abs);
  for (const id of ["CH4", "C2H6", "C3H8"]) { const v = 0.005 * sour.dk(id); acid.addD(id, v); sweet.addD(id, -v); }
  const h2sMolRem = kmol(acid, "H2S") * 1000; // mol/s
  const mdeaMol = h2sMolRem / (p.raw("richLoad") - p.raw("leanLoad"));
  const solnKg = (mdeaMol * 0.11915) / p.si("amineWt"); // MDEA 119.15 g/mol
  const amineCirc = solnKg / 1030; // m3/s (solution ~1030 kg/m3)
  const amineSteam = amineCirc * p.raw("regenSteam");
  // ---- sour water stripper
  const sw = new Stream("sour water", 313.15, 3e5);
  for (const w of sourWaters) sw.addFlows(w);
  const swsGas = new Stream("SWS gas", 363.15, 1.8e5);
  const rH = p.si("swsH2S"), rN = p.si("swsNH3");
  swsGas.setD("H2S", sw.dk("H2S") * rH); swsGas.setD("NH3", sw.dk("NH3") * rN);
  const stripped = sw.clone("Stripped sour water"); stripped.addD("H2S", -swsGas.dk("H2S")); stripped.addD("NH3", -swsGas.dk("NH3"));
  const swsSteam = (sw.dk("H2O") / 1000) * p.raw("swsSteam");
  // ---- Claus with tail-gas recycle
  const sIn = (acid.elements().S + swsGas.elements().S);
  let recyc = new Stream("TGU recycle H2S", 313.15, 1.8e5);
  let res = null as null | ReturnType<typeof claus>;
  for (let it = 0; it < 40; it++) {
    const feed = new Stream("Claus feed", 323.15, 1.7e5); feed.addFlows(acid).addFlows(swsGas).addFlows(recyc);
    res = claus(feed, p);
    const newRec = new Stream("TGU recycle H2S", 313.15, 1.8e5);
    const sTail = res.tail.elements().S;
    newRec.setD("H2S", (p.si("tgu") * sTail / MS) * comp("H2S").MW);
    const d = Math.abs(newRec.dk("H2S") - recyc.dk("H2S"));
    recyc = newRec;
    if (d < 1e-12 * Math.max(1e-9, sIn)) break;
  }
  const r = res!;
  // tail gas after TGU: captured sulphur leaves as H2S (recycled); the rest goes to the incinerator -> SO2
  const sTail = r.tail.elements().S;
  const sToStack = sTail * (1 - p.si("tgu"));
  const stack = new Stream("Incinerator stack (SRU)", 573.15, 1.02e5);
  stack.setD("SO2", (sToStack / MS) * comp("SO2").MW);
  // Combustion side, closed by elements: every H leaves as H2O, C as CO2, N as N2 and the
  // unrecovered S as SO2 (incinerator). Air supplies the O2 with 10 % excess [A].
  const gasIn = new Stream("acid + SWS gas", 323.15, 1.7e5); gasIn.addFlows(acid).addFlows(swsGas);
  const e = gasIn.elements();
  const nC = (e.C ?? 0) / MW_ELEM.C, nH = (e.H ?? 0) / MW_ELEM.H, nN = (e.N ?? 0) / MW_ELEM.N, nOin = (e.O ?? 0) / MW_ELEM.O;
  const nSO2 = sToStack / MS;
  const o2Need = Math.max(0, (2 * nC + nH / 2 + 2 * nSO2 - nOin) / 2); // kmol/s O2
  const air = new Stream("Combustion air (SRU + incinerator)", 298.15, 1.3e5);
  air.setD("O2", 1.1 * o2Need * comp("O2").MW); air.setD("N2", 1.1 * o2Need * (79 / 21) * comp("N2").MW);
  stack.setD("SO2", nSO2 * comp("SO2").MW);
  stack.setD("CO2", nC * comp("CO2").MW);
  stack.setD("H2O", (nH / 2) * comp("H2O").MW);
  stack.setD("O2", 0.1 * o2Need * comp("O2").MW);
  stack.setD("N2", air.dk("N2") + (nN / 2) * comp("N2").MW);
  const sulphur = r.sulphurKg; // kg/s liquid sulphur
  const sulphurStream = new Stream("Liquid sulphur", 413.15, 1.5e5); sulphurStream.setD("S8", sulphur);
  const recovery = sulphur / Math.max(1e-12, sIn);
  if (recovery < 0.995 && sIn > 0) warnings.push({ where: "U-540", severity: "info", message: `Overall sulphur recovery ${(100 * recovery).toFixed(2)} %` });
  // ---- unit closure on the S balance (other species of the combustion side are bookkept in the SRU flue)
  const sOut = sulphur + sToStack;
  const kpis = {
    acid: kpi("Acid gas H2S to SRU", (acid.dk("H2S") + swsGas.dk("H2S")) * 3.6, "t/h", 2),
    sulphur: kpi("Liquid sulphur production", sulphur * 3.6 * 24, "t/d", 1),
    clausRec: kpi("Claus recovery (before TGU)", 100 * r.clausRecovery, "%", 2),
    recovery: kpi("Overall sulphur recovery", 100 * recovery, "%", 3),
    so2: kpi("SO2 to stack", (stack.dk("SO2") * 3.6 * 24), "t/d", 2),
    amine: kpi("Amine circulation", amineCirc * 3600, "m3/h", 0),
    amineSteam: kpi("Amine regenerator steam", amineSteam * 3.6, "t/h", 1),
    swsSteam: kpi("SWS steam", swsSteam * 3.6, "t/h", 1),
    fgH2S: kpi("Treated fuel gas H2S", 1e6 * (kmol(sweet, "H2S") / Math.max(1e-12, totalKmol(sweet))), "ppmv", 0),
    nh3: kpi("NH3 destroyed in Claus burner", swsGas.dk("NH3") * 3.6, "t/h", 2),
  };
  const sClose = Math.abs(sIn - sOut) / Math.max(1e-12, sIn);
  const unit = unitResult({
    id: "U-540", name: "Amine / SWS / Claus SRU / TGU",
    inlets: { sour, sw, air }, outlets: { sweet, stripped, sulphur: sulphurStream, stack },
    kpis, warnings,
    utilities: { steamLP: amineSteam + swsSteam, steamMP: 0, power: 30 * amineCirc * 1000, steamHP: -r.steamRaised },
    model: { name: "Claus equilibrium (S2 thermal, S8 catalytic) from DB dG; amine/SWS ratios", status: "code-verified", basis: "Equilibrium from component DB; amine and stripper ratios [A] (R-GPSA)" },
    profiles: { stages: r.stageConv },
  });
  if (sClose > 1e-8) warnings.push({ where: "U-540", severity: "warning", message: `Claus/TGU recycle sulphur closure ${sClose.toExponential(1)}` });
  return { unit, co2Stack: stack.dk("CO2"), sweetFuelGas: sweet, sulphur, so2Stack: stack.dk("SO2"), strippedWater: stripped, tailGasStack: stack, recovery, clausRecovery: r.clausRecovery, stageConv: r.stageConv, amineCirc, acidGasS: sIn };
}

function claus(feed: Stream, p: ReturnType<typeof reader>) {
  // burner: NH3 -> N2 + H2O ; hydrocarbons -> CO2 + H2O ; 1/3 of H2S -> SO2 + H2O (air trimmed for 2:1)
  const g = feed.clone("Claus furnace gas"); g.P = 1.6e5;
  let o2 = 0;
  const nh3 = kmol(g, "NH3"); g.setD("NH3", 0); g.addD("N2", (nh3 / 2) * comp("N2").MW); g.addD("H2O", 1.5 * nh3 * comp("H2O").MW); o2 += 0.75 * nh3;
  for (const id of ["CH4", "C2H6", "C3H8"]) {
    const c = comp(id), n = kmol(g, id); if (n <= 0) continue;
    const nC = c.atoms.C, nH = c.atoms.H;
    g.setD(id, 0); g.addD("CO2", n * nC * comp("CO2").MW); g.addD("H2O", (n * nH / 2) * comp("H2O").MW); o2 += n * (nC + nH / 4);
  }
  const h2s = kmol(g, "H2S"); const burn = h2s / 3;
  g.addD("H2S", -burn * comp("H2S").MW); g.addD("SO2", burn * comp("SO2").MW); g.addD("H2O", burn * comp("H2O").MW); o2 += 1.5 * burn;
  const airN2 = (o2 / 0.2095) * 0.7808, airAr = (o2 / 0.2095) * 0.0093;
  g.addD("N2", airN2 * comp("N2").MW); g.addD("Ar", airAr * comp("Ar").MW);
  const sIn = feed.elements().S / MS; // kmol S
  const stages: { stage: string; T: number; conv: number }[] = [];
  let sCond = 0;
  const sFurn = clausStage(g, p.si("Tfurnace"), "S2"); sCond += sFurn;
  stages.push({ stage: "Thermal stage", T: p.raw("Tfurnace"), conv: sCond / sIn });
  const Ts = [p.raw("Tc1"), p.raw("Tc2"), p.raw("Tc3")].filter((t) => t > 0);
  Ts.forEach((T, k) => { sCond += clausStage(g, T + 273.15, "S8"); stages.push({ stage: `Converter ${k + 1}`, T, conv: sCond / sIn }); });
  // waste-heat boiler raises steam [A]: ~ 1.2 t steam per t sulphur
  const sulphurKg = sCond * MS;
  return { tail: g, sulphurKg, clausRecovery: sCond / sIn, stageConv: stages, steamRaised: 1.2 * sulphurKg };
}
