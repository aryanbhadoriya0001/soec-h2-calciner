import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { FLOW_PATHS, STREAM_STYLE } from '../data/streams';
import type { FlowPath } from '../data/types';
import { usePlant } from '../state/store';
import { useAnimTime } from './parts';

const BALL = new THREE.SphereGeometry(1, 10, 8);
const tmp = new THREE.Object3D();
const mats = new Map<string, THREE.MeshBasicMaterial>();
const matFor = (c: string) => {
  let m = mats.get(c);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
    mats.set(c, m);
  }
  return m;
};

function Path({ path }: { path: FlowPath }) {
  const style = STREAM_STYLE[path.type];
  const { curve, length } = useMemo(() => {
    const c = new THREE.CurvePath<THREE.Vector3>();
    for (let i = 0; i < path.points.length - 1; i++) {
      c.add(new THREE.LineCurve3(new THREE.Vector3(...path.points[i]), new THREE.Vector3(...path.points[i + 1])));
    }
    return { curve: c, length: c.getLength() };
  }, [path]);
  const spacing = 9;
  const count = Math.max(3, Math.floor(length / spacing));
  const ref = useRef<THREE.InstancedMesh>(null);
  const t = useAnimTime();
  useFrame(() => {
    const m = ref.current;
    if (!m) return;
    const off = (t.current * style.speed) % spacing;
    for (let i = 0; i < count; i++) {
      const p = curve.getPointAt(((i * spacing + off) % length) / length);
      tmp.position.copy(p);
      tmp.scale.setScalar(path.type === 'steam' ? 1.3 : 1.1);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <Line points={path.points} color={style.color} lineWidth={2.5} transparent opacity={0.55} />
      <instancedMesh ref={ref} args={[BALL, matFor(style.color), count]} frustumCulled={false} />
    </group>
  );
}

/** Process-flow mode: animated particles trace each stream from bauxite to alumina. */
export function FlowPaths() {
  const show = usePlant((s) => s.showFlows);
  if (!show) return null;
  return <group>{FLOW_PATHS.map((p) => <Path key={p.id} path={p} />)}</group>;
}
