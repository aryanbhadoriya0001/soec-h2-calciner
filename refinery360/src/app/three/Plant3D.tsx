/**
 * Procedural 3D plant (Layer 1 - physical). Generic layout, not modelled on any real site.
 * Every zone links to its unit page and live engine data. Camera modes: orbit, top, unit focus, walk (first person),
 * cutaway (transparent column shells showing trays) and flow tracking (particles sized by Sankey flow).
 */
import { useMemo, useRef, useState, useEffect } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Html, PointerLockControls } from "@react-three/drei";
import * as THREE from "three";
import { useEngine } from "../engine/client";
import { useNav } from "../nav";
import { lessonByKey } from "../data/learn";
import { fmt } from "../components/ui";

type V3 = [number, number, number];
const STEEL = "#7c8796", SHELL = "#c9ced6", INSUL = "#a8b3c1", RUST = "#8b5e3c";

interface Zone { key: string; label: string; pos: [number, number]; size: [number, number]; page?: string; area?: string; color: string }
const ZONES: Zone[] = [
  { key: "tanks", label: "Crude tank farm", pos: [-125, -55], size: [50, 50], page: "crude", area: "CDU", color: "#334155" },
  { key: "cdu", label: "CDU / VDU", pos: [-60, -45], size: [50, 40], page: "cdu", area: "CDU", color: "#1e3a5f" },
  { key: "fcc", label: "FCC", pos: [-5, -45], size: [40, 40], page: "fcc", area: "FCC", color: "#3b2f5f" },
  { key: "hcu", label: "Hydrocracker", pos: [45, -45], size: [40, 40], page: "hcu", color: "#1f4d3a" },
  { key: "hdt", label: "Hydrotreaters", pos: [-5, 10], size: [50, 35], page: "hdt", area: "U-330", color: "#1f3f4d" },
  { key: "ccr", label: "Reformer", pos: [45, 10], size: [35, 35], page: "ccr", color: "#4d3b1f" },
  { key: "h2s", label: "Hydrogen & sulphur", pos: [92, 10], size: [40, 35], page: "h2s", area: "U-510", color: "#4d1f2e" },
  { key: "cracker", label: "Steam cracker", pos: [-60, 60], size: [55, 40], page: "cracker", color: "#4d2a1f" },
  { key: "aro", label: "Aromatics", pos: [-5, 62], size: [40, 35], page: "aro", color: "#2e4d1f" },
  { key: "poly", label: "Polymers", pos: [45, 62], size: [45, 35], page: "poly", color: "#1f2e4d" },
  { key: "utilities", label: "Utilities", pos: [95, -45], size: [40, 40], page: "utilities", area: "U-900", color: "#2f3b4d" },
  { key: "products", label: "Product tanks", pos: [140, -55], size: [30, 50], page: "control", area: "U-950", color: "#334155" },
  { key: "flare", label: "Flare", pos: [145, 65], size: [20, 20], page: "safety", color: "#3b1f1f" },
];
const zoneOf = (k: string) => ZONES.find((z) => z.key === k)!;

function Mat({ c, t = 1, e }: { c: string; t?: number; e?: string }) {
  return <meshStandardMaterial color={c} metalness={0.5} roughness={0.5} transparent={t < 1} opacity={t} emissive={e ?? "#000"} emissiveIntensity={e ? 0.6 : 0} />;
}
function Column({ p, h, r, cut, trays = 12, color = SHELL }: { p: V3; h: number; r: number; cut: boolean; trays?: number; color?: string }) {
  return <group position={p}>
    <mesh position={[0, h / 2, 0]} castShadow><cylinderGeometry args={[r, r, h, 24]} /><Mat c={color} t={cut ? 0.18 : 1} /></mesh>
    <mesh position={[0, h, 0]}><sphereGeometry args={[r, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /><Mat c={color} t={cut ? 0.18 : 1} /></mesh>
    {cut && Array.from({ length: trays }, (_, i) => <mesh key={i} position={[0, (h * (i + 1)) / (trays + 1), 0]}><cylinderGeometry args={[r * 0.95, r * 0.95, 0.15, 20]} /><Mat c="#f59e0b" /></mesh>)}
    {Array.from({ length: Math.floor(h / 8) }, (_, i) => <mesh key={"pl" + i} position={[0, 8 * (i + 1), 0]}><torusGeometry args={[r + 0.9, 0.12, 4, 24]} /><Mat c={STEEL} /></mesh>)}
    <mesh position={[r + 0.6, h / 2, 0]}><boxGeometry args={[0.15, h, 0.6]} /><Mat c="#fbbf24" /></mesh>
  </group>;
}
function Vessel({ p, h, r, color = SHELL }: { p: V3; h: number; r: number; color?: string }) {
  return <group position={p}><mesh position={[0, h / 2 + 2, 0]} castShadow><capsuleGeometry args={[r, h, 8, 20]} /><Mat c={color} /></mesh>{[-1, 1].map((s) => <mesh key={s} position={[s * r * 0.7, 1, 0]}><boxGeometry args={[0.4, 2, 0.4]} /><Mat c={STEEL} /></mesh>)}</group>;
}
function HVessel({ p, l, r, rot = 0 }: { p: V3; l: number; r: number; rot?: number }) {
  return <group position={p} rotation={[0, rot, 0]}><mesh position={[0, r + 1, 0]} rotation={[0, 0, Math.PI / 2]} castShadow><capsuleGeometry args={[r, l, 6, 16]} /><Mat c={SHELL} /></mesh>{[-l / 3, l / 3].map((x) => <mesh key={x} position={[x, 0.6, 0]}><boxGeometry args={[0.6, 1.2, r * 1.6]} /><Mat c={STEEL} /></mesh>)}</group>;
}
function Furnace({ p, w, d, h, stack = 30, glow = 0.5 }: { p: V3; w: number; d: number; h: number; stack?: number; glow?: number }) {
  return <group position={p}>
    <mesh position={[0, h / 2, 0]} castShadow><boxGeometry args={[w, h, d]} /><Mat c={RUST} /></mesh>
    <mesh position={[0, h * 0.25, d / 2 + 0.01]}><planeGeometry args={[w * 0.8, h * 0.3]} /><meshBasicMaterial color={new THREE.Color().setHSL(0.06, 1, 0.3 + 0.3 * glow)} /></mesh>
    <mesh position={[0, h + h * 0.2, 0]}><boxGeometry args={[w * 0.6, h * 0.4, d * 0.6]} /><Mat c="#6b4a33" /></mesh>
    <mesh position={[0, h + stack / 2, 0]}><cylinderGeometry args={[1.2, 1.5, stack, 12]} /><Mat c="#5b6470" /></mesh>
  </group>;
}
function Tank({ p, r, h, color = "#d8dde3" }: { p: V3; r: number; h: number; color?: string }) {
  return <group position={p}><mesh position={[0, h / 2, 0]} castShadow receiveShadow><cylinderGeometry args={[r, r, h, 32]} /><Mat c={color} /></mesh><mesh position={[0, h + 0.3, 0]}><cylinderGeometry args={[r * 0.98, r, 0.6, 32]} /><Mat c="#9aa3ad" /></mesh>
    <mesh position={[0, 0.4, 0]}><cylinderGeometry args={[r + 4, r + 4, 0.8, 32, 1, true]} /><meshStandardMaterial color="#475569" side={THREE.DoubleSide} /></mesh></group>;
}
function Sphere({ p, r }: { p: V3; r: number }) {
  return <group position={p}><mesh position={[0, r + 3, 0]} castShadow><sphereGeometry args={[r, 24, 16]} /><Mat c="#e5e7eb" /></mesh>{[0, 1, 2, 3, 4, 5].map((i) => <mesh key={i} position={[Math.cos(i) * r * 0.8, (r + 3) / 2, Math.sin(i) * r * 0.8]}><boxGeometry args={[0.3, r + 3, 0.3]} /><Mat c={STEEL} /></mesh>)}</group>;
}
function CoolingTower({ p }: { p: V3 }) {
  const pts = useMemo(() => Array.from({ length: 12 }, (_, i) => { const y = (i / 11) * 22; const r = 9 - 4 * Math.sin((Math.PI * i) / 11 * 0.9); return new THREE.Vector2(r, y); }), []);
  return <mesh position={p} castShadow><latheGeometry args={[pts, 32]} /><meshStandardMaterial color="#cbd5e1" side={THREE.DoubleSide} /></mesh>;
}
function Structure({ p, w, d, h, levels = 3 }: { p: V3; w: number; d: number; h: number; levels?: number }) {
  const cols: V3[] = [[-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [-w / 2, 0, d / 2], [w / 2, 0, d / 2]];
  return <group position={p}>{cols.map((c, i) => <mesh key={i} position={[c[0], h / 2, c[2]]}><boxGeometry args={[0.5, h, 0.5]} /><Mat c={STEEL} /></mesh>)}
    {Array.from({ length: levels }, (_, i) => <mesh key={"f" + i} position={[0, (h * (i + 1)) / levels, 0]}><boxGeometry args={[w, 0.2, d]} /><Mat c="#5b6675" t={0.85} /></mesh>)}</group>;
}
function Compressor({ p }: { p: V3 }) {
  return <group position={p}><mesh position={[0, 1.5, 0]}><boxGeometry args={[6, 3, 3]} /><Mat c="#2563eb" /></mesh><mesh position={[4, 1.5, 0]}><boxGeometry args={[3, 2.5, 2.5]} /><Mat c="#64748b" /></mesh></group>;
}
function Flare({ p }: { p: V3 }) {
  const flame = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => { if (flame.current) { const s = 1 + 0.15 * Math.sin(clock.elapsedTime * 9) + 0.1 * Math.sin(clock.elapsedTime * 23); flame.current.scale.set(s, 1 + 0.25 * Math.sin(clock.elapsedTime * 5), s); } });
  return <group position={p}><mesh position={[0, 30, 0]}><cylinderGeometry args={[0.6, 1, 60, 10]} /><Mat c="#9ca3af" /></mesh>
    {[0, 1, 2].map((i) => <mesh key={i} position={[Math.cos(i * 2.1) * 8, 15, Math.sin(i * 2.1) * 8]} rotation={[Math.sin(i * 2.1) * 0.25, 0, -Math.cos(i * 2.1) * 0.25]}><cylinderGeometry args={[0.05, 0.05, 32, 4]} /><Mat c="#cbd5e1" /></mesh>)}
    <mesh ref={flame} position={[0, 64, 0]}><coneGeometry args={[1.6, 7, 12]} /><meshBasicMaterial color="#ff8a1f" transparent opacity={0.85} /></mesh>
    <pointLight position={[0, 66, 0]} color="#ff8a1f" intensity={800} distance={80} /></group>;
}
function Building({ p, w, d, h, color = "#475569" }: { p: V3; w: number; d: number; h: number; color?: string }) {
  return <mesh position={[p[0], h / 2, p[2]]} castShadow><boxGeometry args={[w, h, d]} /><Mat c={color} /></mesh>;
}
function Rack({ from, to }: { from: [number, number]; to: [number, number] }) {
  const dx = to[0] - from[0], dz = to[1] - from[1], L = Math.hypot(dx, dz), ang = Math.atan2(dz, dx);
  const n = Math.floor(L / 8);
  return <group position={[from[0], 0, from[1]]} rotation={[0, -ang, 0]}>
    {Array.from({ length: n + 1 }, (_, i) => <group key={i} position={[i * 8, 0, 0]}><mesh position={[0, 3.5, -2.5]}><boxGeometry args={[0.4, 7, 0.4]} /><Mat c={STEEL} /></mesh><mesh position={[0, 3.5, 2.5]}><boxGeometry args={[0.4, 7, 0.4]} /><Mat c={STEEL} /></mesh><mesh position={[0, 7, 0]}><boxGeometry args={[0.4, 0.4, 5.4]} /><Mat c={STEEL} /></mesh></group>)}
    {[-1.8, -0.6, 0.6, 1.8].map((z, i) => <mesh key={z} position={[L / 2, 7.5, z]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.35, 0.35, L, 8]} /><Mat c={["#94a3b8", "#a3a3a3", "#facc15", "#60a5fa"][i]} /></mesh>)}
  </group>;
}

function ZoneEquipment({ z, cut }: { z: Zone; cut: boolean }) {
  const [x, zz] = z.pos; const P = (dx: number, dz: number, y = 0): V3 => [x + dx, y, zz + dz];
  switch (z.key) {
    case "tanks": return <>{[[-12, -12], [12, -12], [-12, 12], [12, 12]].map(([a, b], i) => <Tank key={i} p={P(a, b)} r={9} h={14} />)}</>;
    case "products": return <>{[[-6, -15], [6, -15], [-6, 0], [6, 0]].map(([a, b], i) => <Tank key={i} p={P(a, b)} r={5} h={12} color={i % 2 ? "#e5e7eb" : "#f1f5f9"} />)}<Sphere p={P(-6, 16)} r={5} /><Sphere p={P(6, 16)} r={5} /></>;
    case "cdu": return <><Column p={P(-6, 0)} h={50} r={3.2} cut={cut} trays={16} /><Column p={P(12, 0)} h={34} r={5} cut={cut} trays={6} color={INSUL} /><Furnace p={P(-16, -12)} w={10} d={7} h={12} /><Furnace p={P(10, -14)} w={8} d={6} h={10} stack={25} />
      <HVessel p={P(-16, 10)} l={12} r={2.2} />{[0, 1, 2].map((i) => <HVessel key={i} p={P(-2 + i * 6, 14)} l={5} r={0.8} rot={Math.PI / 2} />)}<Structure p={P(2, 0)} w={6} d={6} h={16} /><Column p={P(0, -10)} h={14} r={1} cut={cut} trays={6} /><Column p={P(2.5, -10)} h={14} r={1} cut={cut} trays={6} /></>;
    case "fcc": return <><Vessel p={P(-6, 0)} h={22} r={4} /><Vessel p={P(6, 2)} h={16} r={6} color={INSUL} /><mesh position={P(-1, 0, 18)}><cylinderGeometry args={[0.8, 0.8, 36, 10]} /><Mat c={SHELL} /></mesh>
      <Column p={P(-15, 10)} h={42} r={3} cut={cut} /><Compressor p={P(10, 14)} /><Building p={P(14, -12)} w={6} d={4} h={10} color="#5b6470" /><Structure p={P(0, 0)} w={22} d={14} h={30} levels={5} /><Furnace p={P(-14, -12)} w={6} d={5} h={8} stack={18} /></>;
    case "hcu": return <><Vessel p={P(-10, -4)} h={16} r={2.4} color="#9aa3ad" /><Vessel p={P(-4, -4)} h={16} r={2.4} color="#9aa3ad" /><Vessel p={P(2, -4)} h={16} r={2.4} color="#9aa3ad" /><Furnace p={P(-12, 10)} w={8} d={6} h={10} /><Column p={P(12, 2)} h={40} r={3} cut={cut} /><HVessel p={P(0, 12)} l={8} r={2} /><Compressor p={P(8, -14)} /></>;
    case "hdt": return <>{[-18, -6, 6, 18].map((dx, i) => <group key={i}><Vessel p={P(dx, -6)} h={12} r={2} color="#9aa3ad" /><Column p={P(dx + 3.5, 6)} h={22} r={1.6} cut={cut} trays={8} /><Furnace p={P(dx, 10)} w={5} d={4} h={7} stack={14} /></group>)}</>;
    case "ccr": return <><mesh position={P(-6, 0, 14)}><cylinderGeometry args={[2.5, 2.5, 28, 16]} /><Mat c="#9aa3ad" /></mesh><Vessel p={P(2, -6)} h={10} r={2} /><Furnace p={P(-6, 10)} w={14} d={6} h={10} /><Column p={P(10, 6)} h={28} r={2} cut={cut} /></>;
    case "h2s": return <><Furnace p={P(-10, -6)} w={16} d={10} h={12} stack={28} /><Vessel p={P(-12, 10)} h={8} r={2} />{[0, 1, 2, 3].map((i) => <Vessel key={i} p={P(-2 + i * 3, 10)} h={6} r={1} />)}<HVessel p={P(10, -6)} l={10} r={2.2} /><Column p={P(8, 8)} h={26} r={1.8} cut={cut} /><Column p={P(14, 8)} h={22} r={1.6} cut={cut} /><mesh position={P(16, -12, 25)}><cylinderGeometry args={[1.2, 1.6, 50, 12]} /><Mat c="#5b6470" /></mesh></>;
    case "cracker": return <>{[-20, -12, -4, 4].map((dx) => <Furnace key={dx} p={P(dx, -10)} w={6} d={10} h={16} stack={14} glow={0.9} />)}<Column p={P(14, -10)} h={30} r={4} cut={cut} /><Compressor p={P(12, 4)} />{[-16, -10, -4, 2].map((dx, i) => <Column key={i} p={P(dx, 12)} h={36 + i * 4} r={2 + (i === 3 ? 1 : 0)} cut={cut} trays={14} />)}<Sphere p={P(20, 12)} r={4} /></>;
    case "aro": return <>{[-12, -6, 0, 6, 12].map((dx, i) => <Column key={dx} p={P(dx, -4)} h={24 + (i % 3) * 8} r={1.8} cut={cut} />)}<Vessel p={P(-10, 10)} h={10} r={2.2} /><Vessel p={P(6, 10)} h={12} r={2.6} /></>;
    case "poly": return <><Vessel p={P(-14, -6)} h={14} r={3} /><Vessel p={P(-4, -6)} h={12} r={3.5} /><Vessel p={P(8, -6)} h={10} r={2.5} />{[-14, -8, -2, 4, 10, 16].map((dx) => <mesh key={dx} position={P(dx, 10, 8)}><cylinderGeometry args={[2.2, 2.2, 16, 16]} /><Mat c="#e5e7eb" /></mesh>)}<Building p={P(14, -4)} w={10} d={8} h={10} color="#3f4b5b" /></>;
    case "utilities": return <><CoolingTower p={P(-10, -8)} /><CoolingTower p={P(10, -8)} /><Building p={P(-8, 12)} w={14} d={10} h={14} color="#4b5563" /><mesh position={P(-8, 12, 26)}><cylinderGeometry args={[1.5, 2, 24, 12]} /><Mat c="#5b6470" /></mesh><Building p={P(10, 12)} w={12} d={8} h={9} color="#3f4b5b" /></>;
    case "flare": return <Flare p={P(0, 0)} />;
    default: return null;
  }
}

const ROUTES: { from: string; to: string; key: string }[] = [
  { from: "tanks", to: "cdu", key: "Crude→CDU/VDU" }, { from: "cdu", to: "fcc", key: "CDU/VDU→VGO (FCC)" }, { from: "cdu", to: "hcu", key: "CDU/VDU→VGO (HCU)" }, { from: "cdu", to: "hdt", key: "CDU/VDU→Gas oil (DHDT)" },
  { from: "cdu", to: "cracker", key: "CDU/VDU→Light naphtha" }, { from: "hdt", to: "ccr", key: "CDU/VDU→Naphtha (NHT/CCR)" }, { from: "ccr", to: "aro", key: "Naphtha (NHT/CCR)→Aromatics" }, { from: "cracker", to: "poly", key: "Steam cracker→Polymers" },
  { from: "fcc", to: "products", key: "VGO (FCC)→Gasoline" }, { from: "hcu", to: "products", key: "VGO (HCU)→Diesel" }, { from: "hdt", to: "products", key: "Gas oil (DHDT)→Diesel" }, { from: "aro", to: "products", key: "Aromatics→Petrochemicals" },
];
function FlowParticles() {
  const base = useEngine((s) => s.base)!;
  const flows = useMemo(() => {
    const m = new Map(base.sankey.links.map((l) => [`${l.source}→${l.target}`, l.value]));
    return ROUTES.map((r) => ({ ...r, v: m.get(r.key) ?? 50, a: zoneOf(r.from).pos, b: zoneOf(r.to).pos }));
  }, [base]);
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    flows.forEach((f, i) => {
      const im = refs.current[i]; if (!im) return;
      const n = im.count;
      for (let k = 0; k < n; k++) {
        const u = ((clock.elapsedTime * 0.08 + k / n) % 1);
        dummy.position.set(f.a[0] + (f.b[0] - f.a[0]) * u, 9 + Math.sin(u * Math.PI) * 6, f.a[1] + (f.b[1] - f.a[1]) * u);
        dummy.updateMatrix(); im.setMatrixAt(k, dummy.matrix);
      }
      im.instanceMatrix.needsUpdate = true;
    });
  });
  return <>{flows.map((f, i) => <group key={f.key}><instancedMesh ref={(el) => { refs.current[i] = el; }} args={[undefined, undefined, 14]}><sphereGeometry args={[0.6 + Math.sqrt(f.v) / 12, 10, 8]} /><meshBasicMaterial color={["#22d3ee", "#f59e0b", "#a78bfa", "#34d399", "#f472b6"][i % 5]} /></instancedMesh>
    <Html position={[(f.a[0] + f.b[0]) / 2, 18, (f.a[1] + f.b[1]) / 2]} center style={{ pointerEvents: "none" }}><div className="text-[10px] bg-slate-900/80 px-1 rounded text-slate-200 whitespace-nowrap">{f.key.split("→")[1]} {fmt(f.v, 0)} t/h</div></Html></group>)}</>;
}

function CameraRig({ mode, focus, controls }: { mode: string; focus: Zone | null; controls: React.RefObject<any> }) {
  const { camera } = useThree();
  const target = useRef(new THREE.Vector3());
  const keys = useRef<Record<string, boolean>>({});
  useEffect(() => {
    const d = (e: KeyboardEvent) => { keys.current[e.key.toLowerCase()] = true; }, u = (e: KeyboardEvent) => { keys.current[e.key.toLowerCase()] = false; };
    window.addEventListener("keydown", d); window.addEventListener("keyup", u); return () => { window.removeEventListener("keydown", d); window.removeEventListener("keyup", u); };
  }, []);
  useEffect(() => {
    if (mode === "top") { camera.position.set(0, 320, 1); target.current.set(0, 0, 0); }
    else if (mode === "orbit") { camera.position.set(-170, 140, 200); target.current.set(0, 0, 0); }
    else if (mode === "walk") { camera.position.set(-95, 1.8, -10); }
    if (focus && mode === "focus") { camera.position.set(focus.pos[0] + 45, 45, focus.pos[1] + 55); target.current.set(focus.pos[0], 8, focus.pos[1]); }
    if (controls.current && mode !== "walk") { controls.current.target.copy(target.current); controls.current.update(); }
  }, [mode, focus?.key]);
  useFrame((_, dt) => {
    if (mode !== "walk") return;
    const sp = (keys.current["shift"] ? 30 : 12) * dt;
    const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
    if (keys.current["w"]) camera.position.addScaledVector(fwd, sp); if (keys.current["s"]) camera.position.addScaledVector(fwd, -sp);
    if (keys.current["d"]) camera.position.addScaledVector(right, sp); if (keys.current["a"]) camera.position.addScaledVector(right, -sp);
    camera.position.y = 1.8;
  });
  return null;
}

function ZonePad({ z, sel, alarm, onSel }: { z: Zone; sel: boolean; alarm: boolean; onSel: (z: Zone) => void }) {
  const [hover, setHover] = useState(false);
  return <group>
    <mesh position={[z.pos[0], 0.05, z.pos[1]]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow onClick={(e) => { e.stopPropagation(); onSel(z); }} onPointerOver={() => setHover(true)} onPointerOut={() => setHover(false)}>
      <planeGeometry args={z.size} /><meshStandardMaterial color={alarm ? "#7f1d1d" : sel ? "#0e7490" : hover ? "#334155" : z.color} />
    </mesh>
    <Html position={[z.pos[0], 0, z.pos[1] + z.size[1] / 2 + 2]} center style={{ pointerEvents: "none" }}><div className={`text-[11px] px-1.5 py-0.5 rounded whitespace-nowrap ${alarm ? "bg-rose-700 blink" : sel ? "bg-cyan-700" : "bg-slate-900/80"} text-white`}>{z.label}</div></Html>
  </group>;
}

function Scene({ mode, cut, flow, sel, setSel }: { mode: string; cut: boolean; flow: boolean; sel: Zone | null; setSel: (z: Zone | null) => void }) {
  const controls = useRef<any>(null);
  const snap = useEngine((s) => s.snap);
  const alarmAreas = useMemo(() => {
    const s = new Set<string>(); const meta = useEngine.getState().meta;
    snap?.alarms.filter((a) => a.active).forEach((a) => { const m = meta[a.tag.split(".")[0]]; if (m) s.add(m.area); });
    return s;
  }, [snap]);
  return <>
    <color attach="background" args={["#0b1220"]} /><fog attach="fog" args={["#0b1220", 250, 650]} />
    <hemisphereLight args={["#cfe3ff", "#1b2433", 1.1]} /><directionalLight position={[120, 200, 80]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-220} shadow-camera-right={220} shadow-camera-top={220} shadow-camera-bottom={-220} />
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow onClick={() => setSel(null)}><planeGeometry args={[600, 400]} /><meshStandardMaterial color="#1a2230" /></mesh>
    {[-20, 38].map((z) => <mesh key={z} position={[0, 0.03, z]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[360, 7]} /><meshStandardMaterial color="#2a313c" /></mesh>)}
    {[-95, 70, 118].map((x) => <mesh key={x} position={[x, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}><planeGeometry args={[7, 220]} /><meshStandardMaterial color="#2a313c" /></mesh>)}
    <Rack from={[-150, -20]} to={[160, -20]} /><Rack from={[-90, 38]} to={[120, 38]} /><Rack from={[-30, -20]} to={[-30, 38]} />
    <Building p={[-110, 0, 20]} w={16} d={12} h={6} color="#475569" />
    <Html position={[-110, 9, 20]} center style={{ pointerEvents: "none" }}><div className="text-[10px] bg-slate-900/80 px-1 rounded text-slate-200">Control room</div></Html>
    {ZONES.map((z) => <group key={z.key}><ZonePad z={z} sel={sel?.key === z.key} alarm={!!z.area && alarmAreas.has(z.area)} onSel={setSel} /><group onClick={(e) => { e.stopPropagation(); setSel(z); }}><ZoneEquipment z={z} cut={cut} /></group></group>)}
    {flow && <FlowParticles />}
    {mode === "walk" ? <PointerLockControls /> : <OrbitControls ref={controls} makeDefault maxPolarAngle={Math.PI / 2.05} enableDamping />}
    <CameraRig mode={mode} focus={sel} controls={controls} />
  </>;
}

function InfoPanel({ z, onClose }: { z: Zone; onClose: () => void }) {
  const b = useEngine((s) => s.base)!; const snap = useEngine((s) => s.snap);
  const go = useNav((s) => s.go);
  const L = z.page ? lessonByKey(z.page) : undefined;
  const units = (L?.units ?? []).map((id) => b.units.find((u) => u.id === id)).filter(Boolean);
  const meta = useEngine((s) => s.meta);
  const live = z.area && snap ? Object.values(meta).filter((m) => m.area === z.area && m.kind !== "status").slice(0, 6) : [];
  return <div className="absolute top-3 right-3 w-[360px] card p-3 max-h-[85%] overflow-auto">
    <div className="flex justify-between"><div className="font-semibold text-cyan-200">{z.label}</div><button className="btn" onClick={onClose}>×</button></div>
    {L && <div className="text-[12px] text-slate-300 mt-1">{L.oneLiner}</div>}
    {z.key === "flare" && <div className="text-[12px] text-slate-300 mt-1">The flare safely burns gas released by relief valves during upsets. Engine flare load in the base case: {fmt(b.fuel.flareMW, 1)} MW.</div>}
    {units.slice(0, 2).map((u: any) => <div key={u.id} className="mt-2"><div className="text-[11px] text-slate-400">{u.id} {u.name} · feed {fmt(u.inlets.reduce((a: number, s: any) => a + s.tph, 0), 0)} t/h</div>
      <div className="grid grid-cols-2 gap-1 mt-1">{u.kpis.slice(0, 6).map((k: any) => <div key={k.key} className="text-[11px] bg-slate-900/60 rounded px-1"><div className="text-slate-400 truncate">{k.label}</div><div className="num">{fmt(k.value, Math.abs(k.value) < 10 ? 2 : 1)} {k.unit}</div></div>)}</div></div>)}
    {live.length > 0 && <div className="mt-2"><div className="text-[11px] text-slate-400">Live (dynamic plant)</div>{live.map((m) => <div key={m.tag} className="flex justify-between text-[11px] num"><span>{m.tag} {m.desc}</span><span>{fmt(snap!.values[m.tag], 1)} {m.unit}</span></div>)}</div>}
    <div className="flex gap-2 mt-3 flex-wrap">{z.page && <button className="btn btn-on" onClick={() => go(z.page!, z.area)}>Open {z.page === "control" ? "control room" : "unit page"}</button>}{z.area && z.page !== "control" && <button className="btn" onClick={() => go("control", z.area)}>Control room</button>}</div>
    <div className="text-[10px] text-slate-500 mt-2">Digital-twin object: zone {z.key} · layers: physical (this view), process (unit model), control ({z.area ?? "no dynamic model"}), analytics.</div>
  </div>;
}

export default function Plant3D({ active = true }: { active?: boolean }) {
  const [mode, setMode] = useState("orbit");
  const [cut, setCut] = useState(false); const [flow, setFlow] = useState(true);
  const [sel, setSel] = useState<Zone | null>(null);
  const pick = (z: Zone | null) => { setSel(z); if (z && mode !== "walk") setMode("focus"); };
  return <div className="relative h-full min-h-[600px]">
    <Canvas frameloop={active ? "always" : "never"} shadows camera={{ position: [-170, 140, 200], fov: 45, near: 0.5, far: 2000 }} dpr={[1, 2]}>
      <Scene mode={mode} cut={cut} flow={flow} sel={sel} setSel={pick} />
    </Canvas>
    <div className="absolute top-3 left-3 card p-2 flex flex-wrap gap-1 items-center max-w-[640px]">
      <span className="text-[11px] text-slate-400 mr-1">Camera</span>
      {[["orbit", "Orbit"], ["top", "Top view"], ["focus", "Unit focus"], ["walk", "Walk (WASD)"]].map(([k, l]) => <button key={k} className={`btn ${mode === k ? "btn-on" : ""}`} onClick={() => setMode(k)}>{l}</button>)}
      <button className={`btn ${cut ? "btn-on" : ""}`} onClick={() => setCut(!cut)}>Cutaway columns</button>
      <button className={`btn ${flow ? "btn-on" : ""}`} onClick={() => setFlow(!flow)}>Flow tracking</button>
    </div>
    <div className="absolute bottom-3 left-3 text-[11px] text-slate-400 card px-2 py-1">{mode === "walk" ? "Click the view to look around with the mouse, WASD to walk, Shift to run, Esc to release." : "Drag to rotate · scroll to zoom · right-drag to pan · click any unit (equipment or its coloured pad) to select it. Pads turn red when that area has an active alarm."} Generic layout — not any real site.</div>
    {sel && <InfoPanel z={sel} onClose={() => setSel(null)} />}
  </div>;
}
