'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Kpi, Sev, Empty } from './ui';
import { HM } from '@/lib/fmt';
import { monthLabel } from '@/lib/months';

const sgn = m => (m > 0 ? '+' : m < 0 ? '−' : '±') + HM(Math.abs(m));
const dd = (month, d) => `${String(d + 1).padStart(2, '0')}/${month.slice(5, 7)}`;

/* Report of what a roster update changes in one month */
export default function ChangeReport({ r, compact }) {
  const [all, setAll] = useState(false);
  if (r.newMonth) return (
    <div className="card" style={{ background: 'var(--panel2)', marginBottom: 12 }}>
      <h3>{monthLabel(r.month)} — new month<span className="sp" /><span className="pill approved">NEW</span></h3>
      <div className="grid k4">
        <Kpi v={r.perPilot.length} l="Pilots" s="added to this month" />
        <Kpi v={HM(r.sectorAfter)} l="Sector block hours" s={`pilot hours ${HM(r.pilotHoursAfter)}`} />
        <Kpi v={r.alertsAfter} l="Violations" s={r.history ? `checked with ${monthLabel(r.history)} as history` : 'no previous month loaded'} alert={r.alertsAfter > 0} />
      </div>
    </div>);
  const items = all ? r.items : r.items.slice(0, 12);
  return (
    <div className="card" style={{ background: 'var(--panel2)', marginBottom: 12 }}>
      <h3>{monthLabel(r.month)} — days {dd(r.month, r.range[0])} to {dd(r.month, r.range[1])}<span className="sp" />{r.total ? <span className="pill pending">{r.total} CHANGE{r.total > 1 ? 'S' : ''}</span> : <span className="pill approved">NO CHANGE</span>}</h3>
      <div className="grid k4">
        <Kpi v={r.total} l="Changes" s={`${r.added} flights added · ${r.removed} removed · ${r.modified} changed · ${r.other} other`} />
        <Kpi v={r.pilots} l="Pilots affected" s={r.perPilot.filter(p => p.isNew).length ? `${r.perPilot.filter(p => p.isNew).length} new pilot(s)` : 'same crew list'} />
        <Kpi v={sgn(r.sectorAfter - r.sectorBefore)} l="Sector block hours" s={`${HM(r.sectorBefore)} → ${HM(r.sectorAfter)}`} />
        <Kpi v={sgn(r.pilotHoursAfter - r.pilotHoursBefore)} l="Hours flown by pilots" s={`${HM(r.pilotHoursBefore)} → ${HM(r.pilotHoursAfter)}`} />
        <Kpi v={`${r.alertsBefore} → ${r.alertsAfter}`} l="Violations" s={`${r.newAlerts.length} new alert(s) · ${r.cleared.length} cleared`} alert={r.alertsAfter > r.alertsBefore} />
      </div>
      {!compact && r.total > 0 && <>
        <div className="scroll" style={{ marginTop: 12 }}><table className="t"><thead><tr><th>Pilot</th><th>Date</th><th>Change</th><th>Before</th><th>After</th></tr></thead><tbody>
          {items.map((x, i) => <tr key={i}><td><Link href={`/crew/?id=${x.id}`}>{x.name}</Link> <span className="dim mono">{x.rank === 'CP' ? 'CPT' : 'F/O'}</span></td><td className="mono">{dd(r.month, x.day)}</td>
            <td><span className={`sev ${x.kind === 'Flight removed' ? 'VIOLATION' : x.kind === 'Flight added' ? 'WARNING' : 'AT LIMIT'}`}>{x.kind}</span></td><td className="mono dim">{x.before}</td><td className="mono">{x.after}</td></tr>)}
        </tbody></table></div>
        {r.items.length > 12 && <button className="btn sm" style={{ marginTop: 8 }} onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${r.items.length} changes`}</button>}
        <div className="grid g2" style={{ marginTop: 12 }}>
          <div><div className="help" style={{ marginBottom: 6 }}>Block hours by pilot</div>
            <table className="t"><tbody>{r.perPilot.filter(p => p.delta).slice(0, 12).map(p => <tr key={p.id}><td>{p.name}</td><td className="mono dim">{HM(p.blockBefore)} → {HM(p.blockAfter)}</td><td className="mono" style={{ color: p.delta > 0 ? 'var(--flt)' : 'var(--red)' }}>{sgn(p.delta)}</td></tr>)}</tbody></table>
            {!r.perPilot.some(p => p.delta) && <p className="help">No block-hour change.</p>}</div>
          <div><div className="help" style={{ marginBottom: 6 }}>Alerts</div>
            {r.newAlerts.map((a, i) => <div key={'n' + i} style={{ margin: '4px 0' }}><Sev s={a.sev}>NEW</Sev> {a.name.split(',')[0]} · {a.rule} · {dd(r.month, a.day)} — {a.msg}</div>)}
            {r.cleared.map((a, i) => <div key={'c' + i} style={{ margin: '4px 0' }}><span className="sev" style={{ background: '#14372a', color: '#5fd6a2' }}>CLEARED</span> {a.name.split(',')[0]} · {a.rule} · {dd(r.month, a.day)}</div>)}
            {!r.newAlerts.length && !r.cleared.length && <p className="help">No alert created or cleared.</p>}</div>
        </div>
      </>}
    </div>);
}
