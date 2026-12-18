import { useEffect, useMemo, useState } from "react";
import { call } from "../engine/client";
import { Card, EChart, fmt, Note, Table, Tabs, ax, Stat } from "../components/ui";
import { lopa, IE_LIBRARY, IPL_LIBRARY, CONDITIONAL, TOLERABLE, pfdAvg, silOf, spuriousTripRate, pfdSawtooth, reliefArea, fireCase, flareRadiation, HAZOP, HAZID, BOWTIES, riskRank, GAS_DETECTION, HAZARDOUS_AREAS, firewaterDemand, Voting } from "../../sim/analysis/safety";

function Lopa() {
  const [ie, setIe] = useState(IE_LIBRARY[0].id);
  const [ipls, setIpls] = useState<string[]>(["alarm", "psv"]);
  const [mods, setMods] = useState<string[]>(["ignition"]);
  const [target, setTarget] = useState(TOLERABLE.fatality);
  const r = lopa({ ieFreq: IE_LIBRARY.find((x) => x.id === ie)!.f, ipls: IPL_LIBRARY.filter((x) => ipls.includes(x.id)).map((x) => ({ name: x.name, pfd: x.pfd, independent: true, auditable: true })), modifiers: CONDITIONAL.filter((x) => mods.includes(x.id)).map((x) => ({ name: x.name, p: x.p })), target });
  const tog = (arr: string[], set: (a: string[]) => void, id: string) => set(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  return <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
    <Card title="Layer of protection analysis (LOPA) calculator">
      <div className="text-[12px] space-y-2">
        <div>Initiating event <select className="bg-slate-900 border border-slate-700 rounded ml-1" value={ie} onChange={(e) => setIe(e.target.value)}>{IE_LIBRARY.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.f}/yr)</option>)}</select></div>
        <div><div className="text-slate-400">Conditional modifiers</div>{CONDITIONAL.map((x) => <label key={x.id} className="mr-3"><input type="checkbox" checked={mods.includes(x.id)} onChange={() => tog(mods, setMods, x.id)} /> {x.name} ({x.p})</label>)}</div>
        <div><div className="text-slate-400">Independent protection layers</div>{IPL_LIBRARY.map((x) => <label key={x.id} className="mr-3 inline-block"><input type="checkbox" checked={ipls.includes(x.id)} onChange={() => tog(ipls, setIpls, x.id)} /> {x.name} (PFD {x.pfd})</label>)}</div>
        <div>Tolerable frequency <select className="bg-slate-900 border border-slate-700 rounded" value={target} onChange={(e) => setTarget(+e.target.value)}><option value={1e-5}>1e-5 /yr (fatality, illustrative)</option><option value={1e-4}>1e-4 /yr (major release, illustrative)</option><option value={1e-6}>1e-6 /yr</option></select></div>
      </div>
    </Card>
    <Card title="Result">
      <Table dense cols={[{ key: "label", label: "Step" }, { key: "factor", label: "Factor", num: true, fmt: (v) => v.toExponential(1) }, { key: "running", label: "Frequency /yr", num: true, fmt: (v) => v.toExponential(2) }]} rows={r.steps} />
      <div className={`mt-2 text-[14px] ${r.meets ? "text-emerald-300" : "text-rose-300"}`}>Mitigated frequency {r.mitigated.toExponential(2)} /yr vs target {r.target.toExponential(0)} /yr — {r.meets ? "tolerable" : `gap: an additional risk reduction of ${fmt(r.rrfRequired, 0)} is needed (SIL ${r.silRequired} safety instrumented function)`}</div>
      <div className="text-[11px] text-slate-500 mt-2">Generic screening values [L: CCPS, LOPA 2001]. {TOLERABLE.note}</div>
    </Card>
  </div>;
}

function Sis() {
  const [v, setV] = useState<Voting>("2oo3"); const [l, setL] = useState(2e-6); const [ti, setTi] = useState(1); const [beta, setBeta] = useState(0.05);
  const p = pfdAvg(v, l, ti * 8760, beta);
  const saw = useMemo(() => ({ tooltip: { trigger: "axis" }, grid: { left: 60, right: 20, top: 20, bottom: 40 }, xAxis: ax({ type: "value", name: "years" }), yAxis: ax({ type: "log", name: "PFD(t)" }), series: (["1oo1", "1oo2", "2oo3"] as Voting[]).map((vv) => ({ name: vv, type: "line", showSymbol: false, data: pfdSawtooth(vv, l, ti * 8760, 4, beta).map(([x, y]) => [x, Math.max(1e-7, y)]) })), legend: { textStyle: { color: "#cbd5e1" } } }), [l, ti, beta]);
  const rows = (["1oo1", "1oo2", "2oo2", "2oo3"] as Voting[]).map((vv) => ({ v: vv, pfd: pfdAvg(vv, l, ti * 8760, beta), sil: silOf(pfdAvg(vv, l, ti * 8760, beta)), str: spuriousTripRate(vv, 5e-6) }));
  return <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
    <Card title="Safety instrumented function: PFDavg and architecture">
      <div className="text-[12px] flex flex-wrap gap-3 mb-2">
        <label>Voting <select className="bg-slate-900 border border-slate-700 rounded" value={v} onChange={(e) => setV(e.target.value as Voting)}>{["1oo1", "1oo2", "2oo2", "2oo3"].map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>λDU per hour <input className="w-20 bg-slate-900 border border-slate-700 rounded px-1" value={l} onChange={(e) => setL(+e.target.value)} /></label>
        <label>Proof test interval (yr) <input className="w-12 bg-slate-900 border border-slate-700 rounded px-1" value={ti} onChange={(e) => setTi(+e.target.value)} /></label>
        <label>β common cause <input className="w-12 bg-slate-900 border border-slate-700 rounded px-1" value={beta} onChange={(e) => setBeta(+e.target.value)} /></label>
      </div>
      <div className="text-[14px]">PFDavg = <b className="num text-cyan-300">{p.toExponential(2)}</b> → SIL {silOf(p)} (RRF {fmt(1 / p, 0)})</div>
      <Table dense cols={[{ key: "v", label: "Voting" }, { key: "pfd", label: "PFDavg", num: true, fmt: (x) => x.toExponential(2) }, { key: "sil", label: "SIL", num: true, fmt: (x) => x }, { key: "str", label: "Spurious trips /yr (λS 5e-6/h)", num: true, fmt: (x) => x.toExponential(2) }]} rows={rows} />
      <div className="text-[11px] text-slate-400 mt-1">1oo2 is safest but trips spuriously more; 2oo2 avoids spurious trips but is less safe; 2oo3 balances both — the architecture used by the tank-overfill demo interlock I-951 in the control room. Simplified IEC 61508-6 equations, repair time neglected.</div>
    </Card>
    <Card title="Instantaneous PFD between proof tests (saw-tooth)"><EChart option={saw} height={300} /></Card>
  </div>;
}

function Relief() {
  const [W, setW] = useState(24270); const [P1, setP1] = useState(670); const [T, setT] = useState(348); const [M, setM] = useState(51); const [k, setK] = useState(1.11); const [Z, setZ] = useState(0.9);
  const [A, setA] = useState(150); const [lat, setLat] = useState(300); const [Qf, setQf] = useState(200);
  const r = reliefArea(W, P1, T, M, k, Z); const f = fireCase(A, lat, true); const rad = flareRadiation(Qf);
  const inp = (l: string, v: number, s: (x: number) => void) => <label className="mr-2 inline-block">{l} <input className="w-20 bg-slate-900 border border-slate-700 rounded px-1" value={v} onChange={(e) => s(+e.target.value)} /></label>;
  const fw = firewaterDemand([A, A * 0.6]);
  return <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
    <Card title="Relief valve sizing — gas/vapour, critical flow (API 520 Part I)"><div className="text-[12px]">{inp("W kg/h", W, setW)}{inp("P1 kPa(a)", P1, setP1)}{inp("T K", T, setT)}{inp("M", M, setM)}{inp("k", k, setK)}{inp("Z", Z, setZ)}</div>
      <div className="text-[14px] mt-2">Required area <b className="num text-cyan-300">{fmt(r.areaMm2, 0)} mm²</b> → API 526 orifice <b>{r.orifice}</b> ({fmt(r.orificeArea, 0)} mm²)</div><div className="text-[11px] text-slate-500">Defaults reproduce the API 520 worked example (≈ 3 700 mm², P orifice). Kd 0.975, Kb = Kc = 1.</div></Card>
    <Card title="Pool fire relief load (API 521)"><div className="text-[12px]">{inp("Wetted area m²", A, setA)}{inp("Latent heat kJ/kg", lat, setLat)}</div>
      <div className="text-[14px] mt-2">Heat input <b className="num">{fmt(f.Q_W / 1e6, 2)} MW</b> → relief load <b className="num text-cyan-300">{fmt(f.reliefKgph, 0)} kg/h</b></div><div className="text-[11px] text-slate-500">Q = 43 200 F A^0.82 (adequate drainage and fire fighting).</div>
      <div className="text-[12px] mt-3">Firewater for deluge on two vessels (screening): <b className="num">{fmt(fw.total_m3h, 0)} m³/h</b> (10.2 L/min/m² plus hose allowance)</div></Card>
    <Card title="Flare radiation (point-source screening, API 521)"><div className="text-[12px]">{inp("Heat release MW", Qf, setQf)}</div>
      <Table dense cols={[{ key: "K", label: "kW/m²", num: true, fmt: (v) => v }, { key: "distance_m", label: "Distance m", num: true, fmt: (v) => fmt(v, 0) }, { key: "text", label: "Meaning" }]} rows={rad} /></Card>
  </div>;
}

function Worksheets() {
  const [i, setI] = useState(0);
  const b = BOWTIES[i];
  return <div className="space-y-3">
    <Card title="HAZOP worksheet (generic, illustrative)"><Table dense cols={[{ key: "node", label: "Node" }, { key: "parameter", label: "Parameter" }, { key: "guideword", label: "Guideword" }, { key: "deviation", label: "Deviation" }, { key: "causes", label: "Causes", fmt: (v) => v.join("; ") }, { key: "consequences", label: "Consequences", fmt: (v) => v.join("; ") }, { key: "safeguards", label: "Safeguards", fmt: (v) => v.join("; ") }, { key: "risk", label: "Risk", fmt: (_, r) => { const k = riskRank(r.severity, r.likelihood); return <span className={k === "High" ? "text-rose-300" : k === "Medium" ? "text-amber-300" : "text-emerald-300"}>{k} ({r.severity}×{r.likelihood})</span>; } }, { key: "recommendations", label: "Recommendations", fmt: (v) => v.join("; ") }]} rows={HAZOP} /></Card>
    <Card title="Bow-tie" right={<Tabs value={String(i)} onChange={(x) => setI(+x)} tabs={BOWTIES.map((x, j) => ({ key: String(j), label: x.top }))} />}>
      <div className="grid grid-cols-5 gap-2 text-[12px] items-center">
        <div className="col-span-2 space-y-2">{b.threats.map((t) => <div key={t.name} className="flex items-center gap-1"><div className="border border-amber-600 rounded px-2 py-1 w-40">{t.name}</div>{t.barriers.map((x) => <div key={x} className="bg-slate-700 rounded px-1 py-0.5 text-[10px]">{x}</div>)}</div>)}</div>
        <div className="text-center"><div className="text-[10px] text-slate-400">Hazard: {b.hazard}</div><div className="rounded-full border-2 border-rose-500 px-3 py-6 my-1 font-semibold">{b.top}</div><div className="text-[10px] text-slate-400">Escalation factors: {b.escalation.join("; ")}</div></div>
        <div className="col-span-2 space-y-2">{b.consequences.map((t) => <div key={t.name} className="flex items-center gap-1 justify-end">{t.barriers.map((x) => <div key={x} className="bg-slate-700 rounded px-1 py-0.5 text-[10px]">{x}</div>)}<div className="border border-rose-600 rounded px-2 py-1 w-40">{t.name}</div></div>)}</div>
      </div></Card>
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      <Card title="HAZID by area">{HAZID.map((h) => <div key={h.area} className="text-[12px] mb-2"><b className="text-cyan-200">{h.area}</b><div className="text-slate-300">Hazards: {h.hazards.join(", ")}</div><div className="text-slate-400">Typical controls: {h.controls.join(", ")}</div></div>)}</Card>
      <div className="space-y-3"><Card title="Gas detection principles"><Table dense cols={[{ key: "gas", label: "Gas" }, { key: "principle", label: "Detector" }, { key: "alarm", label: "Typical alarm basis" }, { key: "note", label: "Note" }]} rows={GAS_DETECTION} /></Card>
        <Card title="Hazardous area classification (IEC 60079-10-1 concepts)"><Table dense cols={[{ key: "zone", label: "Zone" }, { key: "definition", label: "Definition" }, { key: "example", label: "Example" }]} rows={HAZARDOUS_AREAS} /></Card></div>
    </div>
  </div>;
}

function Environment() {
  const [d, setD] = useState<any>(null);
  useEffect(() => { call("environment").then(setD); }, []);
  if (!d) return <div className="text-slate-400 text-[12px]">Solving comparison cases (5 full refinery runs)…</div>;
  const e = d.env;
  const cmp = { tooltip: { trigger: "axis" }, legend: { textStyle: { color: "#cbd5e1" } }, grid: { left: 60, right: 60, top: 30, bottom: 80 }, xAxis: ax({ type: "category", data: d.compare.map((c: any) => c.name), axisLabel: { color: "#94a3b8", interval: 0, rotate: 15, fontSize: 10 } }), yAxis: [ax({ type: "value", name: "CO2 t/h" }), ax({ type: "value", name: "SO2 t/d" })],
    series: [{ name: "CO2 t/h", type: "bar", data: d.compare.map((c: any) => +c.co2.toFixed(1)) }, { name: "SO2 t/d", type: "line", yAxisIndex: 1, data: d.compare.map((c: any) => +c.so2.toFixed(2)) }] };
  return <div className="space-y-3">
    <Note tone="warn">{e.disclaimer}</Note>
    <div className="grid grid-cols-2 md:grid-cols-6 gap-2">
      <Stat label="CO2 direct" value={fmt(e.air.co2Total, 0)} unit="t/h" tone="red" sub={`${fmt(e.air.co2PerT, 3)} t/t crude`} /><Stat label="SO2" value={fmt(e.air.so2tpd, 2)} unit="t/d" /><Stat label="NOx (factor-based)" value={fmt(e.air.noxTpd, 2)} unit="t/d" />
      <Stat label="Sulphur recovery" value={fmt(e.air.sulphurRecoveryPct, 2)} unit="%" tone="green" /><Stat label="Fresh water intake" value={fmt(e.water.intakeTph, 0)} unit="t/h" sub={`${fmt(e.water.intakePerTCrude, 2)} t/t crude`} /><Stat label="Wastewater" value={fmt(e.water.wastewaterTph, 0)} unit="t/h" />
    </div>
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      <Card title="Water balance (screening)"><Table dense cols={[{ key: "item", label: "Use" }, { key: "tph", label: "t/h", num: true }, { key: "basis", label: "Basis" }]} rows={e.water.rows} /><div className="text-[12px] mt-2 text-slate-400">Wastewater sources:</div><Table dense cols={[{ key: "item", label: "Stream" }, { key: "tph", label: "t/h", num: true }]} rows={e.water.wastewaterRows} />
        <div className="text-[11px] text-slate-400 mt-1">For scale: the daily fresh water intake equals the domestic use of about {fmt(e.water.equivalentPeople, 0)} people at 150 L/day [A].</div></Card>
      <Card title="CO2 by source (carbon balance)"><Table dense cols={[{ key: "source", label: "Source" }, { key: "tph", label: "t/h", num: true }]} rows={e.air.co2} /></Card>
    </div>
    <Card title="Scenario comparison (each case is a full refinery solve)"><EChart option={cmp} height={300} />
      <Table dense cols={[{ key: "name", label: "Case" }, { key: "co2", label: "CO2 t/h", num: true }, { key: "co2PerT", label: "t CO2/t", num: true, fmt: (v) => fmt(v, 3) }, { key: "so2", label: "SO2 t/d", num: true, fmt: (v) => fmt(v, 2) }, { key: "water", label: "Water t/h", num: true, fmt: (v) => fmt(v, 0) }, { key: "energy", label: "GJ/t", num: true, fmt: (v) => fmt(v, 2) }, { key: "margin", label: "Margin $/h", num: true, fmt: (v) => fmt(v, 0) }]} rows={d.compare} /></Card>
  </div>;
}

export function SafetyEnv() {
  const [tab, setTab] = useState("lopa");
  return <div className="p-4 space-y-3">
    <div><div className="text-xl font-semibold">Safety & environment</div><div className="text-[13px] text-slate-400">Teaching calculators and worksheets for process safety, and a screening environmental footprint computed from the plant model.</div></div>
    <Tabs value={tab} onChange={setTab} tabs={[{ key: "lopa", label: "LOPA" }, { key: "sis", label: "SIS / SIL" }, { key: "relief", label: "Relief, flare, firewater" }, { key: "ws", label: "HAZOP, HAZID, bow-tie, detection" }, { key: "env", label: "Environment" }]} />
    {tab === "lopa" && <Lopa />}{tab === "sis" && <Sis />}{tab === "relief" && <Relief />}{tab === "ws" && <Worksheets />}{tab === "env" && <Environment />}
    <Note tone="warn">Conceptual training content only: generic data, simplified screening equations, no site information. Not a design basis, risk assessment, permit calculation or operating/emergency instruction.</Note>
  </div>;
}
