import { useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { VARIABLES } from '../data/variables';
import { registry } from './registry';
import { alarmedEquipment } from './simLink';

const VAR_EQUIP = Object.fromEntries(VARIABLES.map((v) => [v.id, v.equip]));
const BEACON = new THREE.OctahedronGeometry(3.2, 0);
const MAT_P1 = new THREE.MeshBasicMaterial({ color: '#ef4444', toneMapped: false });
const MAT_P2 = new THREE.MeshBasicMaterial({ color: '#f59e0b', toneMapped: false });
const MAT_P3 = new THREE.MeshBasicMaterial({ color: '#eab308', toneMapped: false });

function Beacon({ tag, priority }: { tag: string; priority: number }) {
  const ref = useRef<THREE.Mesh>(null);
  const pos = useMemo(() => {
    const obj = registry.get(tag);
    if (!obj) return null;
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.getCenter(new THREE.Vector3());
    return new THREE.Vector3(c.x, box.max.y + 10, c.z);
  }, [tag]);
  useFrame((st) => {
    if (!ref.current) return;
    const s = 1 + 0.35 * Math.sin(st.clock.elapsedTime * 6);
    ref.current.scale.setScalar(s);
    ref.current.rotation.y += 0.04;
  });
  if (!pos) return null;
  const mat = priority === 1 ? MAT_P1 : priority === 2 ? MAT_P2 : MAT_P3;
  return (
    <group position={pos}>
      <mesh ref={ref} geometry={BEACON} material={mat} renderOrder={11} />
      <mesh position={[0, -5, 0]} material={mat}><cylinderGeometry args={[0.15, 0.15, 8, 6]} /></mesh>
    </group>
  );
}

/** Pulsing markers above equipment with standing alarms (red P1, amber P2). */
export function AlarmBeacons() {
  const [list, setList] = useState<[string, number][]>([]);
  const last = useRef('');
  useFrame(() => {
    const m = alarmedEquipment(VAR_EQUIP);
    const key = [...m.entries()].map(([k, p]) => `${k}:${p}`).sort().join('|');
    if (key !== last.current) {
      last.current = key;
      setList([...m.entries()]);
    }
  });
  return <group>{list.map(([tag, p]) => <Beacon key={tag} tag={tag} priority={p} />)}</group>;
}
