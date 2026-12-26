'use client';
import Link from 'next/link';
import { useApp } from './AppContext';
import { RankPill, Empty } from './ui';
import { RANK, hhmm, shortName } from '@/lib/fmt';
import { useOpenDay } from './ui';

export const CATS = ['Flight', 'Simulator', 'Ground training', 'Medical', 'Other code'];
export const CATCOL = { Flight: 'var(--flt)', Simulator: 'var(--sim)', 'Ground training': 'var(--gnd)', Medical: 'var(--sby)', 'Other code': 'var(--muted)' };

export function TrainingTable({ list, compact }) {
  const { F } = useApp();
  const openDay = useOpenDay();
  if (!list.length) return <Empty>No training event.</Empty>;
  return (
    <div className="scroll"><table className="t"><thead><tr><th>Date</th>{!compact && <th>Pilot</th>}<th>Category</th><th>Activity</th><th>Times (Z)</th><th>Role</th>{!compact && <th>With</th>}</tr></thead><tbody>
      {list.map((e, i) => (
        <tr key={i} className="click" onClick={() => openDay(e.crewId, e.day)}>
          <td className="mono">{F.wd(e.day)} {F.fmtDate(e.day)}</td>
          {!compact && <td>{e.name}<div><RankPill rank={e.rank} id={e.crewId} /></div></td>}
          <td><span style={{ color: CATCOL[e.cat], fontWeight: 600 }}>{e.cat}</span></td>
          <td><b className="mono">{e.code}</b> <span className="muted">{e.type}</span>{e.route.length > 0 && <div className="dim mono" style={{ fontSize: 11.5 }}>{e.route.join('·')}</div>}</td>
          <td className="mono">{e.start ? `${hhmm(e.start)}–${hhmm(e.end)}` : <span className="dim">no times</span>}</td>
          <td>{e.role}</td>
          {!compact && <td>{e.partners.map(x => <div key={x.id}><Link href={`/crew/?id=${x.id}`} onClick={ev => ev.stopPropagation()}>{shortName(x.name)}</Link> <span className="dim mono">{x.rank === 'CP' ? 'CPT' : 'F/O'}{x.mark ? ' ' + x.mark : ''}</span></div>)}</td>}
        </tr>))}
    </tbody></table></div>
  );
}

export function SimTable({ list }) {
  const { F, S } = useApp();
  if (!list.length) return <Empty>No simulator session.</Empty>;
  const nm = x => <><Link href={`/crew/?id=${x.id}`}>{shortName(x.name)}</Link> <span className="dim mono">{x.rank === 'CP' ? 'CPT' : 'F/O'}</span></>;
  return (<>
    <div className="scroll"><table className="t"><thead><tr><th>#</th><th>Date</th><th>Time (Z)</th><th>Instructor ({S.instructorRole})</th><th>Trainee 1</th><th>Trainee 2</th><th>Crew</th><th>Status</th></tr></thead><tbody>
      {list.map(x => (
        <tr key={x.id}><td className="mono dim">{x.id}</td><td className="mono">{F.wd(x.day)} {F.fmtDate(x.day)}</td><td className="mono">{hhmm(x.start)}–{hhmm(x.end)}</td>
          <td>{x.instructors.length ? x.instructors.map(y => <div key={y.id}>{nm(y)}</div>) : <span className="sev AT LIMIT">none</span>}</td>
          <td>{x.trainees[0] ? nm(x.trainees[0]) : <span className="dim">—</span>}</td>
          <td>{x.trainees.length > 1 ? x.trainees.slice(1).map(y => <div key={y.id}>{nm(y)}</div>) : <span className="dim">—</span>}</td>
          <td>{x.crewType}</td>
          <td>{x.complete ? <span className="sev" style={{ background: '#14372a', color: '#5fd6a2' }}>COMPLETE</span> : x.issues.map(i => <span key={i} className="sev AT LIMIT" style={{ marginRight: 4 }}>{i}</span>)}</td></tr>))}
    </tbody></table></div>
    <p className="help">{list.filter(x => x.complete).length} complete · {['Captain + First Officer', 'Two Captains', 'Two First Officers'].map(t => `${list.filter(x => x.crewType === t).length} ${t.toLowerCase()}`).join(' · ')}</p>
  </>);
}
