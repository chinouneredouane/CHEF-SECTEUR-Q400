'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApp } from '@/components/AppContext';
import { Card, Empty, Mark } from '@/components/ui';
import { HM, hhmm, shortName } from '@/lib/fmt';

function Rotations() {
  const { R, S, PAIRS, F, crew, isInstr } = useApp();
  const params = useSearchParams();
  const [d, setD] = useState(+(params.get('d') || 0));
  const [f, setF] = useState(params.get('f') || '');
  useEffect(() => { if (params.get('d') != null) setD(+params.get('d')); }, [params]);
  const go = n => { setD(Math.max(0, Math.min(R.period.days - 1, n))); setF(''); };
  const list = f.trim() ? PAIRS.filter(p => p.flt === f.trim()) : PAIRS.filter(p => p.day === d);
  const link = (p, x) => { const oc = crew(x.id), oa = oc && oc.acts.find(y => y.flt === p.flt && y.start === p.start);
    return <div key={x.id}><Link href={`/crew/?id=${x.id}`}>{shortName(x.name)}</Link>{isInstr(x.id) && <span className="pill tri">{S.instructorRole}</span>} {oa && <Mark m={oa.mark} style={{ position: 'static' }} />}</div>; };
  return (<>
    <div className="row" style={{ marginBottom: 12 }}>
      <button className="btn" onClick={() => go(d - 1)}>‹</button>
      <select className="inp" value={d} onChange={e => go(+e.target.value)}>{Array.from({ length: R.period.days }, (_, i) => <option key={i} value={i}>{F.wd(i)} {F.fmtDate(i)}</option>)}</select>
      <button className="btn" onClick={() => go(d + 1)}>›</button>
      <input className="inp mono" placeholder="Flight no. (all dates)" value={f} onChange={e => setF(e.target.value)} style={{ width: 190 }} />
      <span className="help">A rotation is matched by flight number and departure time. Rows marked in amber do not have exactly 1 Captain + 1 First Officer operating.</span>
    </div>
    <Card>{list.length ? (
      <div className="scroll"><table className="t"><thead><tr><th>Date</th><th>Flight</th><th>Route</th><th>STD–STA (Z)</th><th>Block</th><th>Captain</th><th>First officer</th><th>Positioning</th></tr></thead><tbody>
        {list.map(p => { const op = p.crew.filter(x => !x.dh), cps = op.filter(x => x.rank === 'CP'), fos = op.filter(x => x.rank === 'FO'), dh = p.crew.filter(x => x.dh);
          const bad = op.length && (cps.length !== 1 || fos.length !== 1);
          return (<tr key={p.key} style={bad ? { boxShadow: 'inset 3px 0 0 var(--amber)' } : undefined}>
            <td className="mono">{F.fmtDate(p.day)}</td><td className="mono"><b>{p.flt}</b></td><td className="mono" style={{ fontSize: 12 }}>{p.route.join('·')}</td>
            <td className="mono">{hhmm(p.start)}–{hhmm(p.end)}{p.end && F.dayIdx(p.end) !== p.day && <sup>+1</sup>}</td><td className="mono">{p.block ? HM(p.block) : '—'}</td>
            <td>{cps.length ? cps.map(x => link(p, x)) : <span className="sev AT LIMIT">none</span>}</td>
            <td>{fos.length ? fos.map(x => link(p, x)) : op.length ? <span className="sev AT LIMIT">none</span> : '—'}</td>
            <td className="muted">{dh.map(x => link(p, x))}</td></tr>); })}
      </tbody></table></div>) : <Empty>No flights.</Empty>}</Card>
  </>);
}
export default function Page() { return <Suspense><Rotations /></Suspense>; }
