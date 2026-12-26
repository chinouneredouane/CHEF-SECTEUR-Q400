'use client';
import Link from 'next/link';
import { Suspense, memo, useDeferredValue, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApp } from '@/components/AppContext';
import { RankPill, useOpenDay } from '@/components/ui';
import { HM, cellInfo, worstSev } from '@/lib/fmt';

const Row = memo(function Row({ c, days, S, al, hl, blk, onCell, sel }) {
  return (
    <tr>
      <td className="nm"><Link href={`/crew/?id=${c.id}`}>{c.name}</Link><small><RankPill rank={c.rank} id={c.id} /> {c.id} · {HM(blk)}</small></td>
      {days.map(d => {
        const ci = cellInfo(c, d, S), ws = worstSev(al && al[d]);
        const mk = ci.acts.find(a => a.mark);
        const isHl = hl && ci.acts.some(a => a.flt === hl);
        return (
          <td key={d}><div className={`cell ${ci.cls}${isHl ? ' hl' : ''}${sel === d ? ' sel' : ''}`} data-c={c.id} data-d={d} onClick={() => onCell(c.id, d)}>
            {ws && <span className={`dot ${ws}`} />}
            {mk && <span className={`mk ${mk.mark === mk.mark.toUpperCase() ? 'up' : 'lo'}`}>{mk.mark}</span>}
            <div className="a">{ci.a}</div><div className="b">{ci.b}</div>
          </div></td>);
      })}
    </tr>);
});

function Roster() {
  const { R, S, EV, ALIDX, F, isInstr } = useApp();
  const params = useSearchParams();
  const openDay = useOpenDay();
  const [rank, setRank] = useState('ALL');
  const [q, setQ] = useState('');
  const [hl, setHl] = useState(params.get('hl') || '');
  const [only, setOnly] = useState(false);
  const [sel, setSel] = useState(null);
  const dq = useDeferredValue(q), dhl = useDeferredValue(hl);
  useEffect(() => { if (params.get('hl')) setHl(params.get('hl')); }, [params]);
  const days = Array.from({ length: R.period.days }, (_, i) => i);
  const cs = R.crews.filter(c => (rank === 'ALL' || c.rank === rank || (rank === 'TRI' && isInstr(c.id))) && (!dq || (c.name + ' ' + c.id).toLowerCase().includes(dq.toLowerCase())) && (!only || ALIDX[c.id]));
  const onCell = (id, d) => { setSel(id + '|' + d); openDay(id, d); };
  return (<>
    <div className="row" style={{ marginBottom: 12 }}>
      <div className="chips">{[['ALL', 'All pilots'], ['CP', 'Captains'], ['FO', 'First Officers'], ['TRI', S.instructorRole]].map(([k, l]) => <button key={k} className={`chip ${rank === k ? 'on' : ''}`} onClick={() => setRank(k)}>{l}</button>)}</div>
      <input className="inp" placeholder="Search pilot or ID" value={q} onChange={e => setQ(e.target.value)} style={{ width: 200 }} />
      <input className="inp mono" placeholder="Highlight flight e.g. 2332" value={hl} onChange={e => setHl(e.target.value)} style={{ width: 200 }} />
      <label className="row muted" style={{ gap: 6, fontSize: 13 }}><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} /> Only pilots with alerts</label>
      <span style={{ flex: 1 }} />
      <div className="legend" style={{ margin: 0 }}><span><span className="mk up" style={{ position: 'static' }}>C</span> Instructor</span><span><span className="mk lo" style={{ position: 'static' }}>c</span> Trainee</span><span><i style={{ background: 'var(--flt)' }} />Flight</span><span><i style={{ background: 'var(--sby)' }} />SBY</span><span><i style={{ background: 'var(--sim)' }} />SIM</span><span><i style={{ background: 'var(--gnd)' }} />Ground</span></div>
    </div>
    <div className="rgwrap">
      <table className="rg"><thead><tr><th className="nm">Pilot</th>{days.map(d => <th key={d} className={F.isFri(d) ? 'fri' : ''}>{F.wd(d)}<small>{F.fmtDate(d)}</small></th>)}</tr></thead>
        <tbody>{cs.map(c => <Row key={c.id} c={c} days={days} S={S} al={ALIDX[c.id]} hl={dhl.trim()} blk={EV.stats[c.id].blockMin} onCell={onCell} sel={sel && sel.startsWith(c.id + '|') ? +sel.split('|')[1] : null} />)}</tbody>
      </table>
      {!cs.length && <div className="empty">No pilot matches.</div>}
    </div>
  </>);
}
export default function Page() { return <Suspense><Roster /></Suspense>; }
