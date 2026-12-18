/**
 * Public-data site case: a Jamnagar-type complex represented as two refinery blocks, each an equivalent-train scaling
 * of the training flowsheet. Shows the public facts register with sources, the block assumptions, site totals and a
 * model-vs-public nameplate comparison. Independent educational approximation; no operating or confidential data.
 */
import { useEffect, useState } from "react";
import { call, setCase, useEngine } from "../engine/client";
import { useNav } from "../nav";
import { Card, Stat, Note, Table, EChart, ax, fmt, usd, PALETTE } from "../components/ui";

export function SitePage() {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const caseId = useEngine((s) => s.caseId);
  const go = useNav((s) => s.go);
  useEffect(() => { call("site").then(setD).catch((e) => setErr(e.message)); }, []);
  const load = async (id: string) => { await setCase(id); go("overview"); };

  const head = <>
    <div className="text-xl font-semibold">Jamnagar-type refining complex: public-data case</div>
    <Note tone="warn"><b>Independent educational approximation.</b> Built only from published nameplate information (sources below). It is not affiliated with or endorsed by the owner, uses no operating, design or confidential data, and shows a generic layout. Every process number on this page is the output of a generic training model, so read it as "what a refinery of this published shape could look like", not as the real site's performance.</Note>
  </>;
  if (err) return <div className="p-4 space-y-3">{head}<div className="text-rose-300">Site model failed: {err}</div></div>;
  if (!d) return <div className="p-4 space-y-3">{head}<div className="text-slate-400">Solving both refineries (two full flowsheets)…</div></div>;

  const t = d.totals;
  const cmp = d.compare as any[];
  const ratioOpt = {
    grid: { left: 210, right: 40, top: 10, bottom: 30 },
    xAxis: ax({ type: "value", name: "model ÷ public", nameLocation: "middle", nameGap: 22, min: 0, max: 2 }),
    yAxis: ax({ type: "category", data: cmp.map((c) => c.item), inverse: true }),
    series: [{ type: "bar", data: cmp.map((c) => ({ value: +c.ratio.toFixed(2), itemStyle: { color: Math.abs(c.ratio - 1) <= 0.15 ? "#34d399" : Math.abs(c.ratio - 1) <= 0.35 ? "#f59e0b" : "#fb7185" } })), label: { show: true, position: "right", color: "#cbd5e1", formatter: "{c}" },
      markLine: { symbol: "none", data: [{ xAxis: 1 }], lineStyle: { color: "#94a3b8", type: "dashed" }, label: { show: false } } }],
    tooltip: { trigger: "axis" },
  };
  const prods = (d.products as any[]).filter((p) => p.mtpa > 0.05).sort((a, b) => b.mtpa - a.mtpa);
  const prodOpt = {
    grid: { left: 120, right: 50, top: 10, bottom: 20 },
    xAxis: ax({ type: "value", name: "Mt/y" }), yAxis: ax({ type: "category", data: prods.map((p) => p.name), inverse: true }),
    series: [{ type: "bar", data: prods.map((p) => ({ value: +p.mtpa.toFixed(2), itemStyle: { color: PALETTE[["fuels", "petrochemicals", "polymers", "by-products"].indexOf(p.group)] } })), label: { show: true, position: "right", color: "#cbd5e1" } }],
    tooltip: {},
  };

  return <div className="p-4 space-y-3">
    {head}
    <Card title="How this case is built (plain language)"><div className="text-[13px] text-slate-300 space-y-1">
      <div>1. <b>Public facts</b>: published capacities and unit descriptions were collected (table at the bottom, each with its source).</div>
      <div>2. <b>Two refineries</b>: the complex is modelled as refinery 1 (1999, ~660 kbbl/d) and refinery 2 (2008, the rest of the published 1.4 million bbl/d).</div>
      <div>3. <b>Equivalent trains</b>: each refinery is simulated with the full engineering flowsheet at one "train" size (~255 kbbl/d) and with that refinery's assumed crude slate and routing. Flows are then multiplied by the number of equivalent trains. This is the standard modular-scaling assumption (n trains gives n times the flows); it ignores economies of scale.</div>
      <div>4. <b>Hydrogen from petcoke gasification</b>: public sources say the site gasifies petroleum coke to make syngas and hydrogen, so this case uses a gasifier for hydrogen instead of natural-gas reforming.</div>
      <div>5. <b>Check against the public numbers</b>: the model's outputs are compared with the published nameplate capacities. The gaps are shown honestly; the model is <i>not</i> fitted to them.</div>
    </div></Card>

    <div className="grid grid-cols-2 xl:grid-cols-6 gap-3">
      <Stat label="Crude (model input)" value={fmt(t.crudeKbpd, 0)} unit="kbbl/d" sub={`${fmt(t.crudeMtpa, 1)} Mt/y at ${d.case.hoursPerYear} h/y`} />
      <Stat label="Hydrogen consumed" value={fmt(t.h2Tph, 0)} unit="t/h" sub={`gasifier ${fmt(t.h2GasifierTph, 0)} t/h · SMR ${fmt(t.h2SmrTph, 0)} t/h (rest is by-product H2)`} tone="green" />
      <Stat label="Fired duty" value={fmt(t.fuelMW, 0)} unit="MW" sub="furnaces, boilers, CHP" tone="amber" />
      <Stat label="Net power" value={fmt(-t.powerImportMW, 0)} unit={t.powerImportMW < 0 ? "MW export" : "MW import"} sub="captive CHP in the model" tone="violet" />
      <Stat label="CO2 (screening)" value={fmt(t.co2Mtpa, 1)} unit="Mt/y" sub="not a reported inventory" tone="red" />
      <Stat label="Gross margin (placeholder prices)" value={usd(t.marginUSDh)} unit="/h" sub="prices are [O] placeholders" />
    </div>

    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      {d.blocks.map((b: any) => <Card key={b.id} title={b.name} right={caseId === b.id ? <span className="text-[11px] text-emerald-300">loaded in simulator</span> : <button className="btn bg-cyan-900 border-cyan-500" onClick={() => load(b.id)}>Load into simulator</button>}>
        <div className="grid grid-cols-3 gap-2 mb-2">
          <Stat label="Capacity" value={fmt(b.capacityKbpd, 0)} unit="kbbl/d" sub={b.capacityBasis} />
          <Stat label="One train" value={fmt(b.trainKbpd, 0)} unit="kbbl/d" sub="1 500 t/h flowsheet" tone="violet" />
          <Stat label="Equivalent trains" value={fmt(b.k, 2)} unit="×" tone="amber" />
        </div>
        <div className="text-[12px] text-slate-400 mb-1">Assumptions for this refinery:</div>
        <ul className="text-[12px] text-slate-300 list-disc ml-5 space-y-0.5">{b.assumptions.map((a: string) => <li key={a}>{a}</li>)}</ul>
        <div className="text-[12px] text-slate-400 mt-2">One train: margin {usd(b.summary.economics.margin)}/h · CO2 {fmt(b.summary.emissions.co2PerTonneCrude, 3)} t/t crude · carbon balance error {b.summary.balances.carbon.rel.toExponential(1)} · specs {Object.values(b.summary.pools).every((p: any) => p.specs.every((s: any) => s.ok)) ? "all met" : "some failing"}</div>
      </Card>)}
    </div>
    {caseId !== "generic" && <Note>The simulator is running one train of {caseId === "R1" ? "refinery 1" : "refinery 2"}: the overview, unit pages, control room, troubleshooting, optimisation and 3D view all use it. <button className="underline" onClick={() => setCase("generic")}>Switch back to the generic training refinery</button>.</Note>}

    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      <Card title="Model vs published nameplate (ratio 1 = match)">
        <EChart option={ratioOpt} height={260} />
        <Table dense cols={[{ key: "item", label: "Item" }, { key: "unit", label: "Unit" }, { key: "model", label: "Model", num: true, fmt: (v) => fmt(v, 2) }, { key: "public", label: "Public", num: true, fmt: (v) => fmt(v, 1) }, { key: "note", label: "Basis of the public number", fmt: (v) => <span className="text-slate-400">{v}</span> }]} rows={cmp} />
      </Card>
      <Card title="Why the gaps? (this is the useful part)"><div className="text-[13px] text-slate-300 space-y-2">
        <div><b>Nameplate ≠ throughput.</b> Public figures are design capacities, often from before start-up (2007); real plants run above or below them and are debottlenecked over time.</div>
        <div><b>Paraxylene and ethylene low.</b> The generic flowsheet has one aromatics complex and a naphtha/LPG cracker sized per train. The real site has dedicated aromatics trains and an off-gas cracker fed by refinery gases that this model sends to fuel gas.</div>
        <div><b>Benzene and polypropylene high.</b> The model has no outlet for surplus benzene except sale, and it sends all FCC and cracker propylene to PP; the public PP figure covers only one plant.</div>
        <div><b>Coker high, FCC low.</b> The assumed heavy slate makes more vacuum residue (to coking) and the model sends part of the VGO to the hydrocracker; the real split is not public.</div>
        <div className="text-slate-400">Calibrating these would need site data that is not public. That is deliberately not done: the comparison shows where a generic model departs from a specific complex.</div>
      </div></Card>
    </div>

    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      <Card title="Site product slate (model, Mt/y)"><EChart option={prodOpt} height={Math.max(220, prods.length * 24)} /></Card>
      <Card title="What the public sources do not give (assumed or open)"><ul className="text-[13px] text-slate-300 list-disc ml-5 space-y-1">{d.gaps.map((g: string) => <li key={g}>{g}</li>)}</ul></Card>
    </div>

    <Card title="Public facts register (sources)">
      <Table dense cols={[{ key: "label", label: "Fact" }, { key: "value", label: "Published value" }, { key: "source", label: "Source", fmt: (v, r) => <a className="text-cyan-300 underline" href={r.url} target="_blank" rel="noreferrer">{v}</a> }, { key: "date", label: "Date" }, { key: "note", label: "Note", fmt: (v) => <span className="text-slate-400">{v ?? ""}</span> }]} rows={d.facts} />
      <div className="text-[11px] text-slate-500 mt-2">Facts collected by web search in December 2026. Where sources disagree both values are listed. No logos, trademarks or site imagery are used.</div>
    </Card>
  </div>;
}
