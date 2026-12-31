'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useApp } from './AppContext';
import { RANK } from '@/lib/fmt';
import { monthLabel } from '@/lib/months';
import Store from '@/lib/store';

const NAV = [
  ['/', '◧', 'Dashboard'], ['/roster/', '▦', 'Roster'], ['/rosters/', '☰', 'Pilot rosters'], ['/hours/', '◷', 'Block hours'], ['/rotations/', '⇢', 'Rotations'], ['/alerts/', '!', 'Alerts'],
  ['/training/', '✦', 'Training'], ['/line-training/', '✈', 'Line training'], ['/audit/', '▤', 'Audit'], ['/swaps/', '⇄', 'Swaps'], ['/planning/', '✎', 'Planning'], ['/import/', '⤓', 'Update'], ['/settings/', '⚙', 'Settings']
];
const TITLE = { '/': 'Dashboard', '/roster/': 'Roster', '/rosters/': 'Individual pilot rosters', '/hours/': 'Block hours: sector and pilots', '/rotations/': 'Rotations & crew pairing', '/alerts/': 'Alerts', '/training/': 'Training', '/audit/': 'Audit du secteur', '/swaps/': 'Crew swaps (permutations)', '/planning/': 'Planning messages & Change Brief', '/line-training/': 'Line training (L · S letters)', '/import/': 'Daily roster update', '/settings/': 'Settings & rules', '/crew/': 'Pilot' };

function Brand() {
  return <div className="brand"><div className="mark"><span>Q400</span><span>CS</span></div><div><b>Q400 CS</b><small>Domestic Airlines · Chef Secteur · ALG</small></div></div>;
}

function Lock() {
  const { unlock } = useApp();
  const [pw, setPw] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setMsg('Checking…');
    try { await unlock(pw); } catch { setMsg('Wrong password.'); setBusy(false); }
  };
  return (
    <div className="lock"><form className="box" onSubmit={submit}>
      <div style={{ paddingBottom: 18 }}><Brand /></div>
      <label className="f">Password<input id="lockpw" className="inp mono" type="password" autoComplete="current-password" autoCapitalize="off" autoCorrect="off" autoFocus value={pw} onChange={e => setPw(e.target.value)} style={{ fontSize: 18, letterSpacing: 3 }} /></label>
      <div className="help" style={{ minHeight: 20, margin: '8px 0', color: msg === 'Wrong password.' ? 'var(--red)' : undefined }}>{msg}</div>
      <button className="btn pri" style={{ width: '100%' }} disabled={busy}>Unlock</button>
      <p className="help" style={{ marginTop: 10, textAlign: "center" }}>Asked once on this device. Use Settings → Lock this device to ask again.</p>
    </form></div>
  );
}

function Search() {
  const { R, isInstr, S, toast } = useApp();
  const router = useRouter();
  const [q, setQ] = useState('');
  const find = v => {
    v = (v || '').trim().toLowerCase(); if (!v) return null;
    const m = v.match(/\((\d{4,6})\)/); if (m) v = m[1];
    return R.crews.find(c => c.id === v) || R.crews.find(c => c.name.toLowerCase() === v) || R.crews.find(c => (c.name + ' ' + c.id).toLowerCase().includes(v));
  };
  const go = v => { const c = find(v); if (c) { setQ(''); router.push(`/crew/?id=${c.id}`); } else if (v.trim()) toast(`No pilot matches "${v.trim()}"`); };
  return (<>
    <input className="inp" id="gsearch" list="gpilots" placeholder="Search pilot by name or ID" autoComplete="off" style={{ width: 260 }}
      value={q} onChange={e => { setQ(e.target.value); if (/\(\d+\)$/.test(e.target.value)) go(e.target.value); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); go(q); } }} />
    <datalist id="gpilots">{R.crews.map(c => <option key={c.id} value={`${c.name} (${c.id})`}>{RANK[c.rank]}{isInstr(c.id) ? ' · ' + S.instructorRole : ''}</option>)}</datalist>
  </>);
}

export default function Shell({ children }) {
  const app = useApp();
  const path = usePathname() || '/';
  const p = path.endsWith('/') ? path : path + '/';
  if (!app.unlocked) return app.checking ? <div className="lock" /> : <Lock />;
  const { R, EV, swaps, online, F, history = [], monthKeys = [], refresh } = app;
  const unack = history.find(h => h.type === 'import' && h.reports && !h.ack);
  const curKey = R ? R.period.from.slice(0, 7) : null;
  const viol = EV ? EV.alerts.filter(a => a.sev === 'VIOLATION').length : 0;
  const pend = (swaps || []).filter(s => s.status === 'pending').length;
  return (
    <div className="app">
      <aside className="side">
        <Brand />
        <nav className="nav">
          {NAV.map(([href, ic, label]) => (
            <Link key={href} href={href} prefetch className={p === href ? 'on' : ''}>
              <span className="ic">{ic}</span>{label}
              {label === 'Alerts' && viol > 0 && <span className="cnt">{viol}</span>}
              {label === 'Swaps' && pend > 0 && <span className="cnt" style={{ background: 'var(--yel-d)', color: 'var(--yel)' }}>{pend}</span>}
            </Link>))}
        </nav>
        <div className="foot">Times in UTC (Z) · LT = UTC+1<br />Version {new Date(process.env.NEXT_PUBLIC_BUILD).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
      </aside>
      <div className="main">
        <header className="top">
          <div><h1>{TITLE[p] || 'Q400 CS'}</h1>{R && <div className="meta">{monthLabel(R.period.from.slice(0, 7))} · {R.crews.length} pilots · {R.source}{EV && EV.history ? ` · checked with ${monthLabel(EV.history)}` : ''}</div>}</div>
          <span className="sp" />
          {!online && <span className="net">Offline</span>}
          {monthKeys.length > 1 && <select className="inp" id="month" value={curKey} onChange={e => { Store.setActive(e.target.value); refresh(); }} title="Roster month">{monthKeys.map(k => <option key={k} value={k}>{monthLabel(k)}</option>)}</select>}
          {R && <Search />}
          {p !== '/import/' && <Link className="btn pri top-import" href="/import/">Import PDF</Link>}
        </header>
        {unack && p !== '/import/' && <Link href="/import/" className="banner">Roster updated from <b>{unack.source}</b> — {unack.summary}. Review and acknowledge →</Link>}
        <main className="view" key={p}>{R || p === '/import/' || p === '/settings/' ? children : <div className="empty">No roster loaded. <Link href="/import/">Import a PDF</Link></div>}</main>
      </div>
    </div>
  );
}
