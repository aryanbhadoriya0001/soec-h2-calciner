import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MAT } from './materials';
import { usePlant } from '../state/store';
import { activity, useUnit } from './simLink';

export type V3 = [number, number, number];
export interface BoxInst { p: V3; s: V3; r?: V3 }

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);
const HOOP = new THREE.TorusGeometry(0.45, 0.03, 4, 10, Math.PI);
const PUFF = new THREE.IcosahedronGeometry(1, 1);
const tmp = new THREE.Object3D();

/** Many boxes in one draw call. Used for steel members, rungs, rails. */
export function BoxInstances({ items, material }: { items: BoxInst[]; material: THREE.Material }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    items.forEach((it, i) => {
      tmp.position.set(...it.p);
      tmp.rotation.set(...(it.r ?? [0, 0, 0]));
      tmp.scale.set(...it.s);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    m.computeBoundingBox();
  }, [items]);
  return <instancedMesh ref={ref} args={[UNIT_BOX, material, items.length]} castShadow receiveShadow />;
}

const lin = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** Steel structure: columns, beams per level, face bracing, grating floors and handrails. */
export function SteelFrame({ w, l, h, levels, bay = 6, floors = true, position = [0, 0, 0] }:
  { w: number; l: number; h: number; levels: number; bay?: number; floors?: boolean; position?: V3 }) {
  const { members, rails, floorYs } = useMemo(() => {
    const members: BoxInst[] = [];
    const rails: BoxInst[] = [];
    const xs = lin(-w / 2, w / 2, Math.max(1, Math.round(w / bay)));
    const zs = lin(-l / 2, l / 2, Math.max(1, Math.round(l / bay)));
    const ys = Array.from({ length: levels }, (_, i) => ((i + 1) * h) / levels);
    for (const x of xs) for (const z of zs) members.push({ p: [x, h / 2, z], s: [0.4, h, 0.4] });
    for (const y of ys) {
      for (const z of zs) members.push({ p: [0, y, z], s: [w, 0.35, 0.25] });
      for (const x of xs) members.push({ p: [x, y, 0], s: [0.25, 0.35, l] });
      rails.push({ p: [0, y + 1.1, -l / 2], s: [w, 0.06, 0.06] }, { p: [0, y + 1.1, l / 2], s: [w, 0.06, 0.06] });
      rails.push({ p: [-w / 2, y + 1.1, 0], s: [0.06, 0.06, l] }, { p: [w / 2, y + 1.1, 0], s: [0.06, 0.06, l] });
    }
    // X-bracing in the first bay of each face
    const dyL = h / levels;
    for (let i = 0; i < levels; i++) {
      const y0 = i * dyL;
      const dx = xs[1] - xs[0];
      const ax = Math.atan2(dyL, dx);
      const len = Math.hypot(dx, dyL);
      for (const z of [-l / 2, l / 2]) {
        members.push({ p: [xs[0] + dx / 2, y0 + dyL / 2, z], s: [len, 0.18, 0.18], r: [0, 0, ax] });
        members.push({ p: [xs[0] + dx / 2, y0 + dyL / 2, z], s: [len, 0.18, 0.18], r: [0, 0, -ax] });
      }
      const dz = zs[1] - zs[0];
      const az = Math.atan2(dyL, dz);
      const lenz = Math.hypot(dz, dyL);
      for (const x of [-w / 2, w / 2]) {
        members.push({ p: [x, y0 + dyL / 2, zs[0] + dz / 2], s: [0.18, 0.18, lenz], r: [az, 0, 0] });
        members.push({ p: [x, y0 + dyL / 2, zs[0] + dz / 2], s: [0.18, 0.18, lenz], r: [-az, 0, 0] });
      }
    }
    return { members, rails, floorYs: ys };
  }, [w, l, h, levels, bay]);
  return (
    <group position={position}>
      <BoxInstances items={members} material={MAT.structure} />
      <BoxInstances items={rails} material={MAT.yellow} />
      {floors && floorYs.map((y) => (
        <mesh key={y} position={[0, y + 0.2, 0]} material={MAT.grating} receiveShadow castShadow>
          <boxGeometry args={[w, 0.08, l]} />
        </mesh>
      ))}
    </group>
  );
}

/** Caged ladder up the outside of a vessel from y0 to y1 at radius r, angle a (rad). */
export function Ladder({ r, y0, y1, a = 0 }: { r: number; y0: number; y1: number; a?: number }) {
  const { boxes, hoops } = useMemo(() => {
    const boxes: BoxInst[] = [];
    const h = y1 - y0;
    const c = Math.cos(a), s = Math.sin(a);
    const at = (dx: number, dz: number, y: number): V3 => [c * (r + dx) - s * dz, y, s * (r + dx) + c * dz];
    boxes.push({ p: at(0.25, -0.25, y0 + h / 2), s: [0.06, h, 0.06], r: [0, -a, 0] });
    boxes.push({ p: at(0.25, 0.25, y0 + h / 2), s: [0.06, h, 0.06], r: [0, -a, 0] });
    for (let y = y0 + 0.3; y < y1; y += 0.3) boxes.push({ p: at(0.25, 0, y), s: [0.04, 0.04, 0.5], r: [0, -a, 0] });
    const hoops: { p: V3; ry: number }[] = [];
    for (let y = y0 + 2.4; y < y1; y += 1.2) hoops.push({ p: at(0.3, 0, y), ry: -a + Math.PI / 2 });
    return { boxes, hoops };
  }, [r, y0, y1, a]);
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    hoops.forEach((hp, i) => {
      tmp.position.set(...hp.p);
      tmp.rotation.set(Math.PI / 2, 0, hp.ry);
      tmp.scale.set(1, 1, 1);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [hoops]);
  return (
    <group>
      <BoxInstances items={boxes} material={MAT.yellow} />
      {hoops.length > 0 && <instancedMesh ref={ref} args={[HOOP, MAT.yellow, hoops.length]} />}
    </group>
  );
}

/** Handrail ring around a vessel top. */
export function RingRail({ r, y }: { r: number; y: number }) {
  return (
    <mesh position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={MAT.yellow}>
      <torusGeometry args={[r, 0.05, 4, 48]} />
    </mesh>
  );
}

/** Rising vapour or smoke puffs. Driven by the animation clock. */
export function Plume({ position, count = 10, rise = 40, size = 3, kind = 'steam' }:
  { position: V3; count?: number; rise?: number; size?: number; kind?: 'steam' | 'smoke' }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const t = useRef(Math.random() * 10);
  const seeds = useMemo(() => Array.from({ length: count }, () => [Math.random(), Math.random() - 0.5, Math.random() - 0.5]), [count]);
  const unit = useUnit();
  const load = useRef(1);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    if (usePlant.getState().animate) t.current += dt;
    load.current += (activity(unit?.tag, unit?.idx ?? 0) - load.current) * Math.min(1, dt * 0.5);
    const k = load.current;
    seeds.forEach(([ph, ox, oz], i) => {
      const f = (t.current * 0.12 + ph + i / count) % 1;
      const sc = size * (0.6 + f * 2.4) * (f > 0.85 ? (1 - f) / 0.15 : 1);
      tmp.position.set(position[0] + ox * 4 + f * 18, position[1] + f * rise, position[2] + oz * 4 + f * 10);
      tmp.rotation.set(0, 0, 0);
      tmp.scale.setScalar(Math.max(0.001, sc * k));
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[PUFF, kind === 'steam' ? MAT.plume : MAT.smoke, count]} frustumCulled={false} />;
}

/** Hook: returns a ref whose .current is animation time (paused when animation is off). */
export function useAnimTime() {
  const t = useRef(0);
  useFrame((_, dt) => {
    if (usePlant.getState().animate) t.current += Math.min(dt, 0.1);
  });
  return t;
}
