import { AREAS, ZONE_STYLE } from '../data/areas';
import { EQUIPMENT } from '../data/equipment';
import type { Zone } from '../data/types';
import { usePlant } from '../state/store';

const ORDER: Zone[] = ['red', 'white', 'utility', 'offsite', 'admin'];

export function LeftNav() {
  const active = usePlant((s) => s.activeArea);
  const selected = usePlant((s) => s.selectedTag);
  const setArea = usePlant((s) => s.setArea);
  const select = usePlant((s) => s.select);
  return (
    <nav className="panel thin-scroll pointer-events-auto absolute bottom-12 left-0 top-14 w-64 overflow-y-auto border-l-0 p-3">
      {ORDER.map((zone) => (
        <section key={zone} className="mb-3">
          <h3 className="mb-1 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-widest text-slate-400">
            <span className="h-2 w-2 rounded-sm" style={{ background: ZONE_STYLE[zone].chip }} />
            {ZONE_STYLE[zone].label}
          </h3>
          {AREAS.filter((a) => a.zone === zone).map((a) => (
            <div key={a.id}>
              <button
                data-testid={`nav-${a.id}`}
                onClick={() => setArea(active === a.id ? null : a.id)}
                className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs transition ${active === a.id ? 'bg-slate-700 text-white' : 'text-slate-300 hover:bg-slate-800'}`}
              >
                <span className="mono w-8 text-slate-500">{a.id}</span>
                <span className="flex-1">{a.name}</span>
              </button>
              {active === a.id && (
                <ul className="mb-1 ml-10 border-l border-slate-700 pl-2">
                  {EQUIPMENT.filter((e) => e.area === a.id).map((e) => (
                    <li key={e.tag}>
                      <button
                        data-testid={`eq-${e.tag}`}
                        onClick={() => select(e.tag, true)}
                        className={`w-full rounded px-1.5 py-0.5 text-left text-[11px] ${selected === e.tag ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:text-slate-100'}`}
                      >
                        <span className="mono">{e.tag}</span> {e.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      ))}
    </nav>
  );
}
