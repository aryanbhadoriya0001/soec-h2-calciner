import { useEngine } from "../engine/client";
import { Card, Table, Badge, Note, fmt } from "../components/ui";
import { LESSONS } from "../data/learn";

const LAYERS = [
  { n: "1. Physical layer", d: "3D procedural plant: zones, columns, reactors, furnaces, tanks, pipe racks, flare. Each object carries an ID, type, unit and links to its process data.", where: "3D plant page" },
  { n: "2. Process layer", d: "Steady-state flowsheet: ~30 unit models with Peng-Robinson / SRK thermodynamics, pseudo-components from assays, element-conserving streams, recycle convergence. Gives yields, properties, utilities, emissions.", where: "Overview, unit pages" },
  { n: "3. Control layer", d: "Dynamic plant: process lags, dead time, valves with characteristics and stiction, noisy sensors with fault modes, ISA PID with cascade and anti-windup, ISA-18.2 alarms, 2oo3 interlock. Calibrated to the steady state.", where: "Control room, troubleshooting" },
  { n: "4. Analytics layer", d: "LP crude-slate optimisation with shadow prices, ε-constraint, Pareto search, tornado sensitivity, pinch analysis, fouling economics, fault trees, FMEA, Weibull reliability, LOPA/SIL.", where: "Optimisation, safety & environment" },
];

export function ModelPage() {
  const b = useEngine((s) => s.base)!;
  const counts = b.units.reduce((a, u) => { a[u.model.status] = (a[u.model.status] ?? 0) + 1; return a; }, {} as Record<string, number>);
  const hierarchy = LESSONS.filter((l) => l.units.length).map((l) => ({ area: l.title, units: l.units.map((id) => b.units.find((u) => u.id === id)).filter(Boolean).map((u) => `${u!.id} ${u!.name}`) }));
  return <div className="p-4 space-y-3">
    <div className="text-xl font-semibold">Models, validation and architecture</div>
    <Note tone="warn">Honest status: this is a conceptual training model built from public correlations and illustrative crude assays. It reproduces realistic trends and closes mass and element balances exactly, but it is not validated against any operating plant and must not be used for design or operating decisions.</Note>
    <div className="grid grid-cols-1 xl:grid-cols-4 gap-3">{LAYERS.map((l) => <Card key={l.n} title={l.n}><div className="text-[13px] text-slate-300">{l.d}</div><div className="text-[11px] text-slate-500 mt-1">See: {l.where}</div></Card>)}</div>
    <Card title="Validation status meanings"><div className="text-[13px] space-y-1">
      <div><Badge status="code-verified" /> equations checked against hand calculations or textbook examples in automated tests (e.g. Faraday-type balances, flash, Claus stoichiometry, pinch four-stream problem, API 520 example).</div>
      <div><Badge status="trend-validated" /> responses checked to move in the right direction with plausible magnitudes against published generic ranges.</div>
      <div><Badge status="illustrative" /> simplified representation for teaching; numbers indicative only.</div>
      <div className="text-slate-400">Counts in this flowsheet: {Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(" · ")}</div></div></Card>
    <Card title="Model card for every unit"><Table dense cols={[{ key: "id", label: "ID" }, { key: "name", label: "Unit" }, { key: "m", label: "Model", fmt: (_, r) => r.model.name }, { key: "s", label: "Status", fmt: (_, r) => <Badge status={r.model.status} /> }, { key: "basis", label: "Basis / sources", fmt: (_, r) => <span className="text-slate-400">{r.model.basis}</span> }, { key: "bal", label: "Element balance", num: true, fmt: (_, r) => r.balance ? r.balance.elementRel.toExponential(1) : "–" }]} rows={b.units} /></Card>
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      <Card title="Asset hierarchy (site → area → unit)">{hierarchy.map((h) => <div key={h.area} className="text-[12px] mb-1"><b className="text-cyan-200">{h.area}</b>{h.units.map((u) => <div key={u} className="ml-4 text-slate-300">└ {u}</div>)}</div>)}</Card>
      <Card title="Automated tests (run with npm test)"><div className="text-[12px] text-slate-300 space-y-1">
        <div>• Thermodynamics: EOS against reference vapour pressures, flash consistency, steam tables.</div><div>• Every unit: element balance (C, H, S, N, O) closes to better than 1e-6; outlets finite and non-negative.</div>
        <div>• Whole refinery under four configurations: carbon and sulphur balances close; product specifications; hydrogen network; CO2 intensity range.</div>
        <div>• Dynamics: PID bumpless transfer, anti-windup, cascade, tuning rules, FOPDT identification, alarms, 2oo3 interlock, 2-hour steady hold.</div>
        <div>• Analysis: pinch four-stream textbook result, LOPA, PFDavg formulas, API 520 example, LP optimum agrees with the rigorous re-run within 1 %.</div>
        <div className="text-slate-400 pt-1">Base flowsheet solve time in this browser: {fmt(Object.values(b.timings).reduce((a, x) => a + x, 0), 0)} ms.</div></div></Card>
    </div>
    <Card title="Main limitations"><div className="text-[13px] text-slate-300 space-y-1">
      <div>• Crudes are synthetic assays; real assays would change yields.</div><div>• Reactor models are lumped kinetics tuned to generic published ranges, not to a specific catalyst.</div>
      <div>• Petrochemical and polymer units use yield-based models with exact element closure.</div><div>• Prices are placeholders [O]; economics are for relative comparison only.</div>
      <div>• Emissions are screening estimates from carbon/sulphur balances and generic factors; not a compliance inventory.</div><div>• The dynamic plant is reduced-order (calibrated to the steady state) and covers 7 areas.</div></div></Card>
  </div>;
}
