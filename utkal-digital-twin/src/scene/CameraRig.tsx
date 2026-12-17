import { useEffect, useRef } from 'react';
import { CameraControls } from '@react-three/drei';
import * as THREE from 'three';
import { usePlant, type CameraTarget } from '../state/store';
import { areaById } from '../data/areas';
import { registry } from './registry';

function go(c: CameraControls, target: CameraTarget, smooth: boolean) {
  switch (target.kind) {
    case 'overview':
      return c.setLookAt(700, 560, 860, -60, 0, -60, smooth);
    case 'top':
      return c.setLookAt(-40, 2100, 1, -40, 0, 0, smooth);
    case 'area': {
      const a = areaById(target.id);
      if (!a) return;
      const [x0, x1, z0, z1] = a.bbox;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const d = Math.max(x1 - x0, z1 - z0) * 1.15 + 80;
      return c.setLookAt(cx + d * 0.55, d * 0.65, cz + d * 0.85, cx, 0, cz, smooth);
    }
    case 'pose':
      return c.setLookAt(...target.pos, ...target.look, smooth);
    case 'equipment': {
      const obj = registry.get(target.tag);
      if (!obj) return;
      const box = new THREE.Box3().setFromObject(obj);
      const ctr = box.getCenter(new THREE.Vector3());
      const r = box.getSize(new THREE.Vector3()).length() / 2;
      const d = Math.max(r * 2.2, 40);
      return c.setLookAt(ctr.x + d * 0.6, ctr.y + d * 0.55, ctr.z + d * 0.75, ctr.x, ctr.y * 0.6, ctr.z, smooth);
    }
  }
}

/** Orbit / pan / zoom with smooth fly-to transitions driven by the store. */
export function CameraRig() {
  const ref = useRef<CameraControls>(null);
  const cam = usePlant((s) => s.camera);
  useEffect(() => {
    if (ref.current) go(ref.current, cam.target, cam.n > 0);
  }, [cam]);
  return (
    <CameraControls
      ref={ref}
      makeDefault
      minDistance={8}
      maxDistance={4500}
      maxPolarAngle={Math.PI / 2 - 0.04}
      dollySpeed={0.6}
      smoothTime={0.6}
    />
  );
}
