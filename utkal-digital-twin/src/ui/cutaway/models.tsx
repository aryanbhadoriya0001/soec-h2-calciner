/**
 * Animated cutaway models. Each reads live simulator values in its render loop (getState),
 * so levels, speeds, flames and fouling follow the simulation. Geometry is schematic, not to scale.
 */
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { ScreenLabel } from './labels';
import * as THREE from 'three';
import { useSim } from '../../sim/bridge';
import { useShallow } from 'zustand/react/shallow';

const v = (id: string, d = 0) => {
  const x = useSim.getState().snap?.values[id];
  return Number.isFinite(x) ? (x as number) : d;
};
const on = (k: string) => useSim.getState().snap?.equip[k]?.run ?? true;

const steel = new THREE.MeshStandardMaterial({ color: '#9aa5b1', metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide });
const steelDark = new THREE.MeshStandardMaterial({ color: '#4b5563', metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide });
const cutEdge = new THREE.MeshStandardMaterial({ color: '#f97316', roughness: 0.6, side: THREE.DoubleSide });
const liquor = (c: string, o = 0.35) => new THREE.MeshStandardMaterial({ color: c, transparent: true, opacity: o, roughness: 0.2, side: THREE.DoubleSide, depthWrite: false });
const SPH = new THREE.SphereGeometry(1, 8, 6);
const tmp = new THREE.Object3D();

/** Half cylinder shell (open towards +z so the inside is visible). */
function HalfShell({ r, h, y = 0, mat = steel, cone }: { r: number; h: number; y?: number; mat?: THREE.Material; cone?: number }) {
  return (
    <group position={[0, y, 0]}>
      <mesh material={mat} position={[0, h / 2, 0]}><cylinderGeometry args={[r, r, h, 40, 1, true, Math.PI / 2, Math.PI]} /></mesh>
      <mesh material={cutEdge} position={[0, h / 2, 0]} rotation={[0, 0, 0]}><boxGeometry args={[2 * r + 0.08, h, 0.04]} /></mesh>
      {cone ? <mesh material={mat} position={[0, -cone / 2, 0]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[r, cone, 40, 1, true, Math.PI / 2, Math.PI]} /></mesh> : null}
    </group>
  );
}

/** Half-cylinder of liquid filling to `level` fraction. */
function Fill({ r, h, level, color, opacity }: { r: number; h: number; level: () => number; color: string; opacity?: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => liquor(color, opacity), [color, opacity]);
  useFrame(() => {
    const l = Math.max(0.01, Math.min(1, level()));
    if (ref.current) { ref.current.scale.y = l; ref.current.position.y = (h * l) / 2; }
  });
  return <mesh ref={ref} material={mat}><cylinderGeometry args={[r * 0.98, r * 0.98, h, 40, 1, false, Math.PI / 2, Math.PI]} /></mesh>;
}

/** Instanced particles; fn(i, t, out) places particle i and returns its scale (0 hides it). */
function Particles({ count, color, size, fn, emissive }: { count: number; color: string; size: number; fn: (i: number, t: number, o: THREE.Vector3) => number; emissive?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const mat = useMemo(() => (emissive ? new THREE.MeshBasicMaterial({ color, toneMapped: false }) : new THREE.MeshStandardMaterial({ color, roughness: 0.6 })), [color, emissive]);
  const p = useMemo(() => new THREE.Vector3(), []);
  useFrame((st) => {
    const m = ref.current;
    if (!m) return;
    const t = st.clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      const s = fn(i, t, p);
      tmp.position.copy(p);
      tmp.scale.setScalar(Math.max(0.0001, s * size));
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[SPH, mat, count]} frustumCulled={false} />;
}

function Spin({ speed, axis = 'y', children, position }: { speed: () => number; axis?: 'x' | 'y' | 'z'; children: React.ReactNode; position?: [number, number, number] }) {
  const ref = useRef<THREE.Group>(null);
  const w = useRef(0);
  useFrame((_, dt) => {
    w.current += (speed() - w.current) * Math.min(1, dt);
    if (ref.current) ref.current.rotation[axis] += Math.min(dt, 0.1) * w.current;
  });
  return <group ref={ref} position={position}>{children}</group>;
}

function Tag({ position, children }: { position: [number, number, number]; children: React.ReactNode }) {
  return (
    <ScreenLabel position={position}>
      <div className="pointer-events-none whitespace-nowrap rounded bg-slate-950/80 px-1.5 py-0.5 text-[10px] text-slate-100">{children}</div>
    </ScreenLabel>
  );
}

const rnd = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ---------------------------------------------------------------- digester
export function DigesterCut() {
  const R = 2, H = 10;
  return (
    <group position={[0, -5, 0]}>
      <HalfShell r={R} h={H} />
      <mesh material={steel} position={[0, H, 0]} rotation={[0, 0, 0]}><sphereGeometry args={[R, 32, 12, Math.PI / 2, Math.PI, 0, Math.PI / 2]} /></mesh>
      <Fill r={R} h={H} level={() => 0.86} color="#8b3a1e" opacity={0.45} />
      {/* steam sparger */}
      <mesh material={steelDark} position={[0, 0.6, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[1.2, 0.08, 6, 24]} /></mesh>
      <Particles count={120} color="#f8fafc" size={0.07} emissive fn={(i, t, o) => {
        const s = Math.min(1.5, v('liveSteam', 225) / 225);
        const f = (t * 0.25 * (0.4 + s) + rnd(i, 1)) % 1;
        const a = rnd(i, 2) * Math.PI + Math.PI / 2;
        o.set(Math.cos(a) * 1.2 * (1 - f * 0.4), 0.6 + f * 8, -Math.sin(a) * 1.2 * (1 - f * 0.4) * 0.6);
        return s > 0.02 ? 1 - f * 0.6 : 0;
      }} />
      <Particles count={70} color="#a0522d" size={0.12} fn={(i, t, o) => {
        const f = (t * 0.06 + rnd(i, 3)) % 1;
        const a = rnd(i, 4) * Math.PI + Math.PI / 2;
        const rr = rnd(i, 5) * 1.6;
        o.set(Math.cos(a) * rr, 0.3 + f * 8.3, -Math.sin(a) * rr * 0.5);
        return 1 - f * 0.85; // bauxite particles shrink as gibbsite dissolves
      }} />
      <LiveTag position={[2.8, 8.5, 0]} ids={[['liveSteam', 'live steam', 't/h', 0]]} />
      <LiveTag position={[2.8, 6, 0]} ids={[['digTemp', 'T', 'degC', 1], ['digPress', 'P', 'bar(g)', 2]]} />
      <LiveTag position={[2.8, 3.5, 0]} ids={[['acPreg', 'A/C', '', 3], ['extraction', 'extraction', '%', 1]]} />
      <Tag position={[-3.2, 1, 0]}>slurry in (bottom) → out (top) to flash tanks</Tag>
    </group>
  );
}

function LiveTag({ position, ids }: { position: [number, number, number]; ids: [string, string, string, number][] }) {
  const vals = useSim(useShallow((s) => ids.map(([id]) => s.snap?.values[id])));
  return (
    <Tag position={position}>
      {ids.map(([, label, unit, dec], k) => <span key={label} className="mr-2">{label} <b className="text-emerald-300">{Number.isFinite(vals[k]) ? (vals[k] as number).toFixed(dec) : '--'}</b> {unit}</span>)}
    </Tag>
  );
}

// ---------------------------------------------------------------- precipitator
export function PrecipitatorCut({ tank = 0 }: { tank?: number }) {
  const R = 3, H = 10;
  const ag = `500-AG-${String(tank + 1).padStart(2, '0')}`;
  const settled = () => (useSim.getState().snap?.settled[tank] ?? 0) / 100;
  const running = () => (on(ag) ? 1 : 0);
  return (
    <group position={[0, -5, 0]}>
      <HalfShell r={R} h={H} />
      <Fill r={R} h={H} level={() => 0.95} color="#9ad16b" opacity={0.18} />
      {/* draft tube */}
      <mesh material={steelDark} position={[0, 5, 0]}><cylinderGeometry args={[0.8, 0.8, 7, 24, 1, true, Math.PI / 2, Math.PI]} /></mesh>
      <mesh material={steelDark} position={[0, 5.2, 0]}><cylinderGeometry args={[0.08, 0.08, 10, 8]} /></mesh>
      <Spin speed={() => running() * 4} position={[0, 1.7, 0]}>
        {[0, 1, 2].map((k) => <mesh key={k} rotation={[0.4, (k * 2 * Math.PI) / 3, 0]} material={steel}><boxGeometry args={[1.4, 0.06, 0.35]} /></mesh>)}
      </Spin>
      {/* settled bed */}
      <SettledBed r={R} frac={settled} />
      <Particles count={260} color="#f3f4f6" size={0.07} fn={(i, t, o) => {
        const run = running();
        const st = settled();
        const ph = rnd(i, 1);
        const grow = 0.6 + rnd(i, 2) * 0.8;
        if (run) {
          // up the draft tube, down the annulus
          const f = (t * 0.12 + ph) % 1;
          const a = rnd(i, 3) * Math.PI + Math.PI / 2;
          if (f < 0.5) { const y = 1.5 + (f / 0.5) * 6.5; o.set(Math.cos(a) * 0.5, y, -Math.sin(a) * 0.5 * 0.5); }
          else { const y = 8 - ((f - 0.5) / 0.5) * 6.4; const rr = 1.2 + rnd(i, 4) * 1.6; o.set(Math.cos(a) * rr, y, -Math.sin(a) * rr * 0.5); }
          return grow;
        }
        // agitator stopped: particles fall and pile up on the floor
        const a = rnd(i, 3) * Math.PI + Math.PI / 2;
        const rr = rnd(i, 4) * 2.7;
        const floor = 0.1 + st * 2.5 * rnd(i, 5);
        const y = Math.max(floor, 8.5 - ((t * 0.8 + ph * 8) % 9));
        o.set(Math.cos(a) * rr, i < 260 * Math.min(1, 0.3 + st) ? floor : y, -Math.sin(a) * rr * 0.5);
        return grow;
      }} />
      <LiveTag position={[4, 8.5, 0]} ids={[['fillTemp', 'fill T', 'degC', 1], ['acSpent', 'spent A/C', '', 3]]} />
      <LiveTag position={[4, 6, 0]} ids={[['yield', 'yield', 'kg/m3', 1], ['fines', 'fines', '%', 1]]} />
      <AgitatorTag k={ag} position={[4, 3.5, 0]} tank={tank} />
    </group>
  );
}

function AgitatorTag({ k, position, tank }: { k: string; position: [number, number, number]; tank: number }) {
  const it = useSim((s) => s.snap?.equip[k]);
  const st = useSim((s) => s.snap?.settled[tank] ?? 0);
  const iso = useSim((s) => s.snap?.isolated[tank] ?? false);
  return <Tag position={position}>Tank P{tank + 1}: agitator <b className={it?.run ? 'text-emerald-300' : 'text-rose-400'}>{it?.run ? 'RUN' : it?.failed ? 'FAULT' : 'STOP'}</b> | settled {st.toFixed(0)} %{iso ? ' | ISOLATED (IL-04)' : ''}</Tag>;
}

function SettledBed({ r, frac }: { r: number; frac: () => number }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#e5e7eb', roughness: 1, side: THREE.DoubleSide }), []);
  useFrame(() => {
    const h = Math.max(0.01, frac() * 2.5);
    if (ref.current) { ref.current.scale.y = h; ref.current.position.y = h / 2; }
  });
  return <mesh ref={ref} material={mat}><cylinderGeometry args={[r * 0.97, r * 0.97, 1, 40, 1, false, Math.PI / 2, Math.PI]} /></mesh>;
}

// ---------------------------------------------------------------- thickener / washer / clarifier
export function ThickenerCut({ water }: { water?: boolean }) {
  const R = 6, H = 3;
  const bed = () => (water ? 0.25 : v('bedLevel', 50) / 100);
  return (
    <group position={[0, -2, 0]}>
      <HalfShell r={R} h={H} cone={1.6} />
      <Fill r={R} h={H} level={() => 0.92} color={water ? '#60a5fa' : '#b45309'} opacity={0.15} />
      <MudBed r={R} frac={bed} color={water ? '#94a3b8' : '#7f1d1d'} />
      {/* feedwell */}
      <mesh material={steelDark} position={[0, 2.2, 0]}><cylinderGeometry args={[0.9, 0.9, 1.4, 24, 1, true]} /></mesh>
      {/* rake */}
      <Spin speed={() => 0.25} position={[0, 0.15, 0]}>
        {[0, Math.PI].map((a) => <mesh key={a} rotation={[0, a, -0.12]} position={[Math.cos(a) * 2.8, 0, -Math.sin(a) * 2.8]} material={steel}><boxGeometry args={[5.6, 0.12, 0.25]} /></mesh>)}
        <mesh material={steel} position={[0, 1.6, 0]}><cylinderGeometry args={[0.12, 0.12, 3.4, 8]} /></mesh>
      </Spin>
      {/* overflow launder */}
      <mesh material={steelDark} position={[0, H - 0.1, 0]} rotation={[Math.PI / 2, 0, 0]}><torusGeometry args={[R - 0.3, 0.12, 6, 48, Math.PI]} /></mesh>
      <Particles count={220} color={water ? '#cbd5e1' : '#991b1b'} size={0.06} fn={(i, t, o) => {
        const f = (t * 0.1 + rnd(i, 1)) % 1;
        const a = rnd(i, 2) * Math.PI + Math.PI / 2;
        const rr = 0.4 + f * (R - 1) * rnd(i, 3);
        const floor = bed() * 2.2 * (1 - rr / R) + 0.1;
        o.set(Math.cos(a) * rr, Math.max(floor, 2.2 - f * 2.4), -Math.sin(a) * rr * 0.5);
        return 1;
      }} />
      <Particles count={60} color="#d9f99d" size={0.05} emissive fn={(i, t, o) => {
        const f = (t * 0.15 + rnd(i, 4)) % 1;
        const a = rnd(i, 5) * Math.PI + Math.PI / 2;
        const rr = 1 + f * (R - 1.4);
        o.set(Math.cos(a) * rr, 2.75, -Math.sin(a) * rr * 0.5);
        return 1;
      }} />
      {!water && <LiveTag position={[0, 4.6, 0]} ids={[['bedLevel', 'bed', '%', 0], ['rakeTorque', 'torque', '%', 0], ['ofSolids', 'overflow', 'mg/L', 0]]} />}
      <Tag position={[-6.5, 3.1, 0]}>clear overflow</Tag>
      <Tag position={[0, -1.9, 0]}>underflow (mud)</Tag>
    </group>
  );
}

function MudBed({ r, frac, color }: { r: number; frac: () => number; color: string }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 1, transparent: true, opacity: 0.85, side: THREE.DoubleSide }), [color]);
  useFrame(() => {
    const h = Math.max(0.05, frac() * 2.4);
    if (ref.current) { ref.current.scale.y = h; ref.current.position.y = h / 2; }
  });
  return <mesh ref={ref} material={mat}><cylinderGeometry args={[r * 0.97, r * 0.97, 1, 40, 1, false, Math.PI / 2, Math.PI]} /></mesh>;
}

// ---------------------------------------------------------------- generic tank
export function TankCut({ levelVar, color, agitated, label }: { levelVar?: string; color: string; agitated?: boolean; label: string }) {
  const R = 3, H = 7;
  return (
    <group position={[0, -3.5, 0]}>
      <HalfShell r={R} h={H} />
      <Fill r={R} h={H} level={() => (levelVar ? v(levelVar, 60) / 100 : 0.6)} color={color} opacity={0.4} />
      {agitated && (
        <>
          <mesh material={steel} position={[0, 4, 0]}><cylinderGeometry args={[0.07, 0.07, 7, 8]} /></mesh>
          <Spin speed={() => 3} position={[0, 1, 0]}>
            {[0, 1, 2, 3].map((k) => <mesh key={k} rotation={[0, (k * Math.PI) / 2, 0.5]} material={steel}><boxGeometry args={[1.6, 0.05, 0.3]} /></mesh>)}
          </Spin>
        </>
      )}
      {levelVar ? <LiveTag position={[4, 5, 0]} ids={[[levelVar, 'level', '%', 0]]} /> : null}
      <Tag position={[4, 3, 0]}>{label}</Tag>
    </group>
  );
}

// ---------------------------------------------------------------- multi-effect evaporator
const N_EFF = 5;
export function evapEffects(vals: Record<string, number> | undefined) {
  const steam = vals?.evapSteam ?? 137;
  const econ = vals?.economy ?? 4.25;
  const tCond = (vals?.cwReturn ?? 39) + 12; // last-effect vapour condenses above CW return
  const tSteam = 155; // illustrative live-steam saturation temperature [A]
  const dT = (tSteam - tCond) / N_EFF;
  const perEff = (steam * econ) / N_EFF;
  return Array.from({ length: N_EFF }, (_, i) => ({
    n: i + 1,
    tShell: tSteam - i * dT,
    tLiquor: tSteam - (i + 1) * dT + 4,
    evap: perEff,
    pAbs: ((): number => { const t = tSteam - (i + 1) * dT; return 10 ** (8.14019 - 1810.94 / (244.485 + t)) / 750.062; })(),
  }));
}

export function EvaporatorCut({ onPick, picked }: { onPick?: (n: number) => void; picked?: number }) {
  const vals = useSim((s) => s.snap?.values);
  const effects = evapEffects(vals);
  const rate = () => Math.min(1.6, v('evapSteam', 137) / 137);
  return (
    <group position={[-7, -4, 0]}>
      {effects.map((e, i) => {
        const x = i * 3.2;
        const hot = new THREE.Color().setHSL(0.02 + i * 0.03, 0.8, 0.5);
        return (
          <group key={i} position={[x, 0, 0]} onClick={(ev) => { ev.stopPropagation(); onPick?.(e.n); }}>
            <HalfShell r={1} h={7} mat={picked === e.n ? cutEdge : steel} />
            {[-0.5, 0, 0.5].map((tx) => <mesh key={tx} material={steelDark} position={[tx, 3.5, -0.2]}><cylinderGeometry args={[0.12, 0.12, 5.5, 8, 1, true]} /></mesh>)}
            <Particles count={30} color="#8b5cf6" size={0.06} fn={(k, t, o) => {
              const f = (t * 0.35 * rate() + rnd(k + i * 50, 1)) % 1;
              const tx = [-0.5, 0, 0.5][k % 3];
              o.set(tx + 0.13, 6.2 - f * 5.5, -0.2);
              return rate() > 0.02 ? 1 : 0;
            }} />
            {i < effects.length - 1 && (
              <Particles count={14} color="#f8fafc" size={0.09} emissive fn={(k, t, o) => {
                const f = (t * 0.5 * rate() + k / 14) % 1;
                o.set(f * 3.2, 7.4 + Math.sin(f * Math.PI) * 0.8, 0);
                return rate() > 0.02 ? 1 - Math.abs(f - 0.5) : 0;
              }} />
            )}
            <mesh position={[0, 7.6, 0]}><sphereGeometry args={[0.18, 8, 6]} /><meshBasicMaterial color={hot} /></mesh>
            <ScreenLabel position={[0, -0.9, 0]}>
              <button data-testid={`evap-effect-${e.n}`} onClick={() => onPick?.(e.n)} className="pointer-events-auto whitespace-nowrap rounded bg-slate-950/85 px-1.5 py-0.5 text-[10px] text-slate-100 hover:bg-cyan-800">
                E{e.n} {e.tShell.toFixed(0)}→{e.tLiquor.toFixed(0)} degC
              </button>
            </ScreenLabel>
          </group>
        );
      })}
      {/* condenser */}
      <group position={[N_EFF * 3.2, 0, 0]}>
        <HalfShell r={0.9} h={5} mat={steelDark} />
        <Particles count={30} color="#14b8a6" size={0.07} emissive fn={(k, t, o) => {
          const f = (t * 0.4 + k / 30) % 1;
          o.set(-0.4 + (k % 3) * 0.4, 0.5 + f * 4, 0);
          return 1;
        }} />
        <Tag position={[0, -0.9, 0]}>Condenser (CW)</Tag>
      </group>
      <LiveTag position={[-1.5, 8.6, 0]} ids={[['evapSteam', 'live steam', 't/h', 0], ['economy', 'economy', 't/t', 2]]} />
    </group>
  );
}

// ---------------------------------------------------------------- shell-and-tube heater
export function HeaterCut() {
  const L = 12, R = 1.6;
  const foul = () => v('fouling', 10) / 100;
  return (
    <group rotation={[0, 0, Math.PI / 2]} position={[0, 0, 0]}>
      <HalfShell r={R} h={L} y={-L / 2} />
      {[-0.9, -0.3, 0.3, 0.9].flatMap((x) => [0.4, -0.4].map((z) => [x, z])).map(([x, z], k) => (
        <group key={k} position={[x, 0, z * 0.6]}>
          <mesh material={steel}><cylinderGeometry args={[0.18, 0.18, L, 10, 1, true]} /></mesh>
          <ScaleLayer foul={foul} />
        </group>
      ))}
      <Particles count={140} color="#a0442a" size={0.06} fn={(i, t, o) => {
        const f = (t * 0.3 * Math.min(1.5, v('liquorFlow', 3066) / 3066) + rnd(i, 1)) % 1;
        const xs = [-0.9, -0.3, 0.3, 0.9], zs = [0.24, -0.24];
        o.set(xs[i % 4], -L / 2 + f * L, zs[Math.floor(i / 4) % 2]);
        return 1;
      }} />
      <Particles count={60} color="#f8fafc" size={0.09} emissive fn={(i, t, o) => {
        const f = (t * 0.2 + rnd(i, 2)) % 1;
        const a = rnd(i, 3) * Math.PI + Math.PI / 2;
        o.set(Math.cos(a) * 1.35, L / 2 - f * L, -Math.sin(a) * 1.35 * 0.6);
        return 1 - f * 0.7;
      }} />
      <group rotation={[0, 0, -Math.PI / 2]}>
        <LiveTag position={[0, 3, 0]} ids={[['preheatT', 'slurry out', 'degC', 1], ['fouling', 'fouling', '%', 0]]} />
        <Tag position={[0, -2.6, 0]}>flash vapour in shell (white) | slurry in tubes (brown) | scale layer grows with fouling</Tag>
      </group>
    </group>
  );
}

function ScaleLayer({ foul }: { foul: () => number }) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d6d3d1', roughness: 1, side: THREE.DoubleSide }), []);
  useFrame(() => {
    const s = 1 - Math.min(0.85, foul() * 1.2);
    if (ref.current) ref.current.scale.set(s, 1, s);
  });
  return <mesh ref={ref} material={mat}><cylinderGeometry args={[0.17, 0.17, 11.9, 10, 1, true]} /></mesh>;
}

// ---------------------------------------------------------------- ball mill
export function MillCut({ which = 'A' }: { which?: string }) {
  const R = 2.5, L = 7;
  const running = () => (on(`200-ML-01${which}`) ? 1 : 0);
  return (
    <group>
      <group rotation={[0, 0, Math.PI / 2]}>
        <Spin speed={() => running() * 1.4} axis="y">
          <HalfShell r={R} h={L} y={-L / 2} />
          {Array.from({ length: 10 }, (_, k) => <mesh key={k} material={steelDark} position={[Math.cos((k * Math.PI) / 10 + Math.PI / 2) * (R - 0.1), 0, -Math.sin((k * Math.PI) / 10 + Math.PI / 2) * (R - 0.1)]}><boxGeometry args={[0.15, L, 0.15]} /></mesh>)}
        </Spin>
      </group>
      <Particles count={160} color="#cbd5e1" size={0.25} fn={(i, t, o) => {
        const run = running();
        const z = (rnd(i, 1) - 0.5) * L * 0.9;
        if (!run) { o.set(z, -R + 0.4 + rnd(i, 2) * 1.2, (rnd(i, 3) - 0.5) * 2); return 1; }
        // cascading charge: balls lifted on the rising side then tumble down
        const f = (t * 0.45 + rnd(i, 2)) % 1;
        const r = R - 0.35 - rnd(i, 4) * 1.4;
        let a: number;
        let y: number;
        let x: number;
        if (f < 0.6) { a = -Math.PI / 2 - 0.9 + (f / 0.6) * 2.2; y = Math.sin(a) * r; x = Math.cos(a) * r; }
        else { const g = (f - 0.6) / 0.4; a = -Math.PI / 2 + 1.3; x = Math.cos(a) * r * (1 - g) + (-r * 0.6) * g; y = Math.sin(a) * r * (1 - g) + (-r * 0.7) * g; }
        o.set(z, y, x * 0.6);
        return 1;
      }} />
      <LiveTag position={[0, 3.6, 0]} ids={[['millFeed', 'feed', 't/h', 0], ['millsRunning', 'mills running', '', 0]]} />
    </group>
  );
}

// ---------------------------------------------------------------- gas suspension calciner
export function GSCCut({ line = 0 }: { line?: number }) {
  const L = ['A', 'B', 'C'][line] ?? 'A';
  const running = () => (on(`700-CL-01${L}`) && on(`700-FN-01${L}`) ? 1 : 0);
  const flame = useRef<THREE.Mesh>(null);
  const flameMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ff8a1a', transparent: true, opacity: 0.85, toneMapped: false }), []);
  useFrame((st) => {
    const k = running() * Math.max(0, (v('calcTemp', 1000) - 400) / 600);
    if (flame.current) {
      const s = 0.2 + 0.8 * k * (0.9 + 0.1 * Math.sin(st.clock.elapsedTime * 17));
      flame.current.scale.set(s, s * (1 + 0.15 * Math.sin(st.clock.elapsedTime * 9)), s);
      flameMat.opacity = 0.15 + 0.75 * k;
    }
  });
  const cyc = (x: number, y: number, label: string) => (
    <group position={[x, y, 0]}>
      <HalfShell r={0.8} h={1.4} />
      <mesh material={steel} position={[0, -0.6, 0]} rotation={[Math.PI, 0, 0]}><coneGeometry args={[0.8, 1.6, 24, 1, true, Math.PI / 2, Math.PI]} /></mesh>
      <Tag position={[1.6, 0.6, 0]}>{label}</Tag>
    </group>
  );
  return (
    <group position={[0, -6, 0]}>
      {/* venturi dryer and preheat cyclones */}
      {cyc(-3, 10, 'P01 dryer cyclone')}
      {cyc(0, 8, 'P02 preheat')}
      {/* furnace */}
      <group position={[0, 2, 0]}>
        <HalfShell r={1.3} h={4} mat={steelDark} />
        <mesh ref={flame} material={flameMat} position={[0, 1.2, 0]}><coneGeometry args={[0.7, 2.6, 16]} /></mesh>
        <Tag position={[2.6, 2, 0]}>P04 furnace</Tag>
      </group>
      {cyc(3, 4.5, 'P03 separation')}
      {cyc(3, 0.5, 'C01-C04 coolers')}
      <Particles count={200} color="#f8fafc" size={0.06} emissive fn={(i, t, o) => {
        if (!running()) { o.set(0, -1, 0); return 0; }
        const f = (t * 0.18 + rnd(i, 1)) % 1;
        // path: dryer (top-left) -> P02 -> furnace -> P03 -> coolers
        const pts = [[-3, 12], [-3, 9], [0, 9.5], [0, 7], [0, 5.5], [0, 2.2], [3, 5.5], [3, 3.7], [3, 1.5], [3, -0.5]];
        const s = f * (pts.length - 1);
        const k = Math.floor(s), g = s - k;
        const a = pts[k], b = pts[Math.min(k + 1, pts.length - 1)];
        o.set(a[0] + (b[0] - a[0]) * g + (rnd(i, 2) - 0.5) * 0.5, a[1] + (b[1] - a[1]) * g, (rnd(i, 3) - 0.5) * 0.4);
        return 1;
      }} />
      <LiveTag position={[-4.5, 3, 0]} ids={[['calcTemp', 'T', 'degC', 0], ['loi', 'LOI', '%', 2], ['alpha', 'alpha', '%', 1]]} />
      <LiveTag position={[-4.5, 1.5, 0]} ids={[['fuelPerT', 'fuel', 'GJ/t', 2], ['o2', 'O2', '%', 1]]} />
      <Tag position={[-4.5, 12.5, 0]}>hydrate in (top) → alumina out (bottom). Schematic flow, not to scale.</Tag>
    </group>
  );
}

// ---------------------------------------------------------------- cooling tower cell
export function CoolingTowerCut() {
  const rate = () => Math.min(1.3, v('cwFlow', 12000) / 12000);
  return (
    <group position={[0, -4, 0]}>
      <mesh material={liquor('#64748b', 0.25)} position={[0, 3.5, 0]}><boxGeometry args={[7, 7, 5]} /></mesh>
      <mesh material={steelDark} position={[0, 7.5, 0]}><cylinderGeometry args={[2.2, 2.5, 1.5, 24, 1, true]} /></mesh>
      <Spin speed={() => rate() * 8} position={[0, 7.6, 0]}>
        {[0, 1, 2, 3].map((k) => <mesh key={k} rotation={[0, (k * Math.PI) / 2, 0.15]} material={steel}><boxGeometry args={[4, 0.05, 0.5]} /></mesh>)}
      </Spin>
      <mesh material={liquor('#14b8a6', 0.5)} position={[0, 0.3, 0]}><boxGeometry args={[6.8, 0.6, 4.8]} /></mesh>
      <Particles count={200} color="#5eead4" size={0.05} emissive fn={(i, t, o) => {
        const f = (t * 0.6 * rate() + rnd(i, 1)) % 1;
        o.set((rnd(i, 2) - 0.5) * 6, 5.5 - f * 5, (rnd(i, 3) - 0.5) * 4);
        return 1;
      }} />
      <Particles count={60} color="#f1f5f9" size={0.12} fn={(i, t, o) => {
        const f = (t * 0.3 + rnd(i, 4)) % 1;
        o.set((rnd(i, 5) - 0.5) * 4, 1 + f * 9, (rnd(i, 6) - 0.5) * 3);
        return 0.6 + f;
      }} />
      <LiveTag position={[5, 6, 0]} ids={[['cwFlow', 'CW', 'm3/h', 0], ['cwReturn', 'return', 'degC', 1]]} />
      <Tag position={[5, 3.5, 0]}>hot water sprays down, air drawn up by the fan</Tag>
    </group>
  );
}

// ---------------------------------------------------------------- rotary drum filter
export function DrumFilterCut() {
  const R = 2, L = 5;
  return (
    <group>
      <mesh material={liquor('#f3e5ab', 0.6)} position={[0, -1.4, 0]}><boxGeometry args={[L + 0.4, 1.4, 4.6]} /></mesh>
      <group rotation={[0, 0, Math.PI / 2]}>
        <Spin speed={() => Math.min(1.2, v('hydratePH', 240) / 240) * 0.6} axis="y">
          <mesh material={steel}><cylinderGeometry args={[R, R, L, 32, 1, true]} /></mesh>
          <mesh material={new THREE.MeshStandardMaterial({ color: '#f5f5f4', roughness: 1, side: THREE.DoubleSide })}>
            <cylinderGeometry args={[R + 0.06, R + 0.06, L * 0.96, 32, 1, true, 0, Math.PI * 1.3]} />
          </mesh>
        </Spin>
      </group>
      <LiveTag position={[0, 3, 0]} ids={[['hydrateRate', 'hydrate', 't/h', 0]]} />
      <Tag position={[0, -2.6, 0]}>vacuum pulls liquor through the cloth; cake is washed and discharged</Tag>
    </group>
  );
}
