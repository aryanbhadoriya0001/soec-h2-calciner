import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { MAT } from '../materials';
import { Ladder, RingRail } from '../parts';
import { usePlant } from '../../state/store';
import { activity, useUnit } from '../simLink';

type D = Record<string, number>;
const TAU = Math.PI * 2;

/** Rotating group (omega in rad/s). Speed follows the unit's running state in the simulator. */
export function Spinner({ omega, axis = 'y', children, position }:
  { omega: number; axis?: 'x' | 'y' | 'z'; children: React.ReactNode; position?: [number, number, number] }) {
  const ref = useRef<THREE.Group>(null);
  const unit = useUnit();
  const speed = useRef(1);
  useFrame((_, dt) => {
    if (!ref.current || !usePlant.getState().animate) return;
    const target = activity(unit?.tag, unit?.idx ?? 0);
    speed.current += (target - speed.current) * Math.min(1, dt * 0.8); // spin-up / coast-down
    ref.current.rotation[axis] += Math.min(dt, 0.1) * omega * speed.current;
  });
  return <group ref={ref} position={position}>{children}</group>;
}

function Legs({ r, h, n = 4 }: { r: number; h: number; n?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => {
        const a = (i / n) * TAU + Math.PI / n;
        return (
          <mesh key={i} position={[Math.cos(a) * r, h / 2, Math.sin(a) * r]} material={MAT.structure} castShadow>
            <boxGeometry args={[0.5, h, 0.5]} />
          </mesh>
        );
      })}
    </>
  );
}

/** Top-entry agitator drive with a visibly rotating coupling. */
function AgitatorDrive({ y }: { y: number }) {
  return (
    <group position={[0, y, 0]}>
      <mesh position={[0, 0.8, 0]} material={MAT.structure} castShadow><boxGeometry args={[2.2, 1.6, 2.2]} /></mesh>
      <mesh position={[0, 2.4, 0]} material={MAT.steel} castShadow><cylinderGeometry args={[0.6, 0.6, 1.6, 16]} /></mesh>
      <Spinner omega={1.2} position={[0, 0.1, 0]}>
        <mesh material={MAT.yellow}><cylinderGeometry args={[0.9, 0.9, 0.25, 12]} /></mesh>
        <mesh position={[0.6, 0.15, 0]} material={MAT.dark}><boxGeometry args={[0.6, 0.1, 0.2]} /></mesh>
      </Spinner>
    </group>
  );
}

/** Vertical tank: cone or dome roof, optional legs, bottom dome, agitator, bund. */
export function Tank({ dims, mat }: { dims: D; mat: THREE.Material }) {
  const { d, h, elev = 0, dome = 0, agitator = 0, bund = 0 } = dims;
  const r = d / 2;
  const top = elev + h;
  const roofH = dome ? r * 0.5 : r * 0.16;
  return (
    <group>
      <mesh position={[0, elev + h / 2, 0]} material={mat} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, h, 32]} />
      </mesh>
      {dome ? (
        <mesh position={[0, top, 0]} scale={[1, 0.5, 1]} material={mat} castShadow>
          <sphereGeometry args={[r, 32, 10, 0, TAU, 0, Math.PI / 2]} />
        </mesh>
      ) : (
        <mesh position={[0, top + roofH / 2, 0]} material={MAT.roof} castShadow>
          <coneGeometry args={[r * 1.02, roofH, 32]} />
        </mesh>
      )}
      {elev > 0 && (
        <>
          <mesh position={[0, elev, 0]} scale={[1, 0.5, 1]} material={mat} castShadow>
            <sphereGeometry args={[r, 32, 10, 0, TAU, Math.PI / 2, Math.PI / 2]} />
          </mesh>
          <Legs r={r * 0.75} h={elev} />
        </>
      )}
      {d >= 6 && <RingRail r={r * 0.97} y={top + (dome ? 0 : roofH * 0.2) + 1.1} />}
      {h > 7 && <Ladder r={r} y0={0} y1={top + 1} a={0.7} />}
      {agitator ? <AgitatorDrive y={top + roofH * 0.6} /> : null}
      {bund ? (
        <group>
          {[[0, -0.8 * d], [0, 0.8 * d], [-0.8 * d, 0], [0.8 * d, 0]].map(([x, z], i) => (
            <mesh key={i} position={[x, 0.8, z]} material={MAT.concrete} receiveShadow castShadow>
              <boxGeometry args={[x === 0 ? 1.6 * d : 0.4, 1.6, z === 0 ? 1.6 * d : 0.4]} />
            </mesh>
          ))}
        </group>
      ) : null}
    </group>
  );
}

/** Pressure vessel on legs with domed heads and insulation cladding. */
export function Digester({ dims }: { dims: D }) {
  return <Tank dims={{ ...dims, dome: 1 }} mat={MAT.cladding} />;
}

function ThickenerTop({ r, y, liquor }: { r: number; y: number; liquor: THREE.Material }) {
  return (
    <group>
      <mesh position={[0, y - 0.5, 0]} rotation={[-Math.PI / 2, 0, 0]} material={liquor} receiveShadow>
        <circleGeometry args={[r - 0.2, 48]} />
      </mesh>
      <mesh position={[0, y - 0.3, 0]} rotation={[Math.PI / 2, 0, 0]} material={MAT.concreteDark}>
        <torusGeometry args={[r - 0.9, 0.45, 4, 48]} />
      </mesh>
      <mesh position={[0, y - 2, 0]} material={MAT.steel}>
        <cylinderGeometry args={[Math.max(2, r * 0.12), Math.max(2, r * 0.12), 4, 20, 1, true]} />
      </mesh>
      {/* access bridge from rim to centre drive */}
      <mesh position={[r / 2, y + 1.2, 0]} material={MAT.grating} castShadow><boxGeometry args={[r, 0.3, 2.4]} /></mesh>
      <mesh position={[r / 2, y + 2.3, 1.2]} material={MAT.yellow}><boxGeometry args={[r, 0.06, 0.06]} /></mesh>
      <mesh position={[r / 2, y + 2.3, -1.2]} material={MAT.yellow}><boxGeometry args={[r, 0.06, 0.06]} /></mesh>
      <mesh position={[0, y + 2.2, 0]} material={MAT.structure} castShadow><cylinderGeometry args={[1.6, 1.6, 2.2, 16]} /></mesh>
      {/* rake arms just below the liquor surface, rotating slowly */}
      <Spinner omega={0.25} position={[0, y - 1.4, 0]}>
        <mesh material={MAT.steel}><boxGeometry args={[2 * r * 0.95, 0.5, 0.6]} /></mesh>
        <mesh material={MAT.steel} rotation={[0, Math.PI / 2, 0]}><boxGeometry args={[r * 0.95, 0.5, 0.6]} /></mesh>
      </Spinner>
    </group>
  );
}

/** Circular thickener / high-rate decanter / clarifier. */
export function Thickener({ dims, liquor }: { dims: D; liquor: THREE.Material }) {
  const { d, h } = dims;
  const r = d / 2;
  return (
    <group>
      <mesh position={[0, h / 2, 0]} material={MAT.concrete} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, h, 64, 1, true]} />
      </mesh>
      <mesh position={[0, h / 2, 0]} material={MAT.concreteDark}>
        <cylinderGeometry args={[r - 0.4, r - 0.4, h, 64, 1, true]} />
      </mesh>
      <ThickenerTop r={r} y={h} liquor={liquor} />
      <RingRail r={r} y={h + 1.1} />
      <Ladder r={r} y0={0} y1={h + 1} a={2.2} />
    </group>
  );
}

/** Deep-cone washer: steep cone on legs below a short cylinder. */
export function Washer({ dims }: { dims: D }) {
  const { d, h, cone, elev } = dims;
  const r = d / 2;
  const baseY = elev + cone;
  return (
    <group>
      <mesh position={[0, elev + cone / 2, 0]} rotation={[Math.PI, 0, 0]} material={MAT.tankRed} castShadow>
        <coneGeometry args={[r, cone, 40, 1, true]} />
      </mesh>
      <mesh position={[0, baseY + h / 2, 0]} material={MAT.tankRed} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, h, 40, 1, true]} />
      </mesh>
      <ThickenerTop r={r} y={baseY + h} liquor={MAT.liquorRed} />
      <RingRail r={r} y={baseY + h + 1.1} />
      <Legs r={r * 0.85} h={baseY + 0.5} n={8} />
      <Ladder r={r} y0={0} y1={baseY + h + 1} a={1.2} />
      <mesh position={[0, elev / 2, 0]} material={MAT.steel}><cylinderGeometry args={[0.4, 0.4, elev, 8]} /></mesh>
    </group>
  );
}

/** Precipitator: tall flat-roofed tank with agitator drive and a walkway to the next tank. */
export function Precipitator({ dims }: { dims: D }) {
  const { d, h } = dims;
  const r = d / 2;
  return (
    <group>
      <mesh position={[0, h / 2, 0]} material={MAT.tankWhite} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, h, 40]} />
      </mesh>
      <mesh position={[0, h + 0.15, 0]} material={MAT.roof}><cylinderGeometry args={[r, r, 0.3, 40]} /></mesh>
      <mesh position={[16, h + 0.5, 0]} material={MAT.grating} castShadow><boxGeometry args={[32, 0.25, 2.6]} /></mesh>
      <mesh position={[16, h + 1.6, 1.3]} material={MAT.yellow}><boxGeometry args={[32, 0.06, 0.06]} /></mesh>
      <mesh position={[16, h + 1.6, -1.3]} material={MAT.yellow}><boxGeometry args={[32, 0.06, 0.06]} /></mesh>
      <AgitatorDrive y={h + 0.3} />
      <RingRail r={r * 0.97} y={h + 1.4} />
      <Ladder r={r} y0={0} y1={h + 1} a={Math.PI / 2} />
    </group>
  );
}

/** Concrete storage silo. */
export function Silo({ dims }: { dims: D }) {
  const { d, h } = dims;
  const r = d / 2;
  return (
    <group>
      <mesh position={[0, h / 2, 0]} material={MAT.concrete} castShadow receiveShadow>
        <cylinderGeometry args={[r, r, h, 48]} />
      </mesh>
      <mesh position={[0, h + 1.5, 0]} material={MAT.concreteDark} castShadow><coneGeometry args={[r * 1.01, 3, 48]} /></mesh>
      <mesh position={[0, h + 4, 0]} material={MAT.roof} castShadow><boxGeometry args={[6, 4, 6]} /></mesh>
      <RingRail r={r * 0.98} y={h + 1.2} />
    </group>
  );
}

/** Falling-film evaporator effect: calandria plus vapour separator. */
export function Evaporator({ dims }: { dims: D }) {
  const { d, h, sd, sh, elev } = dims;
  const top = elev + h;
  return (
    <group>
      <mesh position={[0, elev + h / 2, 0]} material={MAT.cladding} castShadow receiveShadow>
        <cylinderGeometry args={[d / 2, d / 2, h, 24]} />
      </mesh>
      <mesh position={[0, top, 0]} scale={[1, 0.5, 1]} material={MAT.cladding}>
        <sphereGeometry args={[d / 2, 24, 8, 0, TAU, 0, Math.PI / 2]} />
      </mesh>
      <Legs r={d / 2} h={elev} />
      <group position={[0, 0, 6]}>
        <mesh position={[0, top - sh / 2, 0]} material={MAT.cladding} castShadow>
          <cylinderGeometry args={[sd / 2, sd / 2, sh, 24]} />
        </mesh>
        <mesh position={[0, top - sh - 1.5, 0]} rotation={[Math.PI, 0, 0]} material={MAT.cladding}>
          <coneGeometry args={[sd / 2, 3, 24]} />
        </mesh>
        <Legs r={sd / 2 * 0.8} h={top - sh - 1} />
        <Ladder r={sd / 2} y0={0} y1={top + 0.5} a={Math.PI / 2} />
      </group>
      <mesh position={[0, top - 1, 3]} rotation={[Math.PI / 2, 0, 0]} material={MAT.cladding}>
        <cylinderGeometry args={[0.7, 0.7, 6, 12]} />
      </mesh>
      <mesh position={[0, top + 0.2, 3]} material={MAT.grating}><boxGeometry args={[5, 0.2, 12]} /></mesh>
    </group>
  );
}
