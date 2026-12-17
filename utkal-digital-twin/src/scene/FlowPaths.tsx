import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import { FLOW_PATHS, STREAM_STYLE } from '../data/streams';
import type { FlowPath } from '../data/types';
import { usePlant } from '../state/store';
import { useSim } from '../sim/bridge';

/** Relative flow of each drawn stream from the simulator (1 = default rate). */
const RATE: Record<string, (v: Record<string, number>) => number> = {
  F01: (v) => (v.stockpile > 0 ? 1 : 0), F02: (v) => v.millFeed / 700, F03: (v) => v.digFeedTrue / 700,
  F04: (v) => v.digFeedTrue / 700, F05: (v) => v.liquorFlow / 3066, F06: (v) => v.liquorFlow / 3066,
  F07: (v) => v.calcFeed / 240, F08: (v) => v.calcFeed / 240, F09: (v) => v.liquorFlow / 3066,
  F10: (v) => v.liquorFlow / 3066, F11: (v) => v.mudOut / 319, F12: (v) => v.mudOut / 319,
  F13: (v) => v.liveSteam / 225, F14: (v) => v.evapSteam / 137, F15: (v) => v.evapSteam / 137,
  F16: (v) => v.cwFlow / 12000,
};
function streamRate(id: string): number {
  const v = useSim.getState().snap?.values;
  const f = RATE[id];
  if (!v || !f) return 1;
  const r = f(v);
  return Number.isFinite(r) ? Math.max(0, Math.min(2, r)) : 1;
}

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
  const pos = useRef(0);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    if (usePlant.getState().animate) pos.current += Math.min(dt, 0.1) * style.speed * streamRate(path.id);
    const off = pos.current % spacing;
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
  const filter = usePlant((s) => s.streamFilter);
  if (!show) return null;
  const paths = filter ? FLOW_PATHS.filter((p) => filter.includes(p.type)) : FLOW_PATHS;
  return <group>{paths.map((p) => <Path key={p.id} path={p} />)}</group>;
}
