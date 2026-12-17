import { useState } from 'react';
import { VAR_BY_ID } from '../data/variables';
import { send, useSim, EMPTY_ALARMS, EMPTY_EVENTS } from '../sim/bridge';
import { usePlant } from '../state/store';
import { Btn, simTime } from './common';

const STATE_TXT = { UNACK: 'Unacknowledged', ACKED: 'Acknowledged', RTN_UNACK: 'Returned, unacknowledged' };

/** Alarm summary in ISA-18.2 style: priority, state, time, tag, message, ack and shelve. */
export function AlarmList({ dense }: { dense?: boolean }) {
  const alarms = useSim((s) => s.snap?.alarms ?? EMPTY_ALARMS);
  const [showShelved, setShowShelved] = useState(false);
  const select = usePlant((s) => s.select);
  const list = alarms.filter((a) => showShelved || !a.shelved);
  return (
    <div className="flex h-full flex-col" data-testid="alarm-list">
      <div className="mb-1 flex items-center gap-2 text-[11px]">
        <Btn small testid="btn-ack-all" onClick={() => void send({ type: 'ackAll' })}>Acknowledge all</Btn>
        <label className="flex items-center gap-1 text-slate-400"><input type="checkbox" checked={showShelved} onChange={(e) => setShowShelved(e.target.checked)} />show shelved</label>
        <span className="ml-auto text-slate-500">{alarms.length} in list | P1 red, P2 amber, P3 yellow | flashing = unacknowledged</span>
      </div>
      <div className="thin-scroll flex-1 overflow-y-auto">
        <table className="w-full text-left text-[11px]">
          <thead className="sticky top-0 bg-slate-900 text-slate-400">
            <tr><th className="px-1">P</th><th>Time</th><th>Tag</th><th>Message</th><th>State</th><th /></tr>
          </thead>
          <tbody>
            {list.map((a) => {
              const col = a.priority === 1 ? 'bg-rose-600' : a.priority === 2 ? 'bg-amber-500' : 'bg-yellow-400';
              const flash = a.state !== 'ACKED' ? 'animate-pulse' : '';
              const d = VAR_BY_ID[a.varId];
              return (
                <tr key={a.id} className={`border-b border-slate-800 ${a.shelved ? 'opacity-50' : ''}`}>
                  <td className="px-1"><span className={`inline-block h-3 w-3 rounded-sm ${col} ${flash}`} /></td>
                  <td className="mono text-slate-400">{simTime(a.raisedAt)}</td>
                  <td className="mono"><button className="text-cyan-300 hover:underline" onClick={() => d && select(d.equip, true)}>{d?.tag}</button></td>
                  <td className={a.state === 'RTN_UNACK' ? 'text-slate-400' : 'text-slate-100'}>{d?.label} {a.limit} {dense ? '' : `| ${a.value.toFixed(d?.dec ?? 1)} ${d?.unit ?? ''} (limit ${a.setpoint})`}</td>
                  <td className="text-slate-400">{STATE_TXT[a.state]}{a.shelved ? ', shelved' : ''}</td>
                  <td className="whitespace-nowrap text-right">
                    {a.state !== 'ACKED' && <button data-testid={`ack-${a.id}`} className="mr-1 rounded bg-slate-700 px-1.5 hover:bg-slate-600" onClick={() => void send({ type: 'ack', id: a.id })}>Ack</button>}
                    <button className="rounded bg-slate-800 px-1.5 hover:bg-slate-700" onClick={() => void send({ type: 'shelve', id: a.id, on: !a.shelved })}>{a.shelved ? 'Unshelve' : 'Shelve'}</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!list.length && <div className="p-2 text-xs text-slate-500">No alarms. Try a troubleshooting scenario or push a control past its limit.</div>}
      </div>
    </div>
  );
}

export function EventLog() {
  const events = useSim((s) => s.snap?.events ?? EMPTY_EVENTS);
  const COL: Record<string, string> = { alarm: 'text-amber-300', rtn: 'text-slate-400', ack: 'text-slate-400', op: 'text-cyan-300', trip: 'text-rose-400', fault: 'text-fuchsia-300', reset: 'text-emerald-300', info: 'text-slate-300' };
  return (
    <div className="thin-scroll h-full overflow-y-auto text-[11px]" data-testid="event-log">
      {[...events].reverse().map((e, i) => (
        <div key={i} className="flex gap-2 border-b border-slate-900 py-0.5">
          <span className="mono w-16 text-slate-500">{simTime(e.t)}</span>
          <span className={`w-12 uppercase ${COL[e.kind]}`}>{e.kind}</span>
          <span className="text-slate-200">{e.text}</span>
        </div>
      ))}
    </div>
  );
}
