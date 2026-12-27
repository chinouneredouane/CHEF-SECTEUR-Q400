'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useApp } from '@/components/AppContext';
import { Card, RankPill, Kpi } from '@/components/ui';
import { makeReport } from '@/lib/report';
import { HM, RANK } from '@/lib/fmt';

export default function Rosters() {
  const app = useApp();
  const { R, S, EV, isInstr, toast } = app;
  const rep = useMemo(() => makeReport(app), [app]);
  const [rank, setRank] = useState('ALL');
  const [sel, setSel] = useState(() => new Set(R.crews.map(c => c.id)));
  const [cur, setCur] = useState(R.crews[0]?.id);
  const [busy, setBusy] = useState(false);
  const list = R.crews.filter(c => rank === 'ALL' || c.rank === rank || (rank === 'TRI' && isInstr(c.id)));
  const toggle = id => setSel(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const all = on => setSel(s => { const n = new Set(s); list.forEach(c => on ? n.add(c.id) : n.delete(c.id)); return n; });
  const c = app.crew(cur), st = c && EV.stats[c.id];
  const rows = c ? rep.scheduleRows(c) : [];
  const ids = R.crews.filter(x => sel.has(x.id)).map(x => x.id);
  const run = async (fn) => { setBusy(true); try { await fn(); } finally { setBusy(false); } };
  return (<>
    <div className="row" style={{ marginBottom: 12 }}>
      <div className="chips">{[['ALL', 'All pilots'], ['CP', 'Captains'], ['FO', 'First Officers'], ['TRI', S.instructorRole]].map(([k, l]) => <button key={k} className={`chip ${rank === k ? 'on' : ''}`} onClick={() => setRank(k)}>{l}</button>)}</div>
      <button className="btn sm" onClick={() => all(true)}>Select shown</button><button className="btn sm" onClick={() => all(false)}>Clear shown</button>
      <span style={{ flex: 1 }} />
      <button className="btn pri" id="pdfAll" disabled={!ids.length || busy} onClick={() => run(() => rep.pilotsPdf(ids))}>{busy ? 'Generating…' : `Generate ${ids.length} roster${ids.length > 1 ? 's' : ''} (one PDF, one pilot per page)`}</button>
    </div>
    <div className="grid rgrid" style={{ gridTemplateColumns: 'minmax(240px,320px) minmax(0,1fr)', alignItems: 'start' }}>
      <Card title={`Pilots (${ids.length} selected)`}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, maxHeight: '70vh', overflow: 'auto' }}>
          {list.map(x => (
            <div key={x.id} className="row" style={{ gap: 8, padding: '6px 6px', borderRadius: 7, background: cur === x.id ? 'var(--panel2)' : 'transparent', cursor: 'pointer', flexWrap: 'nowrap' }} onClick={() => setCur(x.id)}>
              <input type="checkbox" checked={sel.has(x.id)} onChange={() => toggle(x.id)} onClick={e => e.stopPropagation()} />
              <div style={{ minWidth: 0, flex: 1 }}><div style={{ fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.name}</div><div className="dim mono" style={{ fontSize: 11 }}>{x.rank === 'CP' ? 'CPT' : 'F/O'}{isInstr(x.id) ? ' · ' + S.instructorRole : ''} · {x.id}</div></div>
              <span className="mono muted" style={{ fontSize: 12 }}>{HM(EV.stats[x.id].blockMin)}</span>
            </div>))}
        </div>
      </Card>
      {c && <div>
        <div className="row" style={{ marginBottom: 12 }}><h2 style={{ margin: 0, fontSize: 18 }}>{c.name}</h2><RankPill rank={c.rank} id={c.id} /><span className="mono muted">ID {c.id}</span><span style={{ flex: 1 }} />
          <Link className="btn" href={`/crew/?id=${c.id}`}>Pilot page</Link>
          <button className="btn pri" onClick={() => run(() => rep.pilotPdf(c.id))} disabled={busy}>PDF for this pilot</button></div>
        <div className="grid k4" style={{ marginBottom: 12 }}>
          <Kpi v={HM(st.blockMin)} l="Block hours" s={`${st.flightDuties} flight duties · ${st.sectors} sectors`} />
          <Kpi v={HM(st.dutyMin)} l="Duty hours" s={`${st.dutyDays} duty days`} />
          <Kpi v={st.daysOff} l="Days off" s={`Fridays off: ${st.fridaysOff.length}`} />
          <Kpi v={EV.alerts.filter(a => a.crewId === c.id).length} l="Alerts" s={`${EV.alerts.filter(a => a.crewId === c.id && a.sev === 'VIOLATION').length} violations`} alert={EV.alerts.some(a => a.crewId === c.id && a.sev === 'VIOLATION')} />
        </div>
        <Card title="Individual roster">
          <div className="scroll"><table className="t"><thead><tr><th>Date</th><th>Activity</th><th>Route</th><th>Report Z / LT</th><th>STD</th><th>STA</th><th>Release Z / LT</th><th>Block</th><th>FDP</th></tr></thead><tbody>
            {rows.map((r, i) => <tr key={i}><td className="mono" style={{ color: r.fri ? 'var(--amber)' : undefined }}>{r.date}</td><td className="mono"><b>{r.act}</b></td><td className="mono" style={{ fontSize: 12 }}>{r.route}</td><td className="mono">{r.rep}</td><td className="mono">{r.std}</td><td className="mono">{r.sta}</td><td className="mono">{r.rel}</td><td className="mono">{r.blk}</td><td className="mono">{r.fdp}{r.sev && <span className={`sev ${r.sev}`} style={{ marginLeft: 6 }}>!</span>}</td></tr>)}
            <tr style={{ background: 'var(--panel2)' }}><td colSpan={7}><b>Total</b></td><td className="mono"><b>{HM(st.blockMin)}</b></td><td /></tr>
          </tbody></table></div>
        </Card>
      </div>}
    </div>
  </>);
}
