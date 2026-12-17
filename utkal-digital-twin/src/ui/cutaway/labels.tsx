/**
 * Screen-space labels for the cutaway canvas. Labels are rendered by react-dom in an overlay
 * outside the WebGL canvas; components inside the canvas only publish their content and a
 * projected screen position. This avoids DOM nodes owned by the 3D renderer (which can fail
 * to unmount cleanly when the canvas is torn down).
 */
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { create } from 'zustand';

interface LabelStore {
  labels: Record<string, ReactNode>;
  put: (id: string, node: ReactNode) => void;
  drop: (id: string) => void;
}

export const useCutLabels = create<LabelStore>((set) => ({
  labels: {},
  put: (id, node) => set((s) => ({ labels: { ...s.labels, [id]: node } })),
  drop: (id) => set((s) => {
    const next = { ...s.labels };
    delete next[id];
    return { labels: next };
  }),
}));

const positions = new Map<string, { x: number; y: number; vis: boolean }>();
const tmp = new THREE.Vector3();

/** Anchor inside the canvas: publishes its children as a label at this 3D position. */
export function ScreenLabel({ position, children }: { position: [number, number, number]; children: ReactNode }) {
  const id = useId();
  const ref = useRef<THREE.Group>(null);
  useEffect(() => { useCutLabels.getState().put(id, children); });
  useEffect(() => () => { useCutLabels.getState().drop(id); positions.delete(id); }, [id]);
  useFrame(({ camera, size }) => {
    if (!ref.current) return;
    tmp.setFromMatrixPosition(ref.current.matrixWorld).project(camera);
    positions.set(id, { x: ((tmp.x + 1) / 2) * size.width, y: ((1 - tmp.y) / 2) * size.height, vis: tmp.z < 1 && tmp.z > -1 });
  });
  return <group ref={ref} position={position} />;
}

/** Overlay placed over the cutaway canvas (same size); positions labels every animation frame. */
export function LabelLayer() {
  const labels = useCutLabels((s) => s.labels);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      ref.current?.querySelectorAll<HTMLElement>('[data-lid]').forEach((el) => {
        const p = positions.get(el.dataset.lid ?? '');
        if (!p) { el.style.display = 'none'; return; }
        el.style.display = p.vis ? '' : 'none';
        el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)`;
      });
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="cutaway-labels">
      {Object.entries(labels).map(([id, node]) => (
        <div key={id} data-lid={id} className="absolute left-0 top-0" style={{ display: 'none' }}>{node}</div>
      ))}
    </div>
  );
}
