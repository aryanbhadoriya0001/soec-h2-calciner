import * as THREE from 'three';

const std = (color: string, roughness = 0.7, metalness = 0.1, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

/** Shared materials: one instance each keeps draw state small. */
export const MAT = {
  steel: std('#7d8791', 0.45, 0.6),
  structure: std('#4b5c6b', 0.6, 0.4),
  cladding: std('#c7ccd2', 0.32, 0.7),
  tankWhite: std('#d9d6cf', 0.6, 0.15),
  tankRed: std('#8d5a46', 0.75, 0.15),
  concrete: std('#a19d94', 0.95, 0),
  concreteDark: std('#77736b', 0.95, 0),
  grating: std('#363c43', 0.8, 0.4),
  yellow: std('#e3b21c', 0.5, 0.2),
  dark: std('#1f2328', 0.8, 0.2),
  belt: std('#18191b', 0.9, 0),
  roof: std('#5d6670', 0.6, 0.4),
  refractory: std('#9c4a1e', 0.8, 0, { emissive: new THREE.Color('#ff5a00'), emissiveIntensity: 0.6 }),
  liquorRed: std('#4a2a1c', 0.15, 0.1, { transparent: true, opacity: 0.85 }),
  liquorClear: std('#3d5a4a', 0.1, 0.1, { transparent: true, opacity: 0.8 }),
  water: std('#2f6f7a', 0.1, 0.1),
  mud: std('#7a2d1c', 1, 0),
  mudDark: std('#5a1e14', 1, 0),
  liner: std('#2b2b2b', 0.9, 0),
  ground: std('#56603f', 1, 0),
  site: std('#6f685c', 1, 0),
  asphalt: std('#2d3035', 0.95, 0),
  hill: std('#4a5a36', 1, 0, { flatShading: true }),
  plume: std('#f1f5f9', 1, 0, { transparent: true, opacity: 0.28, depthWrite: false }),
  smoke: std('#cbd5e1', 1, 0, { transparent: true, opacity: 0.22, depthWrite: false }),
  fence: std('#9aa3ad', 0.6, 0.5, { transparent: true, opacity: 0.35 }),
  rail: std('#5b5148', 0.6, 0.7),
};

/** Pipeline paint after IS 2379 (shade names to verify) [L]. */
export const PIPE_PAINT = {
  steam: std('#c0c4c8', 0.35, 0.7),
  water: std('#2e8b57', 0.6, 0.2),
  caustic: std('#4b2a6b', 0.6, 0.2),
  air: std('#87ceeb', 0.6, 0.2),
  slurry: std('#7a5040', 0.7, 0.2),
  fire: std('#b91c1c', 0.6, 0.2),
};

const cache = new Map<string, THREE.MeshStandardMaterial>();
/** Material for a given hex colour, cached. */
export function colorMat(color: string, roughness = 0.7) {
  const key = `${color}-${roughness}`;
  let m = cache.get(key);
  if (!m) {
    m = std(color, roughness, 0.1);
    cache.set(key, m);
  }
  return m;
}
