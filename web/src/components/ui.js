'use client';
import Link from 'next/link';
import { useApp } from './AppContext';
import FTL from '@/lib/rules';
import { HM, RANK, hhmm, shortName, cellInfo } from '@/lib/fmt';

export function Kpi({ v, l, s, alert, href }) {
  const inner = (<><div className="v">{v}</div><div className="l">{l}</div><div className="s">{s}</div></>);
  return href ? <Link href={href} className={`card kpi ${alert ? 'alert' : ''}`} style={{ textDecoration: 'none' }}>{inner}</Link>
    : <div className={`card kpi ${alert ? 'alert' : ''}`}>{inner}</div>;
}
export const Sev = ({ s, children }) => <span className={`sev ${s}`}>{children || s}</span>;
export function RankPill({ rank, id }) {
  const { isInstr, S, R } = useApp();
  const tr = id && R && (R.crews.find(c => c.id === id) || {}).transit;
  return (<><span className={`pill ${rank}`}>{RANK[rank] || rank}</span>{id && isInstr(id) && <span className="pill tri">{S.instructorRole}</span>}{tr && <span className="pill dt" title={`Crew in transit: ${tr.from} → ${tr.to}`}>{tr.code}</span>}</>);
}
export const Mark = ({ m, style }) => m ? <span className={`mk ${m === m.toUpperCase() ? 'up' : 'lo'}`} style={style}>{m}</span> : null;
export const Card = ({ title, right, children, style }) => (
  <div className="card" style={style}>{title && <h3>{title}{right && <><span className="sp" />{right}</>}</h3>}{children}</div>
);
export const Empty = ({ children }) => <div className="empty">{children}</div>;

export function AlertTable({ list, compact }) {
  const { F } = useApp();
  const openDay = useOpenDay();
  if (!list.length) return <Empty>No alerts. Roster is within limits.</Empty>;
  return (
    <div className="scroll"><table className="t"><thead><tr><th>Severity</th>{!compact && <th>Rank</th>}<th>Pilot</th><th>Date</th><th>Rule</th><th>Detail</th></tr></thead><tbody>
      {list.map((a, i) => (
        <tr key={i} className="click" onClick={() => openDay(a.crewId, a.day)}>
          <td><Sev s={a.sev} /></td>{!compact && <td><RankPill rank={a.rank} /></td>}<td>{compact ? shortName(a.name) : a.name}</td>
          <td className="mono">{F.fmtDate(a.day)}</td><td>{a.rule}</td>
          <td>{a.msg}{!compact && <div className="dim mono" style={{ fontSize: 11.5 }}>{a.calc}</div>}</td>
        </tr>))}
    </tbody></table></div>
  );
}

export function ChangesTable({ list }) {
  const { F } = useApp();
  if (!list.length) return <p className="muted" style={{ marginTop: 10 }}>No differences.</p>;
  return (
    <div className="scroll" style={{ marginTop: 10 }}><table className="t"><thead><tr><th>Pilot</th><th>Date</th><th>Before</th><th>After</th></tr></thead><tbody>
      {list.map((x, i) => <tr key={i}><td>{x.name}</td><td className="mono">{x.day == null ? '—' : F.fmtDate(x.day)}</td><td className="mono dim">{x.before}</td><td className="mono">{x.after}</td></tr>)}
    </tbody></table></div>
  );
}

/* Detail of one activity (drawer) */
function ActBlock({ a, c }) {
  const { S, PAIRIDX, F, setDrawer } = useApp();
  const isF = a.kind === 'FLT';
  const rep = isF ? new Date(Date.parse(a.start) - S.reportMin * 6e4).toISOString() : a.start;
  const rel = a.end ? new Date(Date.parse(a.end) + (isF ? (a.dh ? S.dhPostMin : S.postMin) : 0) * 6e4).toISOString() : null;
  const fdp = isF && a.end && !a.dh ? (Date.parse(a.end) - Date.parse(rep)) / 6e4 : null;
  const dut = rel ? (Date.parse(rel) - Date.parse(rep)) / 6e4 : null;
  const p = isF ? PAIRIDX.get(a.flt + '|' + a.start) : null;
  return (
    <div className="card" style={{ marginBottom: 12, background: 'var(--panel2)' }}>
      <div className="row"><b className="mono" style={{ fontSize: 16 }}>{isF ? a.flt : a.kind}</b>{a.dh && <span className="pill">POSITIONING</span>}
        {a.mark && <span className="pill tri">{(S.flightMarks[a.mark.toUpperCase()] || 'Mark ' + a.mark)} · {a.mark === a.mark.toUpperCase() ? 'instructor/examiner' : 'trainee'}</span>}{a.own && <span className="pill">OWN</span>}</div>
      {a.route.length > 0 && <div className="route">{a.route.map((x, i) => <span key={i} style={{ display: 'contents' }}>{i > 0 && <i>›</i>}<span>{x}</span></span>)}</div>}
      <div className="leg">
        <span className="muted">Report</span><span>{hhmm(rep)}Z · {F.lt(rep)} LT</span><span />
        <span className="muted">{isF ? 'STD' : 'Start'}</span><span>{hhmm(a.start)}Z · {F.lt(a.start)} LT</span><span />
        <span className="muted">{isF ? 'STA' : 'End'}</span><span>{hhmm(a.end)}Z · {F.lt(a.end)} LT</span><span>{a.end && F.dayIdx(a.end) !== a.day ? '+1' : ''}</span>
        <span className="muted">Release</span><span>{hhmm(rel)}Z · {F.lt(rel)} LT</span><span />
      </div>
      <div className="kv">
        {isF && <><div>Sectors</div><div className="mono">{FTL.sectors(a)}</div><div>Block</div><div className="mono">{HM(a.block)}</div></>}
        {fdp != null && <><div>FDP</div><div className="mono">{HM(fdp)}</div></>}
        {dut != null && <><div>Duty</div><div className="mono">{HM(dut)}</div></>}
      </div>
      {p && <>
        <h3 style={{ margin: '14px 0 8px', fontSize: 12, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.8px' }}>Crew on this rotation</h3>
        {p.crew.map(x => <div key={x.id} className="row" style={{ margin: '4px 0' }}><RankPill rank={x.rank} id={x.id} /><Link href={`/crew/?id=${x.id}`} onClick={() => setDrawer(null)}>{x.name}</Link>{x.dh && <span className="pill">DH</span>}{x.id === c.id && <span className="dim">(this pilot)</span>}</div>)}
      </>}
    </div>
  );
}

export function useOpenDay() {
  const app = useApp();
  return (id, d) => {
    const { crew, ALIDX, S, F, setDrawer } = app;
    const c = crew(id); if (!c) return;
    const ci = cellInfo(c, d, S), al = (ALIDX[id] && ALIDX[id][d]) || [];
    let acts = ci.acts;
    if (!acts.length && c.codes[d] === '>') acts = c.acts.filter(a => (a.spanDays || []).includes(d));
    const k = (c.codes[d] || '').split(' ')[0];
    setDrawer({
      title: c.name, sub: `${RANK[c.rank] || c.rank} · ${c.id} · ${F.wd(d)} ${F.fmtDate(d)}`,
      body: (<>
        {al.map((a, i) => <div key={i} className="card" style={{ marginBottom: 10, borderColor: 'var(--line2)' }}><Sev s={a.sev} /> <b>{a.rule}</b><div style={{ marginTop: 6 }}>{a.msg}</div><div className="dim mono" style={{ fontSize: 11.5, marginTop: 4 }}>{a.calc}</div></div>)}
        {acts.length ? acts.map((a, i) => <ActBlock key={i} a={a} c={c} />) : (
          <div className="card" style={{ background: 'var(--panel2)' }}><b className="mono" style={{ fontSize: 16 }}>{c.codes[d] || 'No activity'}</b>
            <p className="help">{k === 'TEMP' ? 'Day off: awaiting licence after qualification' : S.offCodes.includes(k) ? 'Day off' : S.neutralCodes.includes(k) ? 'Neutral code (neither duty nor day off — see Settings)' : c.codes[d] ? 'Ground / other duty (counted as a duty day)' : ''}</p></div>)}
        <div className="row" style={{ marginTop: 14 }}>
          <Link className="btn pri" href={`/swaps/?a=${id}&d=${d}`} onClick={() => setDrawer(null)}>Swap this day</Link>
          <Link className="btn" href={`/crew/?id=${id}`} onClick={() => setDrawer(null)}>Pilot page</Link>
        </div>
      </>)
    });
  };
}

export function download(name, type, data) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* Q400 sector hours: paired flights (each flight counted once, Captain and First Officer matched),
   then the global hours of Captains and of First Officers underneath. */
export function SectorHours({ H, missing, href }) {
  const HMf = m => `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`;
  return (
    <div className="card sector">
      <div className="sec-top">
        <div className="sec-l">Q400 sector hours <span>paired Captain / First Officer flights</span></div>
        <div className="sec-v">{missing ? '—' : HMf(H.sectorMin)}</div>
      </div>
      {missing ? <div className="help" style={{ margin: 0 }}>Not in this PDF: the daily update shows duty times only.</div> : <>
        <div className="sec-sub">
          <div><span>Captains</span><b>{HMf(H.cpMin)}</b></div>
          <div><span>First Officers</span><b>{HMf(H.foMin)}</b></div>
          <div><span>All pilots</span><b>{HMf(H.pilotMin)}</b></div>
        </div>
        {href && <a className="sec-more" href={href}>Cross-check: {H.anomalies.length ? `${H.anomalies.length} duty to check` : 'all flights matched'} ›</a>}
      </>}
    </div>
  );
}
