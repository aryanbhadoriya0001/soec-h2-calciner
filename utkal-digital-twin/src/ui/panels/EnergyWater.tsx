import { useSim } from '../../sim/bridge';
import { Bar, ILLUSTRATIVE, Reading, Section } from '../common';
import { Sankey } from '../Sankey';
import { MiniTrend } from '../TrendPanel';

const H = 2.75; // GJ per t steam delivered [A]

export function EnergyPanel() {
  const v = useSim((s) => s.snap?.values);
  if (!v) return null;
  const react = 1.817 * v.production; // GJ/h theoretical calcination enthalpy (docs/07 C2)
  return (
    <div data-testid="energy-panel">
      <h2 className="mb-1 text-base font-semibold text-white">Energy balance</h2>
      <p className="mb-2 text-[11px] text-slate-400">Live, GJ/h. Steam valued at {H} GJ/t delivered, boiler efficiency 85 % [A]. Flow lines in 3D show steam, condensate and cooling water only.</p>
      <Sankey unit="GJ/h" nodes={[
        { id: 'coal', label: 'Coal', col: 0, color: '#78716c' },
        { id: 'gas', label: 'Calciner fuel', col: 0, color: '#f97316' },
        { id: 'boil', label: 'Boilers', col: 1, color: '#94a3b8' },
        { id: 'calc', label: 'Calciners', col: 1, color: '#fb923c' },
        { id: 'dig', label: 'Digestion', col: 2, color: '#ef4444' },
        { id: 'evap', label: 'Evaporation', col: 2, color: '#a78bfa' },
        { id: 'oth', label: 'Other steam', col: 2, color: '#64748b' },
        { id: 'bl', label: 'Boiler loss', col: 2, color: '#334155' },
        { id: 'rx', label: 'Calcination rx', col: 2, color: '#fde68a' },
        { id: 'cl', label: 'Calciner loss', col: 2, color: '#9a3412' },
      ]} links={[
        { from: 'coal', to: 'boil', value: v.steamFuel },
        { from: 'gas', to: 'calc', value: v.calcFuel },
        { from: 'boil', to: 'dig', value: v.liveSteam * H },
        { from: 'boil', to: 'evap', value: v.evapSteam * H },
        { from: 'boil', to: 'oth', value: v.otherSteam * H },
        { from: 'boil', to: 'bl', value: v.steamFuel - v.steamSupply * H },
        { from: 'calc', to: 'rx', value: Math.min(react, v.calcFuel) },
        { from: 'calc', to: 'cl', value: Math.max(0, v.calcFuel - react) },
      ]} />
      <Section title="Key figures">
        <Reading id="energyTotal" />
        <Reading id="fuelPerT" />
        <Reading id="production" />
        <Reading id="steamSupply" />
        <Reading id="headerP" />
        <Reading id="powerNet" />
      </Section>
      <Section title="Steam users (t/h)">
        <Bar label="Digestion live steam" value={v.liveSteam} max={v.steamCap || 480} color="#ef4444" unit="t/h" />
        <Bar label="Evaporation" value={v.evapSteam} max={v.steamCap || 480} color="#a78bfa" unit="t/h" />
        <Bar label="Other users" value={v.otherSteam} max={v.steamCap || 480} color="#64748b" unit="t/h" />
        <Bar label="Boiler capacity" value={v.steamCap} max={480} color="#0ea5e9" unit="t/h" />
      </Section>
      <Section title="Power (MW)">
        <Bar label="Turbine generation" value={v.gen} max={100} color="#22c55e" unit="MW" dec={1} />
        <Bar label="Plant load" value={v.power} max={100} color="#f59e0b" unit="MW" dec={1} />
        <Bar label="Coal" value={v.coal} max={150} color="#78716c" unit="t/h" />
      </Section>
      <MiniTrend id="energyTotal" window={21600} color="#f97316" height={90} />
      <Section title="Things to try">
        <ul className="list-disc pl-4">
          <li>Lower PDS temperature to 88 degC and run x600: watch fouling, live steam and GJ/t climb.</li>
          <li>Raise calciner temperature to 1,080 degC: fuel per tonne rises, LOI falls.</li>
          <li>Trip a boiler (Troubleshooting SC-04): steam is shed from evaporation first.</li>
        </ul>
      </Section>
      <p className="text-[10px] text-slate-500">{ILLUSTRATIVE} Theoretical calcination enthalpy 1.82 GJ/t Al2O3 from docs/07 (C2).</p>
    </div>
  );
}

export function WaterPanel() {
  const v = useSim((s) => s.snap?.values);
  if (!v) return null;
  const acc = v.wIn - v.wOut;
  return (
    <div data-testid="water-panel">
      <h2 className="mb-1 text-base font-semibold text-white">Water balance</h2>
      <p className="mb-2 text-[11px] text-slate-400">Liquor-circuit water, t/h (about m3/h). If water in exceeds water out, liquor inventory rises and caustic is diluted.</p>
      <Sankey unit="t/h" nodes={[
        { id: 'fresh', label: 'Fresh wash', col: 0, color: '#38bdf8' },
        { id: 'cond', label: 'Condensate reuse', col: 0, color: '#0ea5e9' },
        { id: 'baux', label: 'Bauxite moisture', col: 0, color: '#c47a3a' },
        { id: 'naoh', label: 'Make-up water', col: 0, color: '#a78bfa' },
        { id: 'liq', label: 'Liquor circuit', col: 1, color: '#8b5cf6' },
        { id: 'ev', label: 'Evaporated', col: 2, color: '#f8fafc' },
        { id: 'cake', label: 'Residue cake', col: 2, color: '#7f1d1d' },
        { id: 'hyd', label: 'With hydrate', col: 2, color: '#f3e5ab' },
        { id: 'acc', label: 'Accumulating', col: 2, color: '#ef4444' },
      ]} links={[
        { from: 'fresh', to: 'liq', value: v.processFresh },
        { from: 'cond', to: 'liq', value: v.condReuse },
        { from: 'baux', to: 'liq', value: 0.08 * v.digFeedTrue },
        { from: 'naoh', to: 'liq', value: v.naoh },
        { from: 'liq', to: 'ev', value: v.evapWater },
        { from: 'liq', to: 'cake', value: v.cakeWater },
        { from: 'liq', to: 'hyd', value: v.hydrateWater },
        { from: 'liq', to: 'acc', value: Math.max(0, acc) },
      ]} />
      <Section title="Liquor circuit">
        <Reading id="liquorLevel" />
        <Reading id="caustic" />
        <Reading id="evapWater" />
        <div className="flex py-0.5"><span className="flex-1">Net accumulation</span><span className={`mono ${Math.abs(acc) > 20 ? 'text-amber-300' : 'text-emerald-300'}`}>{acc.toFixed(1)}</span><span className="w-14 pl-2 text-[10px] text-slate-500">m3/h</span></div>
      </Section>
      <Section title="Site raw water (t/h)">
        <Bar label="Process make-up" value={v.processFresh} max={v.rawWater * 1.1} color="#38bdf8" unit="t/h" />
        <Bar label="Cooling-tower make-up" value={v.ctMakeup} max={v.rawWater * 1.1} color="#14b8a6" unit="t/h" />
        <Bar label="Boiler make-up" value={v.boilerMakeup} max={v.rawWater * 1.1} color="#94a3b8" unit="t/h" />
        <Reading id="waterPerT" />
      </Section>
      <MiniTrend id="liquorLevel" window={21600} color="#8b5cf6" height={90} />
      <Section title="Note on water figures">
        <p>Theoretical (chemistry) water is not plant water use: in the Bayer process water is mostly a carrier and is recycled. The fresh-water figure here is a model result [A]; it is not a published Utkal number.</p>
      </Section>
      <p className="text-[10px] text-slate-500">{ILLUSTRATIVE}</p>
    </div>
  );
}
