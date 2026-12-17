/**
 * Reliability and root-cause analysis tools (educational) [L]:
 *  - Fault tree evaluation with AND/OR gates, independent basic events: OR: 1 - prod(1 - p), AND: prod(p);
 *    minimal cut sets by MOCUS (R-NUREG0492-1981); Birnbaum / Fussell-Vesely importance
 *  - FMEA risk priority number RPN = S x O x D (R-IEC60812-2018)
 *  - Weibull reliability R(t) = exp(-(t/eta)^beta), hazard h(t) = (beta/eta)(t/eta)^(beta-1); MTBF = eta Gamma(1 + 1/beta)
 *  - Inherent availability A = MTBF / (MTBF + MTTR); k-out-of-n redundancy with identical units
 * Probabilities, MTBF and MTTR values used in the scenarios are illustrative [A], not plant data.
 */
export interface FtNode { id: string; label: string; gate?: "AND" | "OR"; p?: number; children?: FtNode[] }

export function ftProbability(n: FtNode, override: Record<string, number> = {}): number {
  if (!n.gate) return override[n.id] ?? n.p ?? 0;
  const ps = (n.children ?? []).map((c) => ftProbability(c, override));
  return n.gate === "AND" ? ps.reduce((a, b) => a * b, 1) : 1 - ps.reduce((a, b) => a * (1 - b), 1);
}

/** Minimal cut sets by top-down MOCUS expansion and absorption. */
export function minimalCutSets(top: FtNode): string[][] {
  const expand = (n: FtNode): string[][] => {
    if (!n.gate) return [[n.id]];
    const kids = (n.children ?? []).map(expand);
    if (n.gate === "OR") return kids.flat();
    return kids.reduce<string[][]>((acc, k) => acc.flatMap((a) => k.map((b) => [...new Set([...a, ...b])])), [[]]);
  };
  const sets = expand(top).map((s) => s.sort());
  const minimal = sets.filter((s, i) => !sets.some((o, j) => j !== i && o.length < s.length && o.every((x) => s.includes(x))));
  const uniq = new Map(minimal.map((s) => [s.join("|"), s]));
  return [...uniq.values()].sort((a, b) => a.length - b.length);
}

export function basicEvents(n: FtNode, out: FtNode[] = []): FtNode[] { if (!n.gate) out.push(n); else for (const c of n.children ?? []) basicEvents(c, out); return out; }

/** Birnbaum importance dP_top/dp_i and Fussell-Vesely fraction of top probability involving event i. */
export function importance(top: FtNode) {
  const P = ftProbability(top);
  return basicEvents(top).map((e) => {
    const p1 = ftProbability(top, { [e.id]: 1 }), p0 = ftProbability(top, { [e.id]: 0 });
    return { id: e.id, label: e.label, p: e.p ?? 0, birnbaum: p1 - p0, fussellVesely: P > 0 ? (P - p0) / P : 0 };
  }).sort((a, b) => b.fussellVesely - a.fussellVesely);
}

export interface FmeaRow { item: string; mode: string; effect: string; cause: string; S: number; O: number; D: number; detection: string }
export const rpn = (r: FmeaRow) => r.S * r.O * r.D;

function gammaFn(z: number): number { // Lanczos approximation
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gammaFn(1 - z));
  z -= 1; let x = c[0]; for (let i = 1; i < g + 2; i++) x += c[i] / (z + i);
  const t = z + g + 0.5; return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}
export const weibullR = (t: number, beta: number, eta: number) => Math.exp(-Math.pow(t / eta, beta));
export const weibullHazard = (t: number, beta: number, eta: number) => (beta / eta) * Math.pow(t / eta, beta - 1);
export const weibullMtbf = (beta: number, eta: number) => eta * gammaFn(1 + 1 / beta);
export const availability = (mtbf: number, mttr: number) => mtbf / (mtbf + mttr);
/** Probability that at least k of n identical, independent units (each availability a) are available. */
export function kOutOfN(k: number, n: number, a: number): number {
  let s = 0; const C = (n2: number, r: number) => { let x = 1; for (let i = 1; i <= r; i++) x = (x * (n2 - r + i)) / i; return x; };
  for (let i = k; i <= n; i++) s += C(n, i) * a ** i * (1 - a) ** (n - i);
  return s;
}

/** Illustrative equipment reliability register [A] (orders of magnitude typical of open reliability literature; NOT OREDA data). */
export const EQUIPMENT_RELIABILITY: { tag: string; name: string; beta: number; eta: number; mttr: number; config: string }[] = [
  { tag: "P-101A/B", name: "Crude charge pumps (2 x 100 %)", beta: 1.3, eta: 26000, mttr: 72, config: "1oo2" },
  { tag: "H-101", name: "CDU furnace", beta: 2.0, eta: 60000, mttr: 240, config: "1oo1" },
  { tag: "K-201", name: "FCC main air blower", beta: 1.6, eta: 45000, mttr: 336, config: "1oo1" },
  { tag: "K-331A/B", name: "DHDT recycle gas compressors", beta: 1.5, eta: 30000, mttr: 168, config: "1oo2" },
  { tag: "K-601", name: "Cracked gas compressor", beta: 1.6, eta: 50000, mttr: 336, config: "1oo1" },
  { tag: "B-901A/B/C", name: "Package boilers (3 x 50 %)", beta: 1.4, eta: 35000, mttr: 120, config: "2oo3" },
  { tag: "CT-901", name: "Cooling tower fan cells (8, need 6)", beta: 1.2, eta: 20000, mttr: 48, config: "6oo8" },
];

export function equipmentAvailability() {
  return EQUIPMENT_RELIABILITY.map((e) => {
    const mtbf = weibullMtbf(e.beta, e.eta), a = availability(mtbf, e.mttr);
    const m = /^(\d+)oo(\d+)$/.exec(e.config);
    const sys = m ? kOutOfN(+m[1], +m[2], a) : a;
    return { ...e, mtbf, unitAvailability: a, systemAvailability: sys, R1y: weibullR(8760, e.beta, e.eta) };
  });
}
