import { useEffect, useMemo, useState } from "react";
import { useEngine, call } from "../engine/client";
import { useNav } from "../nav";
import { Card, EChart, Stat, Table, fmt, usd, Note, ax } from "../components/ui";

export const SANKEY_TO_PAGE: Record<string, string> = {
  Crude: "crude", "CDU/VDU": "cdu", "VGO (FCC)": "fcc", "VGO (HCU)": "hcu", Coker: "vdu", "Naphtha (NHT/CCR)": "ccr", "Kero (KHT)": "hdt", "Gas oil (DHDT)": "hdt",
  "Steam cracker": "cracker", Aromatics: "aro", Polymers: "poly", "Light naphtha": "cracker",
};

export function SankeyChart({ height = 460 }: { height?: number }) {
  const base = useEngine((s) => s.base)!;
  const go = useNav((s) => s.go);
  const option = useMemo(() => ({
    tooltip: { trigger: "item", formatter: (p: any) => p.dataType === "edge" ? `${p.data.source} → ${p.data.target}<br/><b>${fmt(p.data.value, 1)} t/h</b>` : `${p.name}` },
    series: [{
      type: "sankey", left: 10, right: 130, top: 10, bottom: 10, nodeGap: 10, emphasis: { focus: "adjacency" }, draggable: false,
      data: base.sankey.nodes.map((n) => ({ name: n })), links: base.sankey.links,
      lineStyle: { color: "gradient", curveness: 0.5, opacity: 0.35 }, label: { color: "#e2e8f0", fontSize: 11 },
    }],
  }), [base]);
  return <EChart option={option} height={height} onClick={(p: any) => { if (p.dataType === "node" && SANKEY_TO_PAGE[p.name]) go(SANKEY_TO_PAGE[p.name]); }} />;
}

function Live() {
  const snap = useEngine((s) => s.snap);
  const go = useNav((s) => s.go);
  if (!snap) return null;
  const v = snap.values;
  const items: [string, string, number, string, string][] = [
    ["Crude charge", "FI-100", v["FI-100"], "t/h", "CDU"], ["CDU furnace outlet", "TI-101", v["TI-101"], "°C", "CDU"], ["FCC riser outlet", "TI-201", v["TI-201"], "°C", "FCC"],
    ["FCC regenerator", "TI-204", v["TI-204"], "°C", "FCC"], ["Diesel sulphur (analyser)", "AI-333", v["AI-333"], "ppm", "U-330"], ["H2 header", "PI-701", v["PI-701"], "bar", "U-510"],
    ["HP steam header", "PI-901", v["PI-901"], "bar", "U-900"], ["Gasoline tank level", "LI-951", v["LI-951"], "%", "U-950"],
  ];
  const alarmTags = new Set(snap.alarms.filter((a) => a.active).map((a) => a.tag));
  return <Card title="Live dynamic plant (running now)" right={<span className="text-[11px] text-slate-400">click a value to open its control-room display</span>}>
    <div className="grid grid-cols-4 gap-2">
      {items.map(([l, tag, val, u, area]) => <button key={tag} onClick={() => go("control", area)} className={`text-left rounded-md px-2 py-1 border ${alarmTags.has(tag) ? "border-rose-500 bg-rose-950/50 blink" : "border-slate-700 bg-slate-900/50"}`}>
        <div className="text-[10px] text-slate-400">{l} <span className="text-slate-500">{tag}</span></div>
        <div className="num text-[15px] text-slate-100">{fmt(val, u === "ppm" || u === "bar" ? 1 : 0)} <span className="text-[10px] text-slate-400">{u}</span></div>
      </button>)}
    </div>
    <div className="mt-2 text-[11px] text-slate-400">Active alarms: <b className="text-slate-200">{snap.alarms.filter((a) => a.active).length}</b> · Disturbances active: <b className="text-slate-200">{Object.keys(snap.faults).length || "none"}</b>{snap.trips["I-951"] && <span className="text-rose-300"> · Interlock I-951 TRIPPED</span>}</div>
  </Card>;
}

export function Overview() {
  const b = useEngine((s) => s.base)!;
  const go = useNav((s) => s.go), setTour = useNav((s) => s.setTour);
  const [avail, setAvail] = useState<any>(null);
  useEffect(() => { call("reliability").then(setAvail); }, []);
  const bpd = b.config.crudeRate * 1000 / 24; // kg/h... per day in t -> converted below
  const crudeSG = b.crude.API ? 141.5 / (b.crude.API + 131.5) : 0.87;
  const kbpd = (b.config.crudeRate * 24) / (crudeSG * 0.158987) / 1000;
  const grp = (g: string) => b.products.filter((p) => p.group === g).reduce((a, p) => a + p.tph, 0);
  const specFails = Object.values(b.pools).flatMap((p) => p.specs.filter((s) => !s.ok).map((s) => `${p.name}: ${s.name}`));
  const co2 = useMemo(() => ({
    tooltip: { trigger: "item" }, legend: { show: false },
    series: [{ type: "pie", radius: ["45%", "75%"], label: { color: "#cbd5e1", fontSize: 10, formatter: "{b}\n{c} t/h" }, data: b.emissions.co2.filter((r) => r.tph > 0.05).map((r) => ({ name: r.source, value: +r.tph.toFixed(1) })) }],
  }), [b]);
  const h2 = useMemo(() => ({
    tooltip: { trigger: "axis" }, grid: { left: 150, right: 20, top: 10, bottom: 25 },
    xAxis: ax({ type: "value", name: "t/h H2" }), yAxis: ax({ type: "category", data: [...b.h2.producers.map((p) => "＋ " + p.name), ...b.h2.consumers.map((c) => "－ " + c.name)] }),
    series: [{ type: "bar", data: [...b.h2.producers.map((p) => ({ value: +p.tph.toFixed(2), itemStyle: { color: "#34d399" } })), ...b.h2.consumers.map((c) => ({ value: +c.tph.toFixed(2), itemStyle: { color: "#f59e0b" } }))] }],
  }), [b]);
  void bpd;
  return <div className="p-4 space-y-3">
    <div className="card p-4 bg-gradient-to-r from-[#0f2741] to-[#111a2e]">
      <div className="text-lg font-semibold text-slate-100">An integrated refinery and petrochemical complex, simulated from first principles</div>
      <div className="text-[13px] text-slate-300 mt-1 max-w-4xl">Crude oil comes in on the left of the flow diagram below; fuels, chemicals and plastics come out on the right. Every number on this page is calculated by the simulation engine (thermodynamics, distillation, reactor kinetics, heat and mass balances), not typed in. Prices are placeholders, so margins are <b>illustrative</b>. The plant is fictional and generic: it is not a model of any real refinery.</div>
      <div className="flex gap-2 mt-3">
        <button className="btn btn-on" onClick={() => setTour(0)}>Start the 5-minute guided tour</button>
        <button className="btn" onClick={() => go("plant3d")}>Walk around the 3D plant</button>
        <button className="btn" onClick={() => go("trouble")}>Break something and diagnose it</button>
        <button className="btn" onClick={() => go("learn")}>Learn the basics</button>
      </div>
    </div>
    <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2">
      <Stat label="Crude throughput" value={fmt(b.config.crudeRate, 0)} unit="t/h" sub={`≈ ${fmt(kbpd, 0)} kbbl/d`} />
      <Stat label="Fuels" value={fmt(grp("fuels"), 0)} unit="t/h" sub="LPG, gasoline, jet, diesel, fuel oil, coke" tone="amber" />
      <Stat label="Petrochemicals + polymers" value={fmt(grp("petrochemicals") + grp("polymers"), 0)} unit="t/h" sub="BTX, PX, C4, styrene, PE, PP, PS" tone="violet" />
      <Stat label="Gross margin" value={usd(b.economics.margin)} unit="/h" sub={`${fmt(b.economics.marginPerBbl, 2)} $/bbl · placeholder prices`} tone="green" />
      <Stat label="Hydrogen from SMR" value={fmt(b.h2.smr, 2)} unit="t/h" sub={`CCR + cracker supply ${fmt(b.h2.producers.slice(0, 2).reduce((a, p) => a + p.tph, 0), 1)} t/h`} />
      <Stat label="Fired fuel" value={fmt(b.fuel.demandMW, 0)} unit="MW" sub={`NG import ${fmt(b.fuel.ngImportTph, 1)} t/h`} tone="amber" />
      <Stat label="CO2 (direct)" value={fmt(b.emissions.co2Total, 0)} unit="t/h" sub={`${fmt(b.emissions.co2PerTonneCrude, 3)} t per t crude`} tone="red" />
      <Stat label="SO2 / sulphur" value={fmt(b.emissions.so2tpd, 1)} unit="t/d" sub={`sulphur made ${fmt((b.products.find((p) => p.key === "sulphur")?.tph ?? 0) * 24, 0)} t/d`} tone="red" />
    </div>
    <Live />
    <Card title="Where the crude goes (Sankey, t/h)" right={<span className="text-[11px] text-slate-400">click a unit to open it · hover a band for its flow</span>}><SankeyChart /></Card>
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
      <Card title="Products and specifications" className="xl:col-span-2">
        <Table dense cols={[{ key: "name", label: "Product" }, { key: "group", label: "Group" }, { key: "tph", label: "t/h", num: true }, { key: "price", label: "Price $/t [O]", num: true, fmt: (v) => fmt(v, 0) }, { key: "value", label: "Value $/h", num: true, fmt: (v) => usd(v) }]} rows={b.products} />
        <div className="mt-2 grid grid-cols-2 lg:grid-cols-5 gap-2">
          {Object.entries(b.pools).map(([k, p]) => <div key={k} className="rounded border border-slate-700 p-2"><div className="text-[12px] font-semibold">{p.name}</div>
            {p.specs.map((s) => <div key={s.name} className={`text-[11px] num flex justify-between ${s.ok ? "text-emerald-300" : "text-rose-300"}`}><span>{s.name}</span><span>{fmt(s.value, s.value < 10 ? 2 : 1)} {s.kind === "min" ? "≥" : "≤"} {s.limit}</span></div>)}</div>)}
        </div>
        {specFails.length > 0 && <Note tone="warn">Off-spec: {specFails.join(", ")}</Note>}
      </Card>
      <Card title="Mass balance closure (engine self-check)">
        <div className="text-[12px] space-y-1">
          <div>Carbon in {fmt(b.balances.carbon.inTph, 2)} t/h · out {fmt(b.balances.carbon.outTph, 2)} t/h · relative error <b className="text-emerald-300 num">{b.balances.carbon.rel.toExponential(1)}</b></div>
          <div>Sulphur in {fmt(b.balances.sulphur.inTph, 3)} t/h · out {fmt(b.balances.sulphur.outTph, 3)} t/h · relative error <b className="text-emerald-300 num">{b.balances.sulphur.rel.toExponential(1)}</b></div>
          <div>Worst single unit element balance: {b.balances.worstUnit.id} <b className="num">{b.balances.worstUnit.rel.toExponential(1)}</b></div>
          <div className="text-slate-400 pt-1">Where the sulphur in the crude ends up:</div>
          {b.balances.sulphur.fates.map((f) => <div key={f.name} className="flex justify-between num"><span>{f.name}</span><span>{fmt((100 * f.tph) / b.balances.sulphur.inTph, 1)} %</span></div>)}
        </div>
        {avail && <div className="mt-3"><div className="text-[12px] text-slate-400 mb-1">Equipment availability (Weibull + MTTR, generic data [A])</div>
          {avail.map((r: any) => <div key={r.tag} className="flex justify-between text-[11px] num"><span>{r.name} ({r.config})</span><span>{fmt(100 * r.systemAvailability, 2)} %</span></div>)}</div>}
      </Card>
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      <Card title="Direct CO2 by source (t/h, carbon balance)"><EChart option={co2} height={280} /></Card>
      <Card title="Hydrogen network (t/h)"><EChart option={h2} height={280} /></Card>
    </div>
    {b.warnings.length > 0 && <Card title={`Engine warnings (${b.warnings.length})`}><div className="text-[11px] text-amber-200 space-y-0.5 max-h-40 overflow-auto">{b.warnings.map((w, i) => <div key={i}>[{w.where}] {w.message}</div>)}</div></Card>}
  </div>;
}
