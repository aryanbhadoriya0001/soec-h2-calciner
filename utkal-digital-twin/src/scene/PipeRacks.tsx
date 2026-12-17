import { useMemo } from 'react';
import { MAT, PIPE_PAINT } from './materials';
import { BoxInstances, type BoxInst } from './parts';

type Paint = keyof typeof PIPE_PAINT;
interface Pipe { tier: number; off: number; r: number; paint: Paint }
interface Rack { a: [number, number]; b: [number, number]; pipes: Pipe[] }

const TIERS = [6, 9, 12];
const MAIN: Pipe[] = [
  { tier: 0, off: -3, r: 0.55, paint: 'caustic' }, { tier: 0, off: -1.6, r: 0.55, paint: 'caustic' },
  { tier: 0, off: 0, r: 0.45, paint: 'slurry' }, { tier: 0, off: 1.6, r: 0.5, paint: 'water' },
  { tier: 1, off: -2.6, r: 0.7, paint: 'steam' }, { tier: 1, off: -0.8, r: 0.5, paint: 'steam' },
  { tier: 1, off: 1, r: 0.35, paint: 'water' }, { tier: 1, off: 2.6, r: 0.6, paint: 'water' },
  { tier: 2, off: -2.5, r: 0.25, paint: 'air' }, { tier: 2, off: -1.2, r: 0.3, paint: 'fire' },
];
const BRANCH: Pipe[] = [
  { tier: 0, off: -1.5, r: 0.5, paint: 'caustic' }, { tier: 0, off: 1, r: 0.4, paint: 'water' },
  { tier: 1, off: -1, r: 0.55, paint: 'steam' }, { tier: 1, off: 1.4, r: 0.3, paint: 'water' },
  { tier: 2, off: 0, r: 0.2, paint: 'air' },
];

/** Main pipe rack spine and branch racks (docs/04 section 5). Illustrative. */
export const RACKS: Rack[] = [
  { a: [-520, 0], b: [650, 0], pipes: MAIN },
  { a: [-470, 4], b: [-470, 170], pipes: BRANCH },
  { a: [-322, 4], b: [-322, 115], pipes: BRANCH },
  { a: [-296, -4], b: [-296, -100], pipes: BRANCH },
  { a: [182, -4], b: [182, -118], pipes: BRANCH },
  { a: [118, 4], b: [118, 80], pipes: BRANCH },
  { a: [252, 4], b: [252, 170], pipes: BRANCH },
];

function RackView({ rack }: { rack: Rack }) {
  const alongX = rack.a[1] === rack.b[1];
  const len = alongX ? rack.b[0] - rack.a[0] : rack.b[1] - rack.a[1];
  const sign = Math.sign(len);
  const L = Math.abs(len);
  const W = alongX ? 8 : 6;
  const { members, rails } = useMemo(() => {
    const members: BoxInst[] = [];
    const rails: BoxInst[] = [];
    const pt = (s: number, o: number, y: number): [number, number, number] =>
      alongX ? [rack.a[0] + sign * s, y, rack.a[1] + o] : [rack.a[0] + o, y, rack.a[1] + sign * s];
    const sz = (sAlong: number, sy: number, sAcross: number): [number, number, number] =>
      alongX ? [sAlong, sy, sAcross] : [sAcross, sy, sAlong];
    const top = TIERS[TIERS.length - 1];
    for (let s = 0; s <= L; s += 6) {
      members.push({ p: pt(s, -W / 2, top / 2), s: sz(0.35, top, 0.35) });
      members.push({ p: pt(s, W / 2, top / 2), s: sz(0.35, top, 0.35) });
      for (const y of TIERS) members.push({ p: pt(s, 0, y - 0.6), s: sz(0.3, 0.3, W) });
    }
    for (const y of TIERS) for (const o of [-W / 2, W / 2]) members.push({ p: pt(L / 2, o, y - 0.6), s: sz(L, 0.25, 0.25) });
    rails.push({ p: pt(L / 2, W / 2 - 0.2, TIERS[2] + 0.3), s: sz(L, 0.3, 1.2) }); // cable tray
    return { members, rails };
  }, [rack, alongX, sign, L, W]);
  const mid = alongX ? [(rack.a[0] + rack.b[0]) / 2, (rack.a[1] + rack.b[1]) / 2] : [rack.a[0], (rack.a[1] + rack.b[1]) / 2];
  return (
    <group>
      <BoxInstances items={members} material={MAT.structure} />
      <BoxInstances items={rails} material={MAT.grating} />
      {rack.pipes.map((p, i) => (
        <mesh key={i}
          position={alongX ? [mid[0], TIERS[p.tier] - 0.45 + p.r, rack.a[1] + p.off] : [rack.a[0] + p.off, TIERS[p.tier] - 0.45 + p.r, mid[1]]}
          rotation={alongX ? [0, 0, Math.PI / 2] : [Math.PI / 2, 0, 0]}
          material={PIPE_PAINT[p.paint]} castShadow>
          <cylinderGeometry args={[p.r, p.r, L, 12]} />
        </mesh>
      ))}
    </group>
  );
}

export function PipeRacks() {
  return <group>{RACKS.map((r, i) => <RackView key={i} rack={r} />)}</group>;
}

