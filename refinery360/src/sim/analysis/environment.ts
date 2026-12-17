/**
 * Environmental performance (screening level). NOT a regulatory compliance calculation.
 *
 * CO2, SO2: from the flowsheet's carbon and sulphur balances (refinery.ts).
 * NOx: generic fuel-based factor (refinery.ts, 0.05 kg/GJ [A]).
 * Water: cooling-tower make-up from evaporation E = f_evap * Q / h_fg (f_evap ~ 0.85, rest sensible loss) and
 *   blowdown B = E/(N-1) for N cycles of concentration; boiler make-up = steam not returned as condensate
 *   plus blowdown; desalter wash water; process sour water.
 * Wastewater: desalter brine + stripped sour water (not re-used) + cooling-tower blowdown + boiler blowdown.
 * Sources: material/energy balance identities; generic factors are tagged [A] and editable.
 */
import { RefineryResult } from "../flowsheet/refinery";
import { P, reader } from "../config/param";

export const ENV_PARAMS = {
  hfg: P(2.40, "MJ/kg", "L", "Latent heat of water at cooling-tower conditions"),
  fEvap: P(0.85, "-", "A", "Fraction of tower duty removed by evaporation", 0.6, 1),
  cycles: P(5, "-", "A", "Cooling-tower cycles of concentration", 2, 10),
  condReturn: P(0.6, "-", "A", "Fraction of steam returned as condensate", 0, 0.95),
  boilerBlowdown: P(0.03, "-", "A", "Boiler blowdown fraction of steam", 0, 0.1),
  sourWaterReuse: P(0.5, "-", "A", "Fraction of stripped sour water re-used as desalter wash", 0, 0.9),
  waterPerCapita: P(0.15, "m3/d", "A", "Comparison basis only: daily household water use per person"),
};

export function environmentSummary(r: RefineryResult) {
  const p = reader(ENV_PARAMS);
  const cdu = r.details.cdu;
  const coolingMW = r.utilities.coolingMW;
  const evap = (p.si("fEvap") * coolingMW * 1e6) / (p.raw("hfg") * 1e6); // kg/s
  const ctBlow = evap / (p.raw("cycles") - 1);
  const steamTph = r.utilities.steamHP + r.utilities.steamMP + r.utilities.steamLP;
  const steamKg = steamTph / 3.6;
  const boilerBlow = steamKg * p.raw("boilerBlowdown");
  const boilerMakeup = steamKg * (1 - p.raw("condReturn")) + boilerBlow;
  const wash = cdu.cdu.inlets.washWater.mass;
  const strippedW = r.details.sru.strippedWater.mass;
  const reuse = Math.min(wash, strippedW * p.raw("sourWaterReuse"));
  const brine = cdu.cdu.outlets.brine.mass;
  const intake = evap + ctBlow + boilerMakeup + wash - reuse; // kg/s fresh water
  const wastewater = brine + (strippedW - reuse) + ctBlow + boilerBlow;
  const crudeKg = r.config.crudeRate / 3.6;
  const tph = (x: number) => x * 3.6;
  const sru = r.details.sru;
  const sIn = r.balances.sulphur.inTph;
  const sRecovered = sru.sulphur * 3.6;
  return {
    disclaimer: "Screening-level estimates from a conceptual model with generic factors. Not a permit, inventory or compliance calculation.",
    air: {
      co2: r.emissions.co2, co2Total: r.emissions.co2Total, co2PerT: r.emissions.co2PerTonneCrude,
      so2tpd: r.emissions.so2tpd, noxTpd: r.emissions.noxTpd,
      sulphurRecoveryPct: 100 * sRecovered / Math.max(1e-9, sRecovered + (r.emissions.so2tpd / 24) * (32.06 / 64.06)),
      sulphurToProductsPct: 100 * (r.balances.sulphur.fates.find((f) => f.name === "In products")?.tph ?? 0) / sIn,
      flareMW: r.fuel.flareMW,
    },
    water: {
      rows: [
        { item: "Cooling-tower evaporation", tph: tph(evap), basis: "f_evap * Q_cooling / h_fg" },
        { item: "Cooling-tower blowdown", tph: tph(ctBlow), basis: "E / (N - 1)" },
        { item: "Boiler make-up", tph: tph(boilerMakeup), basis: "steam * (1 - condensate return) + blowdown" },
        { item: "Desalter wash water (net of re-used stripped water)", tph: tph(wash - reuse), basis: "CDU model" },
      ],
      intakeTph: tph(intake), intakePerTCrude: intake / crudeKg,
      wastewaterTph: tph(wastewater), wastewaterRows: [
        { item: "Desalter brine", tph: tph(brine) }, { item: "Stripped sour water (not re-used)", tph: tph(strippedW - reuse) },
        { item: "Cooling-tower blowdown", tph: tph(ctBlow) }, { item: "Boiler blowdown", tph: tph(boilerBlow) },
      ],
      equivalentPeople: (tph(intake) * 24) / p.raw("waterPerCapita"),
    },
    energyIntensityGJperT: (r.fuel.demandMW + r.utilities.powerImportMW / 0.4) * 3.6 / r.config.crudeRate,
    params: ENV_PARAMS,
  };
}

/** Compare a set of named results (scenario comparison table for the environment page). */
export function compareEnvironment(cases: { name: string; result: RefineryResult }[]) {
  return cases.map(({ name, result }) => {
    const e = environmentSummary(result);
    return { name, co2: e.air.co2Total, co2PerT: e.air.co2PerT, so2: e.air.so2tpd, nox: e.air.noxTpd, water: e.water.intakeTph, wastewater: e.water.wastewaterTph, energy: e.energyIntensityGJperT, margin: result.economics.margin };
  });
}
