import { Html } from '@react-three/drei';
import { AREAS, ZONE_STYLE } from '../data/areas';
import { usePlant } from '../state/store';

/** Clickable area name tags floating over each area. Hidden with CSS, not unmounted (drei Html cleanup). */
export function AreaLabels() {
  const show = usePlant((s) => s.showLabels);
  const active = usePlant((s) => s.activeArea);
  const setArea = usePlant((s) => s.setArea);
  return (
    <group>
      {AREAS.map((a) => {
        const [x0, x1, z0, z1] = a.bbox;
        const y = a.id === '700' ? 100 : a.id === '810' ? 125 : 55;
        return (
          <Html key={a.id} position={[(x0 + x1) / 2, y, (z0 + z1) / 2]} center zIndexRange={[5, 0]}>
            <button
              data-testid={`label-${a.id}`}
              style={{ borderLeft: `3px solid ${ZONE_STYLE[a.zone].chip}`, display: show ? undefined : 'none' }}
              onClick={() => setArea(a.id)}
              className={`whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium shadow-lg transition
                ${active === a.id ? 'bg-cyan-500 text-slate-950' : 'bg-slate-900/80 text-slate-100 hover:bg-slate-700'}`}
            >
              <span className="mono opacity-70 mr-1">{a.id}</span>{a.name}
            </button>
          </Html>
        );
      })}
    </group>
  );
}
