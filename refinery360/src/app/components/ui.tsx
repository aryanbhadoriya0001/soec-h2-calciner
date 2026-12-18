import { useEffect, useRef, ReactNode } from "react";
import * as echarts from "echarts";

export const fmt = (v: number | null | undefined, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? "–" : Math.abs(v) >= 1e5 ? v.toLocaleString(undefined, { maximumFractionDigits: 0 }) : v.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }));
export const usd = (v: number) => (Number.isFinite(v) ? (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString(undefined, { maximumFractionDigits: 0 }) : "–");

export const PALETTE = ["#22d3ee", "#f59e0b", "#a78bfa", "#34d399", "#f472b6", "#60a5fa", "#fb7185", "#facc15", "#4ade80", "#c084fc"];
const AXIS = { axisLine: { lineStyle: { color: "#334155" } }, axisLabel: { color: "#94a3b8" }, splitLine: { lineStyle: { color: "#1e293b" } }, nameTextStyle: { color: "#94a3b8" } };
export const ax = (extra: object = {}) => ({ ...AXIS, ...extra });

export function EChart({ option, height = 300, onClick }: { option: echarts.EChartsCoreOption; height?: number | string; onClick?: (p: any) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    if (!el.current) return;
    const c = echarts.init(el.current, undefined, { renderer: "canvas" });
    chart.current = c;
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current);
    return () => { ro.disconnect(); c.dispose(); chart.current = null; };
  }, []);
  useEffect(() => { chart.current?.setOption({ backgroundColor: "transparent", textStyle: { color: "#cbd5e1" }, color: PALETTE, animation: false, ...option } as any, true); }, [option]);
  useEffect(() => {
    const c = chart.current; if (!c || !onClick) return;
    c.on("click", onClick); return () => { c.off("click", onClick); };
  }, [onClick]);
  return <div ref={el} style={{ height, width: "100%" }} />;
}

export function Card({ title, children, right, className = "" }: { title?: ReactNode; children: ReactNode; right?: ReactNode; className?: string }) {
  return <div className={`card p-3 ${className}`}>
    {title && <div className="flex items-center justify-between mb-2"><div className="text-[13px] font-semibold text-slate-200">{title}</div>{right}</div>}
    {children}
  </div>;
}

export function Stat({ label, value, unit, sub, tone = "cyan" }: { label: string; value: string; unit?: string; sub?: ReactNode; tone?: "cyan" | "amber" | "green" | "red" | "violet" }) {
  const c = { cyan: "text-cyan-300", amber: "text-amber-300", green: "text-emerald-300", red: "text-rose-300", violet: "text-violet-300" }[tone];
  return <div className="card px-3 py-2">
    <div className="text-[11px] uppercase tracking-wide text-slate-400">{label}</div>
    <div className={`num text-xl font-semibold ${c}`}>{value}{unit && <span className="text-xs text-slate-400 ml-1">{unit}</span>}</div>
    {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
  </div>;
}

export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return <div className={`text-[12px] rounded-md px-3 py-2 border ${tone === "warn" ? "border-amber-700/60 bg-amber-950/40 text-amber-200" : "border-sky-800/60 bg-sky-950/40 text-sky-200"}`}>{children}</div>;
}

export function Table({ cols, rows, dense }: { cols: { key: string; label: string; num?: boolean; fmt?: (v: any, r: any) => ReactNode }[]; rows: any[]; dense?: boolean }) {
  return <div className="overflow-auto"><table className="w-full text-[12px]">
    <thead><tr className="text-slate-400 border-b border-slate-700">{cols.map((c) => <th key={c.key} className={`px-2 py-1 font-medium ${c.num ? "text-right" : "text-left"}`}>{c.label}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-slate-800/80 hover:bg-slate-800/40">{cols.map((c) => <td key={c.key} className={`px-2 ${dense ? "py-0.5" : "py-1"} ${c.num ? "text-right num" : ""}`}>{c.fmt ? c.fmt(r[c.key], r) : c.num ? fmt(r[c.key]) : r[c.key]}</td>)}</tr>)}</tbody>
  </table></div>;
}

export function Tabs({ tabs, value, onChange }: { tabs: { key: string; label: string }[]; value: string; onChange: (k: string) => void }) {
  return <div className="flex flex-wrap gap-1 mb-3">{tabs.map((t) => <button key={t.key} className={`btn ${value === t.key ? "btn-on" : ""}`} onClick={() => onChange(t.key)}>{t.label}</button>)}</div>;
}

export function ProgressBar({ p }: { p: { done: number; total: number; label: string } | null }) {
  if (!p) return null;
  return <div className="text-[12px] text-slate-400"><div className="h-1.5 bg-slate-800 rounded"><div className="h-1.5 bg-cyan-500 rounded" style={{ width: `${(100 * p.done) / p.total}%` }} /></div>Running rigorous flowsheet: {p.label} ({p.done}/{p.total})</div>;
}

export function Badge({ status }: { status: string }) {
  const c = status === "code-verified" ? "border-emerald-600 text-emerald-300" : status === "trend-validated" ? "border-sky-600 text-sky-300" : "border-amber-600 text-amber-300";
  return <span className={`chip ${c}`}>{status}</span>;
}
