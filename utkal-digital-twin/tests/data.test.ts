import { describe, expect, it } from 'vitest';
import { AREAS } from '../src/data/areas';
import { EQUIPMENT } from '../src/data/equipment';
import { SOURCES } from '../src/data/sources';
import { FLOW_PATHS, STREAM_STYLE } from '../src/data/streams';
import { KIND_INFO } from '../src/data/kindInfo';

describe('plant data integrity', () => {
  it('equipment tags are unique', () => {
    const tags = EQUIPMENT.map((e) => e.tag);
    expect(new Set(tags).size).toBe(tags.length);
  });

  it('every equipment item belongs to a defined area', () => {
    const ids = new Set(AREAS.map((a) => a.id));
    for (const e of EQUIPMENT) expect(ids.has(e.area), e.tag).toBe(true);
  });

  it('every area has at least one equipment item', () => {
    for (const a of AREAS) expect(EQUIPMENT.some((e) => e.area === a.id), a.id).toBe(true);
  });

  it('every cited source id exists', () => {
    for (const e of EQUIPMENT) for (const s of e.sources) expect(SOURCES[s], `${e.tag} cites ${s}`).toBeDefined();
  });

  it('public [P] and secondary [S] items cite at least one source', () => {
    for (const e of EQUIPMENT.filter((x) => x.basis === 'P' || x.basis === 'S')) {
      expect(e.sources.length, e.tag).toBeGreaterThan(0);
    }
  });

  it('process equipment lists inlets, outlets and function', () => {
    for (const e of EQUIPMENT.filter((x) => x.area !== '900')) {
      expect(e.function.length, e.tag).toBeGreaterThan(20);
      expect(e.inlets.length, e.tag).toBeGreaterThan(0);
      expect(e.outlets.length, e.tag).toBeGreaterThan(0);
    }
  });

  it('dimensions are positive and units sit inside their area (with margin)', () => {
    for (const e of EQUIPMENT) {
      for (const v of Object.values(e.dims)) expect(v, e.tag).toBeGreaterThanOrEqual(0);
      if (e.kind === 'conveyor') { expect(e.path?.length, e.tag).toBeGreaterThan(1); continue; }
      const a = AREAS.find((x) => x.id === e.area)!;
      const [x0, x1, z0, z1] = a.bbox;
      for (const [x, z] of e.positions) {
        expect(x, `${e.tag} x`).toBeGreaterThanOrEqual(x0 - 40);
        expect(x, `${e.tag} x`).toBeLessThanOrEqual(x1 + 40);
        expect(z, `${e.tag} z`).toBeGreaterThanOrEqual(z0 - 40);
        expect(z, `${e.tag} z`).toBeLessThanOrEqual(z1 + 40);
      }
    }
  });

  it('areas do not overlap', () => {
    for (let i = 0; i < AREAS.length; i++) for (let j = i + 1; j < AREAS.length; j++) {
      const [a0, a1, a2, a3] = AREAS[i].bbox, [b0, b1, b2, b3] = AREAS[j].bbox;
      const overlap = a0 < b1 && b0 < a1 && a2 < b3 && b2 < a3;
      expect(overlap, `${AREAS[i].id} vs ${AREAS[j].id}`).toBe(false);
    }
  });

  it('every flow path has a known stream type and at least two points', () => {
    for (const f of FLOW_PATHS) {
      expect(STREAM_STYLE[f.type], f.id).toBeDefined();
      expect(f.points.length, f.id).toBeGreaterThan(1);
    }
  });

  it('learning content exists for every process equipment kind used', () => {
    const kinds = new Set(EQUIPMENT.map((e) => e.kind));
    for (const k of kinds) expect(KIND_INFO[k], k).toBeDefined();
  });

  it('calcination stoichiometry used in the docs: 1.530 t hydrate per t alumina', () => {
    const hydrate = (2 * 78.0) / 101.96;
    expect(hydrate).toBeCloseTo(1.53, 3);
  });
});
