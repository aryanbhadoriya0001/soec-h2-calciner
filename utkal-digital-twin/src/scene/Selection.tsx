import { useMemo } from 'react';
import * as THREE from 'three';
import { usePlant } from '../state/store';
import { registry } from './registry';

function BoxFor({ tag, color }: { tag: string; color: string }) {
  const helper = useMemo(() => {
    const obj = registry.get(tag);
    if (!obj) return null;
    const box = new THREE.Box3().setFromObject(obj);
    box.expandByScalar(1.5);
    const h = new THREE.Box3Helper(box, new THREE.Color(color));
    (h.material as THREE.LineBasicMaterial).depthTest = false;
    h.renderOrder = 10;
    return h;
  }, [tag, color]);
  return helper ? <primitive object={helper} /> : null;
}

/** Cyan box: selected; amber: hovered; magenta: equipment affected by the active scenario. */
export function Selection() {
  const selected = usePlant((s) => s.selectedTag);
  const hovered = usePlant((s) => s.hoveredTag);
  const highlight = usePlant((s) => s.highlight);
  return (
    <group>
      {highlight.filter((t) => t !== selected).map((t) => <BoxFor key={t} tag={t} color="#e879f9" />)}
      {selected && <BoxFor tag={selected} color="#22d3ee" />}
      {hovered && hovered !== selected && <BoxFor tag={hovered} color="#fbbf24" />}
    </group>
  );
}
