'use client';
/* Today's flights: every flight duty of the day with its live status (roster times are UTC; the clock is this
   phone's / PC's own time, shown in local time), and for each flight a "Find crew" list of the Captains and
   First Officers to call if the flight is blocked: SBY first, EOS second, RLH third, pilots on a later flight fourth. */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useApp } from '@/components/AppContext';
import { flightMin, fmtFlight, noFlight } from '@/lib/priority';

const MIN = 6e4, HOUR = 36e5;
const two = n => String(n).padStart(2, '0');
const lt = ms => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())}`; };      // this device's local time
const utc = ms => new Date(ms).toISOString().slice(11, 16);
const dur = ms => { const m = Math.max(0, Math.round(ms / MIN)); return m >= 60 ? `${Math.floor(m / 60)}h${two(m % 60)}` : `${m} min`; };
const localKey = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

export default function TodayFlights() {
  const app = useApp();
  const { R, S, PAIRS, setDrawer, isInstr } = app;
  const [now, setNow] = useState(() => Date.now());
  const [offset, setOffset] = useState(0);          // 0 today, -1 yesterday, +1 tomorrow
  const [filter, setFilter] = useState('all');
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  // the local calendar day shown, and its index in the roster (roster days are local days)
  const day = useMemo(() => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); return d; }, [now, offset]);
  const dayStart = day.getTime(), dayEnd = dayStart + 24 * HOUR;
  const idx = Math.round((Date.parse(localKey(day) + 'T00:00:00Z') - Date.parse(R.period.from + 'T00:00:00Z')) / (24 * HOUR));
  const inRoster = idx >= 0 && idx < R.period.days;

  const flights = useMemo(() => PAIRS
    .map(p => ({ ...p, s: Date.parse(p.start), e: p.end ? Date.parse(p.end) : Date.parse(p.start) + 2 * HOUR }))
    .filter(p => p.s < dayEnd && p.e > dayStart)
    .map(p => {
      const ops = p.crew.filter(x => !x.dh), cp = ops.filter(x => x.rank === 'CP'), fo = ops.filter(x => x.rank === 'FO');
      const rep = p.s - S.reportMin * MIN, rel = p.e + S.postMin * MIN;
      let st, cls, pct = 0;
      if (now < rep) { st = `Scheduled · report in ${dur(rep - now)}`; cls = 'sch'; }
      else if (now < p.s) { st = `Crew reporting · departs in ${dur(p.s - now)}`; cls = 'rep'; }
      else if (now < p.e) { pct = (now - p.s) / (p.e - p.s); st = `In progress · lands ${p.route[p.route.length - 1] || ''} in ${dur(p.e - now)}`; cls = 'air'; }
      else if (now < rel) { st = 'Landed · crew releasing'; cls = 'lnd'; pct = 1; }
      else { st = 'Completed'; cls = 'done'; pct = 1; }
      if (offset !== 0) { st = offset < 0 ? 'Yesterday' : 'Tomorrow'; cls = 'sch'; pct = 0; }
      return { ...p, cp, fo, dh: p.crew.filter(x => x.dh), rep, st, cls, pct };
    }).sort((a, b) => ({ air: 0, rep: 1, lnd: 2, sch: 3, done: 4 }[a.cls] - { air: 0, rep: 1, lnd: 2, sch: 3, done: 4 }[b.cls]) || a.s - b.s), [PAIRS, dayStart, dayEnd, now, S, offset]);

  const shown = flights.filter(f => filter === 'all' || (filter === 'now' ? ['rep', 'air', 'lnd'].includes(f.cls) : filter === 'next' ? f.cls === 'sch' : f.cls === 'done'));
  const count = k => flights.filter(f => k === 'now' ? ['rep', 'air', 'lnd'].includes(f.cls) : k === 'next' ? f.cls === 'sch' : f.cls === 'done').length;
  const label = offset === 0 ? 'Today' : offset < 0 ? 'Yesterday' : 'Tomorrow';

  return (
    <div className="card today" id="today">
      <h3>{label}&apos;s flights · {day.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' })}
        <span className="sp" /><span className="clock mono">{lt(now)} LT · {utc(now)} UTC</span></h3>
      <div className="today-bar">
        <div className="seg"><button className={offset === -1 ? 'on' : ''} onClick={() => setOffset(-1)}>Yesterday</button><button className={offset === 0 ? 'on' : ''} onClick={() => setOffset(0)}>Today</button><button className={offset === 1 ? 'on' : ''} onClick={() => setOffset(1)}>Tomorrow</button></div>
        {offset === 0 && flights.length > 0 && <div className="seg"><button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>All {flights.length}</button><button className={filter === 'now' ? 'on' : ''} onClick={() => setFilter('now')}>Now {count('now')}</button><button className={filter === 'next' ? 'on' : ''} onClick={() => setFilter('next')}>Next {count('next')}</button><button className={filter === 'done' ? 'on' : ''} onClick={() => setFilter('done')}>Done {count('done')}</button></div>}
      </div>
      {!R.timesBasis && <p className="help" style={{ color: 'var(--amber)' }}>This roster was read by an older version of the app: load the PDF again so flight times are exact.</p>}
      {!inRoster ? <p className="help">This day is not in the roster loaded ({R.period.from} → {R.period.to}). Load the PDF that covers it.</p>
        : !shown.length ? <p className="help">{flights.length ? 'No flight in this filter.' : 'No flight duty on this day.'}</p>
        : <div className="fl-list">{shown.map(f => (
          <div key={f.key} className={`fl-row ${f.cls}`}>
            <div className="fl-head">
              <b className="mono">{f.flt}</b>
              <span className="fl-route">{f.route.join(' › ')}</span>
              <span className={`fl-st ${f.cls}`}>{f.st}</span>
            </div>
            <div className="fl-times mono">
              <span>Report {lt(f.rep)}</span><span>STD {lt(f.s)} <i>{utc(f.s)}Z</i></span><span>STA {lt(f.e)} <i>{utc(f.e)}Z</i></span>
            </div>
            {(f.cls === 'air' || f.cls === 'lnd') && <div className="fl-prog"><div style={{ width: `${Math.round(f.pct * 100)}%` }} /></div>}
            <div className="fl-crew">
              <span>{f.cp.length ? f.cp.map(x => <Link key={x.id} href={`/crew/?id=${x.id}`}>CPT {x.name.split(',')[0]}</Link>) : <b className="bad">No Captain</b>}</span>
              <span>{f.fo.length ? f.fo.map(x => <Link key={x.id} href={`/crew/?id=${x.id}`}>F/O {x.name.split(',')[0]}</Link>) : <b className="bad">No First Officer</b>}</span>
              {f.dh.length > 0 && <span className="dim">DH {f.dh.map(x => x.name.split(',')[0]).join(', ')}</span>}
              {(f.cls === 'sch' || f.cls === 'rep') && <button className="btn sm pri find" onClick={() => setDrawer({ title: `Crew for ${f.flt}`, sub: `${f.route.join(' › ')} · report ${lt(f.rep)} LT · STD ${lt(f.s)} LT (${utc(f.s)}Z)`, body: <CallList f={f} app={app} idx={idx} /> })}>Find crew</button>}
            </div>
          </div>))}</div>}
      <p className="help" style={{ margin: '8px 0 0' }}>Roster times are UTC; the status uses this device&apos;s clock and shows local time. Times are scheduled, not actual.</p>
    </div>
  );
}

/* Who to call: SBY, then EOS, then RLH, then pilots flying later today — for Captains and for First Officers. */
function CallList({ f, app, idx }) {
  const { R, S, isInstr } = app;
  const busyIds = new Set(f.crew.map(x => x.id));
  const report = f.rep, flightEnd = f.e;
  const code = (c, d) => ((c.codes[d] || '').split(' ')[0]);
  const isDutyCode = k => k && k !== '/' && !S.offCodes.includes(k) && !S.neutralCodes.includes(k);

  // last release before the report of this flight, and where the pilot is
  const lastRelease = (c, skip) => {
    let best = null;
    for (const a of c.acts) {
      if (!a.end || a === skip) continue;
      const isF = a.kind === 'FLT', rel = Date.parse(a.end) + (isF ? (a.dh ? S.dhPostMin : S.postMin) : 0) * MIN;
      if (rel <= report && (!best || rel > best.rel)) best = { rel, at: isF ? a.route[a.route.length - 1] : S.base, what: isF ? a.flt : a.kind };
    }
    return best;
  };
  // consecutive duty days ending the day before
  const runBefore = c => { let n = 0; for (let d = idx - 1; d >= 0; d--) { const k = code(c, d); if (k === '>' || isDutyCode(k)) n++; else break; } return n; };

  const info = (c, kind, extra, skip) => {
    const notes = [], max = S.maxConsecDutyDays;
    const lr = lastRelease(c, skip);   // a standby pilot is called out from his standby: rest is checked before it
    if (lr) {
      const rest = report - lr.rel, need = (lr.at === S.base ? S.restBaseH : S.restAwayH) * HOUR;
      notes.push({ ok: rest >= need, t: `rest ${dur(rest)} at report (min ${need / HOUR} h) · last ${lr.what} ${lt(lr.rel)} LT` });
      if (lr.at !== S.base) notes.push({ ok: false, t: `last duty ended at ${lr.at}, not ${S.base}` });
    }
    const run = runBefore(c) + 1;
    if (run === max + 1) notes.push({ ok: false, warn: true, t: `would be duty day ${run} in a row: ${S.restAfterExtended || 2} RLH needed after` });
    else if (run > max + 1) notes.push({ ok: false, t: `would be duty day ${run} in a row (rule: ${max} + 1 RLH, or ${max + 1} + ${S.restAfterExtended || 2} RLH)` });
    return { c, kind, extra, notes, legal: notes.every(n => n.ok || n.warn) };
  };

  // order to call: EOS, Available (AVLB or free day), Standby, Rest day (RLH), later flight; lowest flight time first in each
  const build = rank => {
    const pool = R.crews.filter(c => c.rank === rank && !busyIds.has(c.id) && !c.transit);   // crew in transit (DT400, DT738) never proposed
    const eos = [], avl = [], sby = [], rlh = [], late = [], noCall = [];
    const leave = ['CA', 'CM', 'INPV', 'TEMP', 'CONG'];
    const add = (L, x, c) => { const nf = noFlight(c); if (nf) x.notes.unshift({ ok: true, warn: true, t: 'no flight this month: check his line qualification' }); L.push({ ...x, flight: flightMin(c), instr: isInstr(c.id), nf }); };
    for (const c of pool) {
      const k = code(c, idx);
      if ((S.noCallCodes || ['ROFF']).includes(k)) { noCall.push(c); continue; }   // ROFF: never called
      if (leave.includes(k)) continue;
      const sb = c.acts.find(a => a.kind === 'SBY' && a.day === idx);
      if (k === 'EOS') { add(eos, info(c, 'EOS', 'EOS today'), c); continue; }
      if (sb) {
        const s = Date.parse(sb.start), e = Date.parse(sb.end);
        const covers = report >= s && report <= e, x = info(c, 'SBY', `SBY ${lt(s)}–${lt(e)} LT`, sb);
        x.notes.unshift(covers ? { ok: true, t: 'standby covers the report time' } : { ok: true, warn: true, t: report < s ? 'standby starts after the report time' : 'standby ends before the report time' });
        add(sby, { ...x, covers }, c); continue;
      }
      const dayActs = c.acts.filter(a => (a.spanDays || [a.day]).includes(idx));
      if (!dayActs.length && (k === 'AVLB' || k === '' || k === '/')) { add(avl, info(c, 'AVL', k === 'AVLB' ? 'AVLB today' : 'no duty today'), c); continue; }
      if (k === 'RLH') { add(rlh, info(c, 'RLH', 'RLH today'), c); continue; }
      const later = c.acts.filter(a => a.kind === 'FLT' && !a.dh && a.day === idx && Date.parse(a.start) > f.s);
      if (later.length) { const a = later[0]; add(late, info(c, 'LATE', `flies ${a.flt} later: STD ${lt(Date.parse(a.start))} LT`), c); }
    }
    const order = (a, b) => Number(b.legal) - Number(a.legal) || Number(!!a.nf) - Number(!!b.nf) || Number(!!b.covers) - Number(!!a.covers) || a.flight - b.flight || Number(a.instr) - Number(b.instr);
    [eos, avl, sby, rlh, late].forEach(L => L.sort(order));
    return { groups: [['1 · EOS', eos], ['2 · Available (AVLB / no duty)', avl], ['3 · On standby (SBY)', sby], ['4 · On rest day (RLH)', rlh], ['5 · On a later flight today', late]], noCall };
  };

  const Block = ({ title, rank }) => (
    <div className="call-blk"><h4>{title}</h4>
      {(B => <>{B.groups.map(([t, L]) => (
        <div key={t} className="call-grp"><div className="call-t">{t} <span className="dim">({L.length})</span></div>
          {!L.length ? <div className="dim call-none">nobody</div> : L.map(x => (
            <div key={x.c.id} className={`call-row ${x.legal ? 'ok' : 'no'}`}>
              <div className="call-n"><Link href={`/crew/?id=${x.c.id}`} onClick={() => app.setDrawer(null)}>{x.c.name}</Link> <span className="mono dim">{x.c.id}</span>{isInstr(x.c.id) && <span className="pill tri">{S.instructorRole}</span>}<span className={`call-tag ${x.legal ? 'ok' : 'no'}`}>{x.legal ? 'can be called' : 'check rules'}</span></div>
              <div className="call-x">{x.extra} · flight time {fmtFlight(x.flight)} this month</div>
              {x.notes.map((n, i) => <div key={i} className={`call-note ${n.ok ? (n.warn ? 'warn' : 'ok') : (n.warn ? 'warn' : 'no')}`}>{n.ok && !n.warn ? '✓' : '!'} {n.t}</div>)}
            </div>))}
        </div>))}
        {B.noCall.length > 0 && <div className="call-none dim">Not called ({(S.noCallCodes || ['ROFF']).join(', ')}): {B.noCall.map(c => c.name.split(',')[0]).join(', ')}</div>}
        {R.crews.some(c => c.rank === rank && c.transit) && <div className="call-none dim">Crew in transit, not proposed: {R.crews.filter(c => c.rank === rank && c.transit).map(c => `${c.name.split(',')[0]} (${c.transit.code})`).join(', ')}</div>}</>)(build(rank))}
    </div>);

  return (<div className="calls">
    <p className="help" style={{ marginTop: 0 }}>Order to call: EOS, then Available, then Standby, then RLH, then pilots on a later flight. In each group the lowest flight time comes first. Pilots on ROFF are never called. Rest and duty-day checks use the rules in Settings, at this flight&apos;s report time. Phone numbers are not in the AIMS PDF.</p>
    <Block title="Captains" rank="CP" />
    <Block title="First Officers" rank="FO" />
  </div>);
}
