import { useMemo } from 'react';
import { AREAS, ZONE_STYLE } from '../data/areas';
import { MAT, colorMat } from './materials';
import { BoxInstances, type BoxInst } from './parts';

/** Fenced site (model coordinates, metres). */
export const SITE = { x0: -820, x1: 720, z0: -460, z1: 480 };

const ROADS: { a: [number, number]; b: [number, number] }[] = [
  { a: [-820, -440], b: [720, -440] },
  { a: [-820, 22], b: [720, 22] },
  { a: [-820, 248], b: [720, 248] },
  { a: [-820, 392], b: [720, 392] },
  { a: [-410, 22], b: [-410, 392] },
  { a: [-125, -440], b: [-125, 392] },
  { a: [165, -440], b: [165, 248] },
  { a: [341, -440], b: [341, 392] },
  { a: [516, 22], b: [516, 392] },
  { a: [0, 392], b: [0, 480] },
];

function seeded(n: number) {
  let s = n;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function Site() {
  const hills = useMemo(() => {
    const r = seeded(42);
    return Array.from({ length: 34 }, () => {
      const a = r() * Math.PI * 2;
      const dist = 2600 + r() * 2200;
      return { p: [Math.cos(a) * dist, 0, Math.sin(a) * dist] as [number, number, number], rad: 350 + r() * 700, h: 120 + r() * 300 };
    });
  }, []);
  const fence = useMemo<BoxInst[]>(() => {
    const { x0, x1, z0, z1 } = SITE;
    const items: BoxInst[] = [
      { p: [(x0 + x1) / 2, 1.2, z0], s: [x1 - x0, 2.4, 0.15] },
      { p: [(x0 + x1) / 2, 1.2, z1], s: [x1 - x0, 2.4, 0.15] },
      { p: [x0, 1.2, (z0 + z1) / 2], s: [0.15, 2.4, z1 - z0] },
      { p: [x1, 1.2, (z0 + z1) / 2], s: [0.15, 2.4, z1 - z0] },
    ];
    return items;
  }, []);
  const sleepers = useMemo<BoxInst[]>(() => {
    const items: BoxInst[] = [];
    for (let x = 560; x < 2400; x += 1.2) items.push({ p: [x, 0.35, 300], s: [0.25, 0.15, 2.6] });
    return items;
  }, []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} material={MAT.ground} receiveShadow>
        <planeGeometry args={[16000, 16000]} />
      </mesh>
      <mesh position={[(SITE.x0 + SITE.x1) / 2, 0.02, (SITE.z0 + SITE.z1) / 2]} material={MAT.site} receiveShadow>
        <boxGeometry args={[SITE.x1 - SITE.x0, 0.1, SITE.z1 - SITE.z0]} />
      </mesh>
      {AREAS.map((a) => {
        const [x0, x1, z0, z1] = a.bbox;
        return (
          <mesh key={a.id} position={[(x0 + x1) / 2, 0.1, (z0 + z1) / 2]} material={colorMat(ZONE_STYLE[a.zone].pad, 0.95)} receiveShadow>
            <boxGeometry args={[x1 - x0 + 12, 0.12, z1 - z0 + 12]} />
          </mesh>
        );
      })}
      {ROADS.map(({ a, b }, i) => {
        const horiz = a[1] === b[1];
        return (
          <mesh key={i} position={[(a[0] + b[0]) / 2, 0.14, (a[1] + b[1]) / 2]} material={MAT.asphalt} receiveShadow>
            <boxGeometry args={[horiz ? b[0] - a[0] + 10 : 10, 0.1, horiz ? 10 : b[1] - a[1] + 10]} />
          </mesh>
        );
      })}
      <BoxInstances items={fence} material={MAT.fence} />
      {/* rail siding from the east to the alumina loading station */}
      <mesh position={[1480, 0.15, 300]} material={colorMat('#5d5650', 1)} receiveShadow><boxGeometry args={[1840, 0.3, 5]} /></mesh>
      <BoxInstances items={sleepers} material={colorMat('#4a3b2f', 1)} />
      {[-0.75, 0.75].map((dz) => (
        <mesh key={dz} position={[1480, 0.5, 300 + dz]} material={MAT.rail}><boxGeometry args={[1840, 0.15, 0.1]} /></mesh>
      ))}
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={i} position={[640 + i * 16, 2.6, 300]} material={colorMat(i % 2 ? '#6b4f3a' : '#7a5c44', 0.8)} castShadow>
          <boxGeometry args={[14.5, 3.8, 3]} />
        </mesh>
      ))}
      {hills.map((h, i) => (
        <mesh key={i} position={[h.p[0], h.h / 2 - 5, h.p[2]]} material={MAT.hill}>
          <coneGeometry args={[h.rad, h.h, 7]} />
        </mesh>
      ))}
    </group>
  );
}
