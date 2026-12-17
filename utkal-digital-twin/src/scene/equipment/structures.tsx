import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MAT, colorMat } from '../materials';
import { Ladder, Plume, SteelFrame } from '../parts';
import { Tank } from './vessels';
import { usePlant } from '../../state/store';
import { useSim } from '../../sim/bridge';
import { activity, useUnit } from '../simLink';

type D = Record<string, number>;

export function Building({ dims, color = '#64748b' }: { dims: D; color?: string }) {
  const { w, l, h } = dims;
  return (
    <group>
      <mesh position={[0, h / 2, 0]} material={colorMat(color, 0.8)} castShadow receiveShadow><boxGeometry args={[w, h, l]} /></mesh>
      <mesh position={[0, h * 0.66, 0]} material={MAT.dark}><boxGeometry args={[w + 0.1, Math.min(1.6, h * 0.08), l + 0.1]} /></mesh>
      <mesh position={[0, h + 0.3, 0]} material={MAT.roof} castShadow><boxGeometry args={[w + 0.6, 0.6, l + 0.6]} /></mesh>
    </group>
  );
}

/** Bank of horizontal shell-and-tube heaters stacked in a steel structure (heaters along x). */
export function HeaterBank({ dims }: { dims: D }) {
  const { n, d, l } = dims;
  const levels = Math.ceil(n / 2);
  const H = 3.4;
  return (
    <group>
      <SteelFrame w={l + 4} l={8} h={levels * H} levels={levels} bay={6} floors />
      {Array.from({ length: n }, (_, k) => {
        const lvl = Math.floor(k / 2);
        const z = k % 2 === 0 ? -2 : 2;
        const y = (lvl === 0 ? 0 : lvl * H) + 0.6 + d / 2;
        return (
          <group key={k} position={[0, y, z]}>
            <mesh rotation={[0, 0, Math.PI / 2]} material={MAT.cladding} castShadow><cylinderGeometry args={[d / 2, d / 2, l, 20]} /></mesh>
            <mesh position={[l / 2 + 0.4, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={MAT.structure}><cylinderGeometry args={[d / 2 + 0.1, d / 2 + 0.1, 0.8, 20]} /></mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Open-sided shed with vertical pressure vessels (security filters). */
export function VesselShed({ dims }: { dims: D }) {
  const { w, l, h, n, vd, vh } = dims;
  const perRow = Math.ceil(n / 2);
  return (
    <group>
      <SteelFrame w={w} l={l} h={h} levels={1} floors={false} bay={8} />
      <mesh position={[0, h + 0.4, 0]} material={MAT.roof} castShadow><boxGeometry args={[w + 2, 0.5, l + 2]} /></mesh>
      {Array.from({ length: n }, (_, i) => {
        const x = -w / 2 + ((i % perRow) + 0.5) * (w / perRow);
        const z = i < perRow ? -l / 4 : l / 4;
        return (
          <group key={i} position={[x, 0, z]}>
            <Tank dims={{ d: vd, h: vh - 2, elev: 2, dome: 1 }} mat={MAT.tankWhite} />
          </group>
        );
      })}
    </group>
  );
}

function Cyclone({ r, h, position, mat = MAT.steel }: { r: number; h: number; position: [number, number, number]; mat?: THREE.Material }) {
  return (
    <group position={position}>
      <mesh position={[0, h * 0.2, 0]} material={mat} castShadow><cylinderGeometry args={[r, r, h * 0.4, 20]} /></mesh>
      <mesh position={[0, -h * 0.3, 0]} rotation={[Math.PI, 0, 0]} material={mat} castShadow><coneGeometry args={[r, h * 0.6, 20]} /></mesh>
      <mesh position={[0, h * 0.45, 0]} material={MAT.steel}><cylinderGeometry args={[r * 0.4, r * 0.4, h * 0.25, 12]} /></mesh>
    </group>
  );
}

/** Hydrocyclone cluster on a steel structure. */
export function CycloneStructure({ dims }: { dims: D }) {
  const { w, l, h } = dims;
  return (
    <group>
      <SteelFrame w={w} l={l} h={h} levels={2} bay={7} />
      <mesh position={[0, h + 2, 0]} material={MAT.steel} castShadow><cylinderGeometry args={[1.6, 1.6, 3.5, 20]} /></mesh>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return (
          <group key={i} position={[Math.cos(a) * 3.6, h + 2.4, Math.sin(a) * 3.6]} rotation={[Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35]}>
            <Cyclone r={0.45} h={3.5} position={[0, 0, 0]} mat={MAT.tankWhite} />
          </group>
        );
      })}
    </group>
  );
}

/** Gas suspension calciner tower: stacked cyclones, furnace, holding vessel, coolers. */
export function GSC({ dims }: { dims: D }) {
  const { w, l, h } = dims;
  const animate = usePlant((s) => s.animate);
  const unit = useUnit();
  const light = useRef<THREE.PointLight>(null);
  const glow = useRef<THREE.MeshStandardMaterial>(null);
  useFrame((st) => {
    const on = activity(unit?.tag, unit?.idx ?? 0);
    const tc = useSim.getState().snap?.values.calcTemp ?? 1000;
    const k = on * Math.max(0, (tc - 400) / 600) * (0.9 + 0.1 * Math.sin(st.clock.elapsedTime * 13));
    if (light.current) light.current.intensity = 600 * k;
    if (glow.current) glow.current.emissiveIntensity = 2.5 * k;
  });
  const q = w / 4;
  return (
    <group>
      <SteelFrame w={w} l={l} h={h} levels={6} bay={6.5} />
      {/* top: hydrate feed bin and first dryer cyclone P01 */}
      <mesh position={[0, h + 4, 0]} material={MAT.tankWhite} castShadow><cylinderGeometry args={[3, 3, 8, 20]} /></mesh>
      <Cyclone r={3.4} h={16} position={[-q, h - 8, -q]} />
      <Cyclone r={3.4} h={16} position={[q, h - 22, -q]} />
      {/* venturi flash dryer duct */}
      <mesh position={[-w / 2 + 2, h * 0.55, q]} material={MAT.steel} castShadow><cylinderGeometry args={[1.6, 1.6, h * 0.7, 16]} /></mesh>
      {/* calcining furnace P04 with burner zone */}
      <mesh position={[0, h * 0.42, q]} material={MAT.steel} castShadow><cylinderGeometry args={[3.4, 3.4, 22, 24]} /></mesh>
      <mesh position={[0, h * 0.42 - 10, q]} material={MAT.refractory}><cylinderGeometry args={[3.5, 3.5, 2.5, 24]} /></mesh>
      {animate && <pointLight ref={light} position={[0, h * 0.42 - 12, q + 6]} color="#ff7a1a" intensity={600} distance={45} decay={2} />}
      {/* burner peep-hole glow */}
      <mesh position={[0, h * 0.42 - 10, q + 3.52]}>
        <boxGeometry args={[1.4, 0.9, 0.1]} />
        <meshStandardMaterial ref={glow} color="#331100" emissive="#ff6a00" emissiveIntensity={2.5} toneMapped={false} />
      </mesh>
      {/* holding vessel */}
      <mesh position={[q, h * 0.35, q]} material={MAT.steel} castShadow><cylinderGeometry args={[2.6, 2.6, 10, 20]} /></mesh>
      {/* cyclone coolers C01-C04 */}
      <Cyclone r={2.6} h={12} position={[-q, h * 0.28, -q]} />
      <Cyclone r={2.6} h={12} position={[q, h * 0.22, -q]} />
      <Cyclone r={2.4} h={11} position={[-q, h * 0.12, q * 0.2]} />
      <Cyclone r={2.4} h={11} position={[q, h * 0.08, -q * 0.2]} />
      {/* fluid-bed cooler at grade */}
      <mesh position={[0, 3, l / 2 + 5]} material={MAT.steel} castShadow><boxGeometry args={[w * 0.8, 6, 7]} /></mesh>
      {/* main gas duct to ESP */}
      <mesh position={[w / 2 + 4, h - 10, -q]} rotation={[0, 0, Math.PI / 2]} material={MAT.steel}><cylinderGeometry args={[2, 2, 10, 16]} /></mesh>
      <mesh position={[w / 2 + 9, (h - 10) / 2 + 6, -q]} material={MAT.steel}><cylinderGeometry args={[2, 2, h - 16, 16]} /></mesh>
    </group>
  );
}

export function ESP({ dims }: { dims: D }) {
  const { w, l, h } = dims;
  const base = 8;
  return (
    <group>
      <mesh position={[0, base + h / 2, 0]} material={MAT.steel} castShadow receiveShadow><boxGeometry args={[w, h, l]} /></mesh>
      <mesh position={[0, base + h + 1, 0]} material={MAT.roof}><boxGeometry args={[w * 0.8, 2, l * 0.8]} /></mesh>
      {[-w / 4, w / 4].flatMap((x) => [-l / 4, l / 4].map((z) => (
        <mesh key={`${x}${z}`} position={[x, base - 2.5, z]} rotation={[Math.PI, Math.PI / 4, 0]} material={MAT.steel} castShadow>
          <coneGeometry args={[Math.min(w, l) / 2.9, 5, 4]} />
        </mesh>
      )))}
      {[-w / 2 + 1, w / 2 - 1].flatMap((x) => [-l / 2 + 1, l / 2 - 1].map((z) => (
        <mesh key={`l${x}${z}`} position={[x, base / 2, z]} material={MAT.structure}><boxGeometry args={[0.7, base, 0.7]} /></mesh>
      )))}
      <mesh position={[w / 2 + 5, base + h / 2, 0]} material={MAT.steel}><boxGeometry args={[10, h * 0.6, l * 0.5]} /></mesh>
    </group>
  );
}

export function Stack({ dims }: { dims: D }) {
  const { d, h } = dims;
  const r = d / 2;
  return (
    <group>
      <mesh position={[0, h / 2, 0]} material={MAT.concrete} castShadow><cylinderGeometry args={[r * 0.75, r, h, 24]} /></mesh>
      <mesh position={[0, h - 1.5, 0]} material={MAT.dark}><cylinderGeometry args={[r * 0.77, r * 0.78, 3, 24]} /></mesh>
      {h >= 100 && [h - 8, h - 16].map((y) => (
        <mesh key={y} position={[0, y, 0]} material={colorMat('#c2410c')}><cylinderGeometry args={[r * 0.8, r * 0.81, 3.5, 24]} /></mesh>
      ))}
      {[0.6, 0.9].map((f) => (
        <mesh key={f} position={[0, h * f, 0]} material={MAT.grating}><cylinderGeometry args={[r * 1.25, r * 1.25, 0.25, 24]} /></mesh>
      ))}
      <Ladder r={r * 0.85} y0={0} y1={h} a={0} />
      <Plume position={[0, h + 2, 0]} count={10} rise={60} size={r * 0.9} kind="smoke" />
    </group>
  );
}

function frustum(W: number, L: number, H: number, s: number) {
  const a = [W / 2, L / 2], b = [W / 2 - s, L / 2 - s];
  const B = (x: number, z: number) => [x * a[0], 0, z * a[1]];
  const T = (x: number, z: number) => [x * b[0], H, z * b[1]];
  const quads = [
    [B(-1, -1), B(1, -1), T(1, -1), T(-1, -1)],
    [B(1, -1), B(1, 1), T(1, 1), T(1, -1)],
    [B(1, 1), B(-1, 1), T(-1, 1), T(1, 1)],
    [B(-1, 1), B(-1, -1), T(-1, -1), T(-1, 1)],
    [T(-1, -1), T(1, -1), T(1, 1), T(-1, 1)],
  ];
  const pos = quads.flatMap(([p0, p1, p2, p3]) => [p0, p1, p2, p0, p2, p3]).flat();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Terraced dry-stacked residue with liner rim, gabion wall and runoff pond. */
export function ResidueStack({ dims }: { dims: D }) {
  const { w, l, h } = dims;
  const tiers = useMemo(() => [0, 1, 2].map((i) => {
    const W = w - i * 70, L = l - i * 70;
    return { g: frustum(W, L, h / 3, 12), y: (i * h) / 3 };
  }), [w, l, h]);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#7a2d1c', roughness: 1, flatShading: true, side: THREE.DoubleSide }), []);
  const mat2 = useMemo(() => new THREE.MeshStandardMaterial({ color: '#8f3a24', roughness: 1, flatShading: true, side: THREE.DoubleSide }), []);
  return (
    <group>
      <mesh position={[0, 0.15, 0]} material={MAT.liner} receiveShadow><boxGeometry args={[w + 30, 0.3, l + 30]} /></mesh>
      {tiers.map((t, i) => <mesh key={i} geometry={t.g} position={[0, t.y + 0.3, 0]} material={i % 2 ? mat2 : mat} castShadow receiveShadow />)}
      {[[0, -(l / 2 + 15)], [0, l / 2 + 15], [-(w / 2 + 15), 0], [w / 2 + 15, 0]].map(([x, z], i) => (
        <mesh key={i} position={[x, 1.5, z]} material={colorMat('#6b6257', 1)} castShadow>
          <boxGeometry args={[x === 0 ? w + 30 : 3, 3, z === 0 ? l + 30 : 3]} />
        </mesh>
      ))}
      <mesh position={[w / 2 + 50, 0.4, l / 2 - 40]} material={MAT.water}><boxGeometry args={[60, 0.5, 60]} /></mesh>
    </group>
  );
}
