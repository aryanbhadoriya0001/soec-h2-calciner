import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MAT, colorMat } from '../materials';
import { BoxInstances, Plume, SteelFrame, useAnimTime, type BoxInst, type V3 } from '../parts';
import { Spinner } from './vessels';
import { activity, useUnit } from '../simLink';
import { usePlant } from '../../state/store';

type D = Record<string, number>;
const X = new THREE.Vector3(1, 0, 0);
const tmp = new THREE.Object3D();
const LUMP = new THREE.DodecahedronGeometry(0.45, 0);

/** Troughed belt conveyor along a polyline, with trestles and moving material. */
export function Conveyor({ path, width, color = '#b5651d' }: { path: V3[]; width: number; color?: string }) {
  const { curve, segs, legs, length } = useMemo(() => {
    const curve = new THREE.CurvePath<THREE.Vector3>();
    const segs: { mid: V3; len: number; q: THREE.Quaternion }[] = [];
    const legs: BoxInst[] = [];
    for (let i = 0; i < path.length - 1; i++) {
      const a = new THREE.Vector3(...path[i]);
      const b = new THREE.Vector3(...path[i + 1]);
      curve.add(new THREE.LineCurve3(a, b));
      const dir = b.clone().sub(a);
      const len = dir.length();
      const q = new THREE.Quaternion().setFromUnitVectors(X, dir.clone().normalize());
      const mid = a.clone().add(b).multiplyScalar(0.5);
      segs.push({ mid: [mid.x, mid.y, mid.z], len, q });
      for (let s = 10; s < len; s += 20) {
        const p = a.clone().lerp(b, s / len);
        if (p.y > 1.5) {
          const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(width / 2 + 0.4);
          legs.push({ p: [p.x + side.x, (p.y - 0.6) / 2, p.z + side.z], s: [0.3, p.y - 0.6, 0.3] });
          legs.push({ p: [p.x - side.x, (p.y - 0.6) / 2, p.z - side.z], s: [0.3, p.y - 0.6, 0.3] });
          legs.push({ p: [p.x, p.y - 0.7, p.z], s: [0.3, 0.3, 0.3] });
        }
      }
    }
    return { curve, segs, legs, length: curve.getLength() };
  }, [path, width]);

  const count = Math.max(4, Math.floor(length / 3));
  const ref = useRef<THREE.InstancedMesh>(null);
  const unit = useUnit();
  const pos = useRef(0);
  const rot = useMemo(() => Array.from({ length: count }, () => Math.random() * Math.PI), [count]);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    if (usePlant.getState().animate) pos.current += Math.min(dt, 0.1) * 4 * activity(unit?.tag, 0); // belt 4 m/s when running
    const offset = pos.current % 3; // spacing 3 m
    for (let i = 0; i < count; i++) {
      const u = ((i * 3 + offset) % length) / length;
      const p = curve.getPointAt(u);
      tmp.position.set(p.x, p.y + 0.45, p.z);
      tmp.rotation.set(rot[i], rot[i] * 2, 0);
      tmp.scale.setScalar(1);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      {segs.map((s, i) => (
        <group key={i} position={s.mid} quaternion={s.q}>
          <mesh material={MAT.belt} receiveShadow><boxGeometry args={[s.len, 0.2, width]} /></mesh>
          <mesh position={[0, -0.45, 0]} material={MAT.structure} castShadow><boxGeometry args={[s.len, 0.6, width + 0.8]} /></mesh>
          <mesh position={[0, 0.9, width / 2 + 0.6]} material={MAT.grating}><boxGeometry args={[s.len, 0.1, 0.9]} /></mesh>
        </group>
      ))}
      {legs.length > 0 && <BoxInstances items={legs} material={MAT.structure} />}
      <instancedMesh ref={ref} args={[LUMP, colorMat(color, 1), count]} frustumCulled={false} castShadow />
    </group>
  );
}

/** Stockpile with sloped ends (hip-roof shape). */
export function Stockpile({ dims, color }: { dims: D; color: string }) {
  const geom = useMemo(() => {
    const { l, w, h } = dims;
    const e = w / 2;
    const L = l / 2, W = w / 2;
    const r0 = [-L + e, h, 0], r1 = [L - e, h, 0];
    const b = (x: number, z: number) => [x, 0, z];
    const tris = [
      b(-L, -W), b(L, -W), r1, b(-L, -W), r1, r0,
      b(L, W), b(-L, W), r0, b(L, W), r0, r1,
      b(-L, W), b(-L, -W), r0,
      b(L, -W), b(L, W), r1,
    ].flat();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
    g.computeVertexNormals();
    return g;
  }, [dims]);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true, side: THREE.DoubleSide }), [color]);
  return <mesh geometry={geom} material={mat} castShadow receiveShadow />;
}

/** Horizontal ball mill with rotating shell and girth gear. */
export function Mill({ dims }: { dims: D }) {
  const { d, l } = dims;
  const y = d / 2 + 2;
  return (
    <group>
      <mesh position={[-l / 2 - 1, 1.5, 0]} material={MAT.concrete} castShadow><boxGeometry args={[2.5, 3, d]} /></mesh>
      <mesh position={[l / 2 + 1, 1.5, 0]} material={MAT.concrete} castShadow><boxGeometry args={[2.5, 3, d]} /></mesh>
      <Spinner omega={1.6} axis="x" position={[0, y, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={MAT.steel} castShadow>
          <cylinderGeometry args={[d / 2, d / 2, l, 28]} />
        </mesh>
        <mesh position={[l * 0.25, 0, 0]} rotation={[0, Math.PI / 2, 0]} material={MAT.dark}>
          <torusGeometry args={[d / 2 + 0.25, 0.35, 6, 32]} />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} position={[0, Math.cos(i * Math.PI / 2) * (d / 2 + 0.05), Math.sin(i * Math.PI / 2) * (d / 2 + 0.05)]}
            rotation={[i * Math.PI / 2, 0, 0]} material={MAT.yellow}>
            <boxGeometry args={[l * 0.9, 0.1, 0.4]} />
          </mesh>
        ))}
      </Spinner>
      <mesh position={[l * 0.25, 1.6, d / 2 + 2.2]} material={MAT.structure} castShadow><boxGeometry args={[3, 3.2, 3]} /></mesh>
      <mesh position={[l * 0.25, 1.6, d / 2 + 5]} rotation={[Math.PI / 2, 0, 0]} material={MAT.steel}><cylinderGeometry args={[1.2, 1.2, 3, 16]} /></mesh>
      <mesh position={[-l / 2 - 2.5, y + 2, 0]} rotation={[0, 0, 0.6]} material={MAT.steel}><boxGeometry args={[4, 1.2, 1.2]} /></mesh>
    </group>
  );
}

export function TransferTower({ dims }: { dims: D }) {
  const { w, l, h } = dims;
  return (
    <group>
      <SteelFrame w={w} l={l} h={h - 6} levels={3} bay={6} />
      <mesh position={[0, h - 3, 0]} material={MAT.cladding} castShadow><boxGeometry args={[w + 1, 6, l + 1]} /></mesh>
      <mesh position={[0, h + 0.2, 0]} material={MAT.roof}><boxGeometry args={[w + 1.6, 0.4, l + 1.6]} /></mesh>
    </group>
  );
}

/** Rail-mounted stacker that travels along the pile and slews its boom. */
export function Stacker({ dims }: { dims: D }) {
  const ref = useRef<THREE.Group>(null);
  const boom = useRef<THREE.Group>(null);
  const t = useAnimTime();
  useFrame(() => {
    if (ref.current) ref.current.position.x = Math.sin(t.current * 0.03) * 90;
    if (boom.current) boom.current.rotation.y = Math.sin(t.current * 0.11) * 0.18;
  });
  const L = dims.boom;
  return (
    <group ref={ref}>
      {[[-4, -3], [4, -3], [-4, 3], [4, 3]].map(([x, z], i) => (
        <mesh key={i} position={[x, 1, z]} material={MAT.yellow} castShadow><boxGeometry args={[2.5, 2, 1.5]} /></mesh>
      ))}
      <mesh position={[0, 3, 0]} material={MAT.yellow} castShadow><boxGeometry args={[11, 2, 8]} /></mesh>
      <mesh position={[0, 9, 0]} material={MAT.yellow} castShadow><boxGeometry args={[3, 12, 3]} /></mesh>
      <group ref={boom} position={[0, 14, 0]}>
        <group rotation={[0.12, 0, 0]}>
          <mesh position={[0, 0, -L / 2]} material={MAT.yellow} castShadow><boxGeometry args={[2.2, 1.6, L]} /></mesh>
          <mesh position={[0, 0.9, -L / 2]} material={MAT.belt}><boxGeometry args={[1.5, 0.2, L]} /></mesh>
          <mesh position={[0, -1, 9]} material={MAT.concreteDark} castShadow><boxGeometry args={[5, 4, 5]} /></mesh>
          <mesh position={[0, 0, 4.5]} material={MAT.yellow}><boxGeometry args={[1.5, 1, 9]} /></mesh>
        </group>
      </group>
      <mesh position={[0, 6, 4]} material={MAT.cladding} castShadow><boxGeometry args={[3, 3, 3]} /></mesh>
    </group>
  );
}

/** Bridge reclaimer: spans the pile, harrow rakes the face onto a rotating drum. */
export function Reclaimer({ dims }: { dims: D }) {
  const ref = useRef<THREE.Group>(null);
  const t = useAnimTime();
  useFrame(() => {
    if (ref.current) ref.current.position.x = Math.sin(t.current * 0.02) * 70;
  });
  const S = dims.span;
  return (
    <group ref={ref}>
      {[-S / 2, S / 2].map((z) => (
        <group key={z}>
          <mesh position={[0, 8, z]} material={MAT.yellow} castShadow><boxGeometry args={[5, 16, 4]} /></mesh>
          <mesh position={[0, 1, z]} material={MAT.dark}><boxGeometry args={[9, 2, 3]} /></mesh>
        </group>
      ))}
      <mesh position={[0, 17, 0]} material={MAT.yellow} castShadow><boxGeometry args={[4, 3, S + 4]} /></mesh>
      <mesh position={[5, 9, 0]} rotation={[0, 0, -0.65]} material={MAT.structure} castShadow><boxGeometry args={[0.6, 22, S * 0.9]} /></mesh>
      <Spinner omega={0.8} axis="z" position={[2, 2.5, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={MAT.steel} castShadow><cylinderGeometry args={[2.2, 2.2, S * 0.9, 16]} /></mesh>
        <mesh material={MAT.yellow}><boxGeometry args={[5, 0.5, S * 0.9]} /></mesh>
      </Spinner>
    </group>
  );
}

export function DrumFilter({ dims }: { dims: D }) {
  const { d, l } = dims;
  return (
    <group>
      <mesh position={[0, 1.2, 0]} material={MAT.structure} castShadow><boxGeometry args={[l + 1, 2.4, d + 1]} /></mesh>
      <Spinner omega={0.6} axis="x" position={[0, d / 2 + 1.2, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} material={MAT.steel} castShadow><cylinderGeometry args={[d / 2, d / 2, l, 24]} /></mesh>
        <mesh position={[0, d / 2 + 0.05, 0]} material={colorMat('#e9dfc0')}><boxGeometry args={[l, 0.12, 0.8]} /></mesh>
      </Spinner>
      <mesh position={[l / 2 + 2.5, 2.5, 0]} material={MAT.tankWhite} castShadow><cylinderGeometry args={[1, 1, 5, 16]} /></mesh>
    </group>
  );
}

/** Bank of induced-draft cooling tower cells with spinning fans and vapour plumes. */
export function CoolingTower({ dims }: { dims: D }) {
  const { cells, cw, h } = dims;
  const W = cells * cw;
  return (
    <group>
      <mesh position={[0, h / 2, 0]} material={MAT.concrete} castShadow receiveShadow><boxGeometry args={[W, h, cw]} /></mesh>
      <mesh position={[0, h * 0.18, 0]} material={MAT.dark}><boxGeometry args={[W + 0.2, h * 0.3, cw + 0.2]} /></mesh>
      {Array.from({ length: cells }, (_, i) => {
        const x = -W / 2 + cw / 2 + i * cw;
        return (
          <group key={i} position={[x, h, 0]}>
            <mesh position={[0, 2, 0]} material={MAT.roof} castShadow><cylinderGeometry args={[cw * 0.34, cw * 0.38, 4, 24, 1, true]} /></mesh>
            <Spinner omega={4} position={[0, 2.6, 0]}>
              {[0, 1, 2, 3].map((k) => (
                <mesh key={k} rotation={[0, (k * Math.PI) / 4, 0]} material={MAT.dark}><boxGeometry args={[cw * 0.6, 0.1, 0.6]} /></mesh>
              ))}
            </Spinner>
            <Plume position={[0, 4, 0]} count={6} rise={30} size={2.5} />
          </group>
        );
      })}
    </group>
  );
}
