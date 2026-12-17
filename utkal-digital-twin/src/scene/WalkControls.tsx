import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { PointerLockControls } from '@react-three/drei';
import * as THREE from 'three';
import { usePlant } from '../state/store';

const EYE = 1.7;
const KEYS: Record<string, string> = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', KeyQ: 'u', KeyE: 'd' };

/** First-person walk: click the view to look with the mouse, WASD / arrows to move,
 *  Shift to run, Q/E to rise/descend (to look over equipment), Esc to release the mouse. */
export function WalkControls() {
  const { camera } = useThree();
  const pressed = useRef(new Set<string>());
  const run = useRef(false);
  useEffect(() => {
    camera.position.set(-20, EYE, 395); // start outside the control room
    camera.lookAt(-20, EYE, 300);
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const k = KEYS[e.code];
      if (k) pressed.current.add(k);
      run.current = e.shiftKey;
    };
    const up = (e: KeyboardEvent) => {
      const k = KEYS[e.code];
      if (k) pressed.current.delete(k);
      run.current = e.shiftKey;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [camera]);
  const fwd = new THREE.Vector3();
  const side = new THREE.Vector3();
  useFrame((_, dt) => {
    const p = pressed.current;
    if (!p.size) return;
    const v = (run.current ? 30 : 6) * Math.min(dt, 0.1);
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    side.crossVectors(fwd, camera.up).normalize();
    if (p.has('f')) camera.position.addScaledVector(fwd, v);
    if (p.has('b')) camera.position.addScaledVector(fwd, -v);
    if (p.has('r')) camera.position.addScaledVector(side, v);
    if (p.has('l')) camera.position.addScaledVector(side, -v);
    if (p.has('u')) camera.position.y += v;
    if (p.has('d')) camera.position.y = Math.max(EYE, camera.position.y - v);
  });
  const setWalk = usePlant((s) => s.setWalk);
  useEffect(() => () => setWalk(false), [setWalk]);
  return <PointerLockControls selector="#walk-lock" />;
}
