'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApp } from '@/components/AppContext';
import { Kpi, Card, RankPill, Empty, download, SectorHours } from '@/components/ui';
import computeHours from '@/lib/hours';
import { HM, RANK, hhmm, shortName } from '@/lib/fmt';

export default function Hours() {
  const { R, F, isInstr, S } = useApp();
  const H = useMemo(() => computeHours(R), [R]);
  const [show, setShow] = useState('issues');
  const maxDay = Math.max(1, ...H.perDay);
  const group = rank => H.pilots.filter(p => p.c.rank === rank).sort((a, b) => b.blockMin - a.blockMin);
  const sub = list => list.reduce((s, p) => s + p.blockMin, 0);
  const rows = show === 'issues' ? H.rows.filter(r => !r.ok || r.status !== 'Matched') : H.rows;
  const nm = d => d ? <><Link href={`/crew/?id=${d.id}`}>{shortName(d.name)}</Link> <span className="dim mono">{d.flt}{d.mark ? ' ' + d.mark : ''}</span></> : <span className="sev AT LIMIT">none</span>;
  const csv = () => download(`q400-block-hours-${R.period.from.slice(0, 7)}.csv`, 'text/csv', [
    ['Rank', 'Pilot', 'ID', 'Block (h:mm)', 'Block (min)', 'Flight duties'],
    ...['CP', 'FO'].flatMap(r => [...group(r).map(p => [RANK[r], p.c.name, p.c.id, HM(p.blockMin), p.blockMin, p.duties]), [RANK[r] + 's subtotal', '', '', HM(sub(group(r))), sub(group(r)), '']]),
    ['Pilots total', '', '', HM(H.pilotMin), H.pilotMin, ''], ['Sector total (aircraft)', '', '', HM(H.sectorMin), H.sectorMin, '']
  ].map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n'));
  const Group = ({ rank }) => { const L = group(rank); return (<>
    {L.map(p => <tr key={p.c.id}><td><Link href={`/crew/?id=${p.c.id}`}>{p.c.name}</Link> {isInstr(p.c.id) && <span className="pill tri">{S.instructorRole}</span>}</td><td className="mono">{p.c.id}</td><td className="mono">{p.duties}</td><td className="mono">{HM(p.blockMin)}</td><td><div className="tr" style={{ height: 8, background: 'var(--panel2)', borderRadius: 3, position: 'relative', minWidth: 80 }}><div className={`fl ${rank}`} style={{ position: 'absolute', inset: 0, width: `${p.blockMin / Math.max(1, ...H.pilots.map(x => x.blockMin)) * 100}%`, borderRadius: 3, background: rank === 'CP' ? 'var(--amber)' : '#6fc3ee' }} /></div></td></tr>)}
    <tr style={{ background: 'var(--panel2)' }}><td colSpan={2}><b>Subtotal {RANK[rank]}s ({L.length})</b></td><td className="mono"><b>{L.reduce((s, p) => s + p.duties, 0)}</b></td><td className="mono"><b>{HM(sub(L))}</b></td><td className="muted mono">avg {HM(L.length ? sub(L) / L.length : 0)}</td></tr>
  </>); };
  if (R.blockMissing) return (<Card title="Block hours">
    <p className="help" style={{ marginTop: 0 }}>Flight hours are not in this PDF: this daily update shows duty times only. Block hours will appear when the PDF includes them.</p>
    <p className="help">Monthly totals printed by AIMS (for information): {R.crews.filter(c => c.aimsBlock !== '0:00').map(c => `${c.name} ${c.aimsBlock}`).join(' · ')}</p>
  </Card>);
  return (<>
    <SectorHours H={H} />
    <div className="grid k4">
      <Kpi v={H.captainDuties} l="Captain duties" s="each flight counted once in the sector" />
      <Kpi v={HM(H.cpMin)} l="Captains' hours" s={`${HM(H.cpPrimaryMin)} operating + ${HM(H.cpMin - H.cpPrimaryMin)} supervision`} />
      <Kpi v={HM(H.foMin)} l="First Officers' hours" s={`${H.foDuties} F/O duties`} />
      <Kpi v={HM(H.pilotMin)} l="Total hours flown by pilots" s="Captains + First Officers" />
      <Kpi v={H.anomalies.length} l="Cross-check issues" s="Captain / F/O not matched" alert={H.anomalies.length > 0} />
    </div>
    <div className="grid g2" style={{ marginTop: 14 }}>
      <Card title="Reconciliation">
        <table className="t"><tbody>
          <tr><td>Captain duties (one Captain per flight)</td><td className="mono" style={{ textAlign: 'right' }}>{HM(H.cpPrimaryMin)}</td></tr>
          <tr><td>+ Legs flown by a First Officer with no Captain in this roster</td><td className="mono" style={{ textAlign: 'right' }}>{HM(H.foOnlyMin)}</td></tr>
          <tr style={{ background: 'var(--panel2)' }}><td><b>= Sector block hours (aircraft)</b></td><td className="mono" style={{ textAlign: 'right' }}><b>{HM(H.sectorMin)}</b></td></tr>
          <tr><td>Captains&apos; hours (incl. {H.extra.filter(x => x.rank === 'CP').length} supervision / check)</td><td className="mono" style={{ textAlign: 'right' }}>{HM(H.cpMin)}</td></tr>
          <tr><td>+ First Officers&apos; hours</td><td className="mono" style={{ textAlign: 'right' }}>{HM(H.foMin)}</td></tr>
          <tr style={{ background: 'var(--panel2)' }}><td><b>= Total hours flown by pilots</b></td><td className="mono" style={{ textAlign: 'right' }}><b>{HM(H.pilotMin)}</b></td></tr>
        </tbody></table>
        <p className="help">AIMS prints only the first flight number of a duty, so Captain and First Officer duties are matched by day, time and route. A duty can be split between two First Officers (change en route at Algiers).</p>
      </Card>
      <Card title="Sector block hours per day">
        <div className="cov">{H.perDay.map((m, d) => <div key={d} className="c" title={`${F.fmtDate(d)}: ${HM(m)}`}><span style={{ height: m / maxDay * 140, background: 'var(--flt)' }} /></div>)}</div>
        <div className="covx">{H.perDay.map((_, d) => <div key={d} className={F.isFri(d) ? 'fri' : ''}>{d + 1}</div>)}</div>
      </Card>
    </div>
    <Card title="Captain / First Officer cross-check" style={{ marginTop: 14 }} right={<div className="chips">{[['issues', `To check (${H.rows.filter(r => !r.ok || r.status !== 'Matched').length})`], ['all', `All duties (${H.rows.length})`]].map(([k, l]) => <button key={k} className={`chip ${show === k ? 'on' : ''}`} onClick={() => setShow(k)}>{l}</button>)}</div>}>
      {rows.length ? <div className="scroll"><table className="t"><thead><tr><th>Date</th><th>Route</th><th>STD–STA (Z)</th><th>Captain</th><th>CPT block</th><th>First Officer(s)</th><th>F/O block</th><th>Result</th></tr></thead><tbody>
        {rows.map((r, i) => { const d = r.cp || r.fos[0]; return (
          <tr key={i}><td className="mono">{F.fmtDate(d.day)}</td><td className="mono" style={{ fontSize: 12 }}>{d.route.join('·')}</td><td className="mono">{hhmm(d.start)}–{hhmm(d.end)}</td>
            <td>{nm(r.cp)}</td><td className="mono">{r.cp ? HM(r.cp.block) : '—'}</td>
            <td>{r.fos.length ? r.fos.map(f => <div key={f.id + f.start}>{nm(f)} <span className="dim mono">{f.route.length !== d.route.length ? f.route.join('·') : ''}</span></div>) : nm(null)}</td>
            <td className="mono">{r.fos.length ? HM(r.foMin) : '—'}</td>
            <td>{r.ok ? <span className="sev" style={{ background: '#14372a', color: '#5fd6a2' }}>{r.status.toUpperCase()}</span> : <span className="sev AT LIMIT">{r.status}</span>}</td></tr>); })}
      </tbody></table></div> : <Empty>Every Captain duty matches its First Officer.</Empty>}
      {H.extra.length > 0 && <p className="help">Second pilot of the same rank on the same flight (instructor / check, counted in pilot hours only): {H.extra.map(x => `${F.fmtDate(x.day)} ${x.flt} ${shortName(x.name)} with ${shortName(x.with.name)}`).join(' · ')}</p>}
    </Card>
    <Card title="Hours flown by each pilot" style={{ marginTop: 14 }} right={<button className="btn sm" onClick={csv}>Export CSV</button>}>
      <div className="scroll"><table className="t"><thead><tr><th>Pilot</th><th>ID</th><th>Flight duties</th><th>Block</th><th /></tr></thead><tbody>
        <tr><td colSpan={5} className="muted" style={{ fontWeight: 600 }}>Captains</td></tr><Group rank="CP" />
        <tr><td colSpan={5} className="muted" style={{ fontWeight: 600 }}>First Officers</td></tr><Group rank="FO" />
        <tr style={{ background: 'var(--amber-d)' }}><td colSpan={3}><b>Total hours flown by pilots</b></td><td className="mono"><b>{HM(H.pilotMin)}</b></td><td className="muted mono">sector {HM(H.sectorMin)}</td></tr>
      </tbody></table></div>
    </Card>
  </>);
}
