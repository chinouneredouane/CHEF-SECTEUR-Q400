'use client';
import { dayGroup, flightMin, fmtFlight, GROUPS, noFlight } from '@/lib/priority';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApp } from '@/components/AppContext';
import { Card, Empty, RankPill, Sev, download } from '@/components/ui';
import FTL from '@/lib/rules';
import Store from '@/lib/store';
import { RANK, cellInfo } from '@/lib/fmt';
import { swapMessage, programme, pilotName } from '@/lib/swapmsg';

const BG = { flt: 'flt-d', dh: 'flt-d', sby: 'sby-d', sim: 'sim-d', gnd: 'gnd-d', cont: 'flt-d', off: 'panel2', neu: 'panel2' };
const blank = { aTxt: '', bTxt: '', d1: 0, d2: 0, reason: '' };

/* Pilot entry by name or staff ID */
function PilotInput({ id, label, value, onChange, options, placeholder }) {
  return (<label className="f">{label}
    <input className="inp" id={id} list={id + '-l'} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" />
    <datalist id={id + '-l'}>{options.map(c => <option key={c.id} value={`${c.name} (${c.id})`}>{RANK[c.rank]}</option>)}</datalist>
  </label>);
}

function Swaps() {
  const app = useApp();
  const { R, S, EV, F, crew, isInstr, toast, ask, refresh, swaps } = app;
  const params = useSearchParams();
  const [f, setF] = useState(blank);
  const [res, setRes] = useState(null);        // detailed check of one swap
  const [cands, setCands] = useState(null);    // all possibilities
  const [lang, setLang] = useState('fr');
  const [msg, setMsg] = useState('');

  const resolve = txt => {
    const v = (txt || '').trim().toLowerCase(); if (!v) return null;
    const m = v.match(/\((\d{4,6})\)$/) || v.match(/^(\d{4,6})$/);
    if (m) return crew(m[1]) || null;
    return R.crews.find(c => c.name.toLowerCase() === v) || R.crews.find(c => c.name.toLowerCase().includes(v)) || null;
  };
  const A = resolve(f.aTxt), B = resolve(f.bTxt);
  useEffect(() => {
    const a = params.get('a'), d = params.get('d');
    if (a || d != null) { const c = a && crew(a); setF(x => ({ ...x, aTxt: c ? `${c.name} (${c.id})` : x.aTxt, bTxt: c ? '' : x.bTxt, d1: d != null ? +d : x.d1, d2: d != null ? +d : x.d2 })); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);
  const sender = (S.memo && S.memo.from) || 'Chef Secteur Q400';
  const dayOpts = Array.from({ length: R.period.days }, (_, i) => <option key={i} value={i}>{F.wd(i)} {F.fmtDate(i)}</option>);
  const sameGroup = c => R.crews.filter(x => x.id !== c.id && x.rank === c.rank && x.type === c.type);

  const simulate = (a, b, d1, d2) => {
    const r = FTL.swap(R, a, b, d1, d2);
    const after = FTL.evaluate(r.roster, S);
    const key = x => x.rule + '|' + x.msg;
    const per = [a, b].map(id => {
      const bef = EV.alerts.filter(x => x.crewId === id), aft = after.alerts.filter(x => x.crewId === id), bk = new Set(bef.map(key)), ak = new Set(aft.map(key));
      return { id, added: aft.filter(x => !bk.has(key(x))), removed: bef.filter(x => !ak.has(key(x))) };
    });
    const added = per.flatMap(p => p.added);
    const blocked = (r.breaks || []).map(x => `${x.name}: flight ${x.flt} on ${F.fmtDate(x.day)} departs from ${x.dep}, pilot would be at ${x.at}`);
    // personal activities stay with their pilot: medical, ground training, simulator, TEMP (awaiting licence)
    const personal = new Set([...S.medicalCodes, ...S.trainingCodes, 'TEMP']);
    for (const id of [a, b]) {
      const c = R.crews.find(x => x.id === id);
      for (let d = r.from; d <= r.to; d++) {
        const k = (c.codes[d] || '').split(' ')[0];
        const sim = c.acts.find(x => x.day === d && S.simCodes.includes(x.kind));
        if (personal.has(k) || sim) { blocked.push(`${c.name}: ${sim ? sim.kind : k} on ${F.fmtDate(d)} is a personal activity and cannot be swapped`); break; }
      }
    }
    return { r, per, added, blocked, newViolations: added.filter(x => x.sev === 'VIOLATION').length + blocked.length, newLimits: added.filter(x => x.sev === 'AT LIMIT').length };
  };
  const makeMsg = (sim, a, b, l = lang) => swapMessage({ R, before: R, after: sim.r.roster, a, b, from: sim.r.from, to: sim.r.to, newViolations: sim.newViolations, added: sim.added, blocked: sim.blocked, reason: f.reason, sender, fr: l === 'fr' });

  const check = (a, b, d1 = f.d1, d2 = f.d2, reqId) => {
    if (!a || !b) { setRes({ err: 'Enter both pilots (name or staff ID).' }); return; }
    try { const sim = simulate(a, b, d1, d2); setRes({ ...sim, a, b, d1, d2, reqId }); setMsg(makeMsg(sim, a, b)); }
    catch (e) { setRes({ err: e.message }); }
  };
  const findAll = () => {
    if (!A) { toast('Enter the requesting pilot (name or staff ID)'); return; }
    const sig = (c, from, to) => { const parts = []; for (let d = from; d <= to; d++) parts.push(c.codes[d] + '|' + c.acts.filter(x => x.day === d).map(x => (x.flt || x.kind) + x.start).join(',')); return parts.join(';'); };
    const out = [];
    for (const c of sameGroup(A)) {
      if (c.transit) continue;   // crew in transit (sector change) are not swap partners on the Q400
      try {
        const sim = simulate(A.id, c.id, f.d1, f.d2);
        if (sig(A, sim.r.from, sim.r.to) === sig(c, sim.r.from, sim.r.to)) continue;   // same programme: nothing to swap
        // partner's situation on the swap days (best day counts) and flight time this month
        let group = 9; for (let d = sim.r.from; d <= sim.r.to; d++) group = Math.min(group, dayGroup(c, d, S));
        out.push({ c, sim, group, flight: flightMin(c), nf: noFlight(c), theirs: programme(R, c, sim.r.from, sim.r.to, false), mine: programme(R, A, sim.r.from, sim.r.to, false) });
      } catch (e) { /* not swappable */ }
    }
    // legal first, then EOS / Available / Standby / Rest / working, then lowest flight time
    out.sort((x, y) => (x.sim.blocked.length - y.sim.blocked.length) || x.sim.newViolations - y.sim.newViolations || Number(!!x.nf) - Number(!!y.nf) || x.group - y.group || x.flight - y.flight || x.sim.newLimits - y.sim.newLimits || x.c.name.localeCompare(y.c.name));
    setCands(out); setRes(null);
  };

  const addSwap = (sim, a, b) => { const all = Store.swaps(); const s = { id: Math.random().toString(36).slice(2, 9), created: new Date().toISOString(), status: 'pending', a, b, aName: crew(a).name, bName: crew(b).name, from: sim.r.from, to: sim.r.to, reason: f.reason, newViolations: sim.newViolations, message: makeMsg(sim, a, b) }; all.unshift(s); Store.saveSwaps(all); return s.id; };
  const approve = async id => {
    const all = Store.swaps(), r = all.find(x => x.id === id);
    let sim; try { sim = simulate(r.a, r.b, r.from, r.to); } catch (e) { toast(e.message); return; }
    if (sim.newViolations && !(await ask(`This swap creates ${sim.newViolations} new violation(s):\n\n${sim.added.filter(x => x.sev === 'VIOLATION').map(x => '• ' + x.name + ': ' + x.rule + ' — ' + x.msg).join('\n')}\n\nApprove anyway (override)?`, 'Approve with override'))) return;
    r.message = r.message || makeMsg(sim, r.a, r.b);
    Store.saveRoster(sim.r.roster);
    Store.addHistory({ type: 'swap', source: `${r.aName} ⇄ ${r.bName}`, changes: FTL.diff(R, sim.r.roster), snapshot: R, override: !!sim.newViolations });
    r.status = 'approved'; r.decided = new Date().toISOString(); r.override = !!sim.newViolations; Store.saveSwaps(all);
    setRes(null); setCands(null); setF(blank); refresh(); toast('Swap applied to the roster');
  };
  const reject = id => { const all = Store.swaps(); const r = all.find(x => x.id === id); r.status = 'rejected'; r.decided = new Date().toISOString(); Store.saveSwaps(all); refresh(); toast('Request rejected'); };
  const copy = async text => { try { await navigator.clipboard.writeText(text); toast('Message copied'); } catch { toast('Copy blocked — select the text and copy it'); } };

  const Strip = ({ id, roster, from, to }) => {
    const c = roster.crews.find(x => x.id === id);
    const ds = []; for (let d = Math.max(0, from - 3); d < Math.min(R.period.days, to + 4); d++) ds.push(d);
    return <div className="mini">{ds.map(d => { const ci = cellInfo(c, d, S); return <div key={d} className={d >= from && d <= to ? 'in' : ''} style={{ background: `var(--${BG[ci.cls]})` }} title={F.fmtDate(d)}>{ci.a}</div>; })}</div>;
  };
  const status = sim => sim.blocked && sim.blocked.length ? <Sev s="VIOLATION">Not available: {sim.blocked.join('; ')}</Sev> : sim.newViolations ? <Sev s="VIOLATION">{sim.newViolations} new violation(s)</Sev> : sim.newLimits ? <Sev s="AT LIMIT">Legal · {sim.newLimits} at limit</Sev> : <span className="sev" style={{ background: '#14372a', color: '#5fd6a2' }}>LEGAL</span>;

  return (<>
    <Card title="Swap request">
      <div className="formgrid">
        <PilotInput id="sa" label="Requesting pilot (name or staff ID)" value={f.aTxt} onChange={v => { setF({ ...f, aTxt: v }); setRes(null); setCands(null); }} options={R.crews} placeholder="e.g. DJEMLI or 40542" />
        <PilotInput id="sb" label="Swap with (optional: name or staff ID)" value={f.bTxt} onChange={v => setF({ ...f, bTxt: v })} options={A ? sameGroup(A) : R.crews} placeholder="leave empty to search all" />
        <label className="f">From<select className="inp" value={f.d1} onChange={e => { const v = +e.target.value; setF({ ...f, d1: v, d2: Math.max(v, f.d2) }); }}>{dayOpts}</select></label>
        <label className="f">To<select className="inp" value={f.d2} onChange={e => setF({ ...f, d2: +e.target.value })}>{dayOpts}</select></label>
        <label className="f" style={{ gridColumn: '1/-1' }}>Reason (optional, added to the message)<input className="inp" value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="e.g. family event, medical appointment" /></label>
      </div>
      <div className="help" style={{ marginTop: 8 }}>
        {A ? <>Requesting: <b>{A.name}</b> · {RANK[A.rank]}{isInstr(A.id) ? ' · ' + S.instructorRole : ''} · {A.id} · {programme(R, A, Math.min(f.d1, f.d2), Math.max(f.d1, f.d2), false).join(' · ')}</> : f.aTxt ? <span style={{ color: 'var(--red)' }}>No pilot matches “{f.aTxt}”.</span> : 'Type a name or a staff ID.'}
        {f.bTxt && (B ? <> · With: <b>{B.name}</b> ({B.id})</> : <span style={{ color: 'var(--red)' }}> · No pilot matches “{f.bTxt}”.</span>)}
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn pri" id="findall" onClick={findAll} disabled={!A}>Find all possible swaps</button>
        <button className="btn" id="chk" onClick={() => check(A && A.id, B && B.id)} disabled={!A || !B}>Check this swap</button>
        <span className="help">Whole rotations are exchanged: the dates are extended automatically to include night-stops and duties crossing midnight. Each pilot must be at the departure station; pilots on TEMP cannot take a duty.</span>
      </div>
    </Card>

    {cands && (
      <Card title={`All possible swaps for ${A ? A.name : ''} (${cands.filter(x => !x.sim.newViolations).length} legal of ${cands.length} pilots checked)`} style={{ marginTop: 14 }}>
        {cands.length ? <div className="scroll"><table className="t"><thead><tr><th>Swap with</th><th>{A && A.name.split(',')[0]} gives</th><th>{A && A.name.split(',')[0]} takes</th><th>Result</th><th /></tr></thead><tbody>
          {cands.map(x => (
            <tr key={x.c.id}><td><b>{x.c.name}</b><div><RankPill rank={x.c.rank} id={x.c.id} /> <span className="dim mono">{x.c.id}</span></div><div className="dim" style={{ fontSize: 11.5, marginTop: 3 }}>{GROUPS[x.group] || ''} · {fmtFlight(x.flight)} h flown</div></td>
              <td className="mono" style={{ fontSize: 12 }}>{x.mine.map((l, i) => <div key={i}>{l}</div>)}</td>
              <td className="mono" style={{ fontSize: 12 }}>{x.theirs.map((l, i) => <div key={i}>{l}</div>)}</td>
              <td>{status(x.sim)}{x.sim.added.length > 0 && <div className="dim" style={{ fontSize: 11.5, marginTop: 4 }}>{x.sim.added.map(a => `${a.name.split(',')[0]}: ${a.rule}`).join(' · ')}</div>}</td>
              <td><button className="btn sm pri" disabled={x.sim.blocked.length > 0} onClick={() => { setF(v => ({ ...v, bTxt: `${x.c.name} (${x.c.id})` })); check(A.id, x.c.id); }}>Select</button></td></tr>))}
        </tbody></table></div> : <Empty>No other {A && RANK[A.rank]} has a different programme on these days.</Empty>}
      </Card>)}

    {res && (res.err ? <Card style={{ marginTop: 14 }}><p className="help" style={{ color: 'var(--red)', margin: 0 }}>{res.err}</p></Card> : (
      <Card title="Swap check" style={{ marginTop: 14 }}>
        {(res.r.from !== Math.min(res.d1, res.d2) || res.r.to !== Math.max(res.d1, res.d2)) && <p className="help" style={{ color: 'var(--amber)' }}>Range extended to {F.fmtDate(res.r.from)}–{F.fmtDate(res.r.to)} so that whole rotations are exchanged (no duty split at midnight, night-stops kept together).</p>}
        <div className="cmp">{res.per.map(p => { const c = crew(p.id); return (
          <div key={p.id} className="card" style={{ background: 'var(--panel2)' }}>
            <div className="row"><RankPill rank={c.rank} id={c.id} /><b>{c.name}</b></div>
            <div className="help" style={{ marginTop: 8 }}>Before</div><Strip id={p.id} roster={R} from={res.r.from} to={res.r.to} />
            <div className="help">After</div><Strip id={p.id} roster={res.r.roster} from={res.r.from} to={res.r.to} />
            <div style={{ marginTop: 10 }}>
              {res.blocked.filter(t => t.startsWith(c.name)).map((t, i) => <div key={'b' + i} className="newal" style={{ margin: '6px 0' }}><Sev s="VIOLATION">NOT AVAILABLE</Sev> {t}</div>)}
              {p.added.length ? p.added.map((x, i) => <div key={i} className="newal" style={{ margin: '6px 0' }}><Sev s={x.sev}>NEW {x.sev}</Sev> {x.rule} — {x.msg}<div className="dim mono" style={{ fontSize: 11 }}>{x.calc}</div></div>) : <div className="help" style={{ color: '#5fd6a2' }}>No new alert.</div>}
              {p.removed.length > 0 && <div className="help" style={{ marginTop: 6 }}>Cleared: {p.removed.map(x => x.rule).join(', ')}</div>}
            </div>
          </div>); })}</div>

        <div className="card" style={{ marginTop: 14, background: 'var(--panel2)' }}>
          <h3>Message to the Programming Department<span className="sp" />
            <span className="chips">{[['fr', 'Français'], ['en', 'English']].map(([k, l]) => <button key={k} className={`chip ${lang === k ? 'on' : ''}`} onClick={() => { setLang(k); setMsg(makeMsg(res, res.a, res.b, k)); }}>{l}</button>)}</span></h3>
          <textarea className="inp mono" id="swapmsg" rows={16} value={msg} onChange={e => setMsg(e.target.value)} style={{ width: '100%', fontSize: 12.5, lineHeight: 1.5 }} />
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn" onClick={() => copy(msg)}>Copy message</button>
            <button className="btn" onClick={() => download(`Permutation_${pilotName(crew(res.a)).split(' ')[0]}_${pilotName(crew(res.b)).split(' ')[0]}_${F.fmtDate(res.r.from).replace('/', '-')}.txt`, 'text/plain', msg)}>Download .txt</button>
            <span className="help">Signed with the sender name of the audit memo ({sender}).</span>
          </div>
        </div>

        <div className="row" style={{ marginTop: 14 }}>
          {status(res)}
          <span style={{ flex: 1 }} />
          {!res.reqId && <button className="btn" id="sub" onClick={() => { addSwap(res, res.a, res.b); setRes(null); setCands(null); setF(blank); refresh(); toast('Request saved'); }}>Save as pending request</button>}
          <button className="btn ok" onClick={() => approve(res.reqId || addSwap(res, res.a, res.b))}>Approve &amp; apply now</button>
        </div>
      </Card>))}

    <Card title="Requests" style={{ marginTop: 14 }}>
      {swaps.length ? <div className="scroll"><table className="t"><thead><tr><th>Created</th><th>Pilots</th><th>Days</th><th>Reason</th><th>Check at request</th><th>Status</th><th /></tr></thead><tbody>
        {swaps.map(r => <tr key={r.id}><td className="mono" style={{ fontSize: 12 }}>{new Date(r.created).toLocaleString()}</td><td>{r.aName} ⇄ {r.bName}</td><td className="mono">{F.fmtDate(r.from)}{r.to !== r.from ? '–' + F.fmtDate(r.to) : ''}</td><td className="muted">{r.reason}</td>
          <td>{r.newViolations ? <Sev s="VIOLATION">{r.newViolations} new violation(s)</Sev> : <Sev s="WARNING">legal</Sev>}</td>
          <td><span className={`pill ${r.status}`}>{r.status.toUpperCase()}</span>{r.decided && <div className="dim mono" style={{ fontSize: 11 }}>{new Date(r.decided).toLocaleDateString()}</div>}</td>
          <td><div className="row" style={{ gap: 6 }}>
            {r.message && <button className="btn sm" onClick={() => copy(r.message)}>Copy message</button>}
            {r.status === 'pending' && <>
              <button className="btn sm" onClick={() => { const a = crew(r.a), b = crew(r.b); setF({ aTxt: `${a.name} (${a.id})`, bTxt: `${b.name} (${b.id})`, d1: r.from, d2: r.to, reason: r.reason || '' }); check(r.a, r.b, r.from, r.to, r.id); }}>Re-check</button>
              <button className="btn sm ok" data-ap={r.id} onClick={() => approve(r.id)}>Approve</button>
              <button className="btn sm bad" onClick={() => reject(r.id)}>Reject</button></>}</div></td></tr>)}
      </tbody></table></div> : <Empty>No swap requests yet.</Empty>}
    </Card>
  </>);
}
export default function Page() { return <Suspense><Swaps /></Suspense>; }
