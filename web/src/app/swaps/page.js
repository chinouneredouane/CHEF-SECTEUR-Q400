'use client';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApp } from '@/components/AppContext';
import { Card, Empty, RankPill, Sev } from '@/components/ui';
import FTL from '@/lib/rules';
import Store from '@/lib/store';
import { RANK, cellInfo } from '@/lib/fmt';

const BG = { flt: 'flt-d', dh: 'flt-d', sby: 'sby-d', sim: 'sim-d', gnd: 'gnd-d', cont: 'flt-d', off: 'panel2', neu: 'panel2' };

function Swaps() {
  const app = useApp();
  const { R, S, EV, F, crew, isInstr, toast, ask, refresh, swaps } = app;
  const params = useSearchParams();
  const [f, setF] = useState({ a: '', b: '', d1: 0, d2: 0, reason: '' });
  const [res, setRes] = useState(null);
  useEffect(() => {
    const a = params.get('a'), d = params.get('d');
    if (a || d != null) setF(x => ({ ...x, a: a || x.a, b: a ? '' : x.b, d1: d != null ? +d : x.d1, d2: d != null ? +d : x.d2 }));
  }, [params]);
  const A = crew(f.a);
  const dayOpts = Array.from({ length: R.period.days }, (_, i) => <option key={i} value={i}>{F.wd(i)} {F.fmtDate(i)}</option>);

  const simulate = (a, b, d1, d2) => {
    const r = FTL.swap(R, a, b, d1, d2);
    const after = FTL.evaluate(r.roster, S);
    const key = x => x.rule + '|' + x.msg;
    const per = [a, b].map(id => {
      const bef = EV.alerts.filter(x => x.crewId === id), aft = after.alerts.filter(x => x.crewId === id), bk = new Set(bef.map(key)), ak = new Set(aft.map(key));
      return { id, added: aft.filter(x => !bk.has(key(x))), removed: bef.filter(x => !ak.has(key(x))) };
    });
    return { r, per, newViolations: per.reduce((s, p) => s + p.added.filter(x => x.sev === 'VIOLATION').length, 0) };
  };
  const check = (a = f.a, b = f.b, d1 = f.d1, d2 = f.d2, reqId) => {
    if (!a || !b) { setRes({ err: 'Choose both pilots.' }); return; }
    try { setRes({ ...simulate(a, b, d1, d2), a, b, d1, d2, reqId }); } catch (e) { setRes({ err: e.message }); }
  };
  const addSwap = (sim, a, b) => { const all = Store.swaps(); const s = { id: Math.random().toString(36).slice(2, 9), created: new Date().toISOString(), status: 'pending', a, b, aName: crew(a).name, bName: crew(b).name, from: sim.r.from, to: sim.r.to, reason: f.reason, newViolations: sim.newViolations }; all.unshift(s); Store.saveSwaps(all); return s.id; };
  const approve = async id => {
    const all = Store.swaps(), r = all.find(x => x.id === id);
    let sim; try { sim = simulate(r.a, r.b, r.from, r.to); } catch (e) { toast(e.message); return; }
    if (sim.newViolations && !(await ask(`This swap creates ${sim.newViolations} new violation(s):\n\n${sim.per.flatMap(p => p.added.filter(x => x.sev === 'VIOLATION').map(x => '• ' + x.name + ': ' + x.rule + ' — ' + x.msg)).join('\n')}\n\nApprove anyway (override)?`, 'Approve with override'))) return;
    Store.saveRoster(sim.r.roster);
    Store.addHistory({ type: 'swap', source: `${r.aName} ⇄ ${r.bName}`, changes: FTL.diff(R, sim.r.roster), snapshot: R, override: !!sim.newViolations });
    r.status = 'approved'; r.decided = new Date().toISOString(); r.override = !!sim.newViolations; Store.saveSwaps(all);
    setRes(null); setF({ a: '', b: '', d1: 0, d2: 0, reason: '' }); refresh(); toast('Swap applied to the roster');
  };
  const reject = id => { const all = Store.swaps(); const r = all.find(x => x.id === id); r.status = 'rejected'; r.decided = new Date().toISOString(); Store.saveSwaps(all); refresh(); toast('Request rejected'); };

  const Strip = ({ id, roster, from, to }) => {
    const c = roster.crews.find(x => x.id === id);
    const ds = []; for (let d = Math.max(0, from - 3); d < Math.min(R.period.days, to + 4); d++) ds.push(d);
    return <div className="mini">{ds.map(d => { const ci = cellInfo(c, d, S); return <div key={d} className={d >= from && d <= to ? 'in' : ''} style={{ background: `var(--${BG[ci.cls]})` }} title={F.fmtDate(d)}>{ci.a}</div>; })}</div>;
  };

  return (<>
    <Card title="New swap request">
      <div className="formgrid">
        <label className="f">Requesting pilot<select className="inp" id="sa" value={f.a} onChange={e => { setF({ ...f, a: e.target.value, b: '' }); setRes(null); }}><option value="">Choose…</option>{R.crews.map(c => <option key={c.id} value={c.id}>{c.name} · {RANK[c.rank]}{isInstr(c.id) ? ' · ' + S.instructorRole : ''} · {c.id}</option>)}</select></label>
        <label className="f">Swap with (same rank &amp; type)<select className="inp" id="sb" value={f.b} onChange={e => setF({ ...f, b: e.target.value })}><option value="">Choose…</option>{A && R.crews.filter(c => c.id !== A.id && c.rank === A.rank && c.type === A.type).map(c => <option key={c.id} value={c.id}>{c.name} · {RANK[c.rank]}{isInstr(c.id) ? ' · ' + S.instructorRole : ''} · {c.id}</option>)}</select></label>
        <label className="f">From<select className="inp" value={f.d1} onChange={e => { const v = +e.target.value; setF({ ...f, d1: v, d2: Math.max(v, f.d2) }); }}>{dayOpts}</select></label>
        <label className="f">To<select className="inp" value={f.d2} onChange={e => setF({ ...f, d2: +e.target.value })}>{dayOpts}</select></label>
        <label className="f" style={{ gridColumn: '1/-1' }}>Reason (optional)<input className="inp" value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="e.g. family event, medical appointment" /></label>
      </div>
      <div className="row" style={{ marginTop: 14 }}><button className="btn pri" id="chk" onClick={() => check()}>Check legality</button><span className="help">Both pilots&apos; duties in the chosen days are exchanged. A duty that crosses midnight is always moved whole.</span></div>
      {res && (res.err ? <p className="help" style={{ color: 'var(--red)' }}>{res.err}</p> : (
        <div style={{ marginTop: 16 }}>
          {(res.r.from !== Math.min(res.d1, res.d2) || res.r.to !== Math.max(res.d1, res.d2)) && <p className="help" style={{ color: 'var(--amber)' }}>Range extended to {F.fmtDate(res.r.from)}–{F.fmtDate(res.r.to)} so that no duty is split at midnight.</p>}
          <div className="cmp">{res.per.map(p => { const c = crew(p.id); return (
            <div key={p.id} className="card" style={{ background: 'var(--panel2)' }}>
              <div className="row"><RankPill rank={c.rank} id={c.id} /><b>{c.name}</b></div>
              <div className="help" style={{ marginTop: 8 }}>Before</div><Strip id={p.id} roster={R} from={res.r.from} to={res.r.to} />
              <div className="help">After</div><Strip id={p.id} roster={res.r.roster} from={res.r.from} to={res.r.to} />
              <div style={{ marginTop: 10 }}>
                {p.added.length ? p.added.map((x, i) => <div key={i} className="newal" style={{ margin: '6px 0' }}><Sev s={x.sev}>NEW {x.sev}</Sev> {x.rule} — {x.msg}<div className="dim mono" style={{ fontSize: 11 }}>{x.calc}</div></div>) : <div className="help" style={{ color: '#5fd6a2' }}>No new alert.</div>}
                {p.removed.length > 0 && <div className="help" style={{ marginTop: 6 }}>Cleared: {p.removed.map(x => x.rule).join(', ')}</div>}
              </div>
            </div>); })}</div>
          <div className="row" style={{ marginTop: 14 }}>
            {res.newViolations ? <Sev s="VIOLATION">{res.newViolations} new violation(s) — approval needs an override</Sev> : <span className="sev" style={{ background: '#14372a', color: '#5fd6a2' }}>Swap is within limits</span>}
            <span style={{ flex: 1 }} />
            {!res.reqId && <button className="btn" id="sub" onClick={() => { addSwap(res, res.a, res.b); setRes(null); setF({ a: '', b: '', d1: 0, d2: 0, reason: '' }); refresh(); toast('Request saved'); }}>Save as pending request</button>}
            <button className="btn ok" onClick={() => approve(res.reqId || addSwap(res, res.a, res.b))}>Approve &amp; apply now</button>
          </div>
        </div>))}
    </Card>
    <Card title="Requests" style={{ marginTop: 14 }}>
      {swaps.length ? <div className="scroll"><table className="t"><thead><tr><th>Created</th><th>Pilots</th><th>Days</th><th>Reason</th><th>Check at request</th><th>Status</th><th /></tr></thead><tbody>
        {swaps.map(r => <tr key={r.id}><td className="mono" style={{ fontSize: 12 }}>{new Date(r.created).toLocaleString()}</td><td>{r.aName} ⇄ {r.bName}</td><td className="mono">{F.fmtDate(r.from)}{r.to !== r.from ? '–' + F.fmtDate(r.to) : ''}</td><td className="muted">{r.reason}</td>
          <td>{r.newViolations ? <Sev s="VIOLATION">{r.newViolations} new violation(s)</Sev> : <Sev s="WARNING">legal</Sev>}</td>
          <td><span className={`pill ${r.status}`}>{r.status.toUpperCase()}</span>{r.decided && <div className="dim mono" style={{ fontSize: 11 }}>{new Date(r.decided).toLocaleDateString()}</div>}</td>
          <td>{r.status === 'pending' && <div className="row" style={{ gap: 6 }}>
            <button className="btn sm" onClick={() => { setF({ a: r.a, b: r.b, d1: r.from, d2: r.to, reason: r.reason || '' }); check(r.a, r.b, r.from, r.to, r.id); }}>Re-check</button>
            <button className="btn sm ok" data-ap={r.id} onClick={() => approve(r.id)}>Approve</button>
            <button className="btn sm bad" onClick={() => reject(r.id)}>Reject</button></div>}</td></tr>)}
      </tbody></table></div> : <Empty>No swap requests yet.</Empty>}
    </Card>
  </>);
}
export default function Page() { return <Suspense><Swaps /></Suspense>; }
