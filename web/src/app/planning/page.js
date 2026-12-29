'use client';
/* Planning: paste a message from the Planning Department (extra flights, new schedule), the app reads the flights,
   builds the rotations, checks them, proposes a legal crew for each (every pilot tested against the FTL rules),
   and writes the Change Brief to send back. */
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useApp } from '@/components/AppContext';
import { Card } from '@/components/ui';
import { Store } from '@/lib/store';
import { parseMessage, rotations, candidates, catLabel, changeBrief, withDuty } from '@/lib/planning';
import { fmtFlight } from '@/lib/priority';

const KEY = 'q400.planning';
const two = n => String(n).padStart(2, '0');
const z = ms => new Date(ms).toISOString().slice(11, 16);
const lt = ms => { const d = new Date(ms); return `${two(d.getHours())}:${two(d.getMinutes())}`; };
const dur = m => `${Math.floor(m / 60)}h${two(Math.round(m % 60))}`;
const dayFr = iso => new Date(iso + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' });
const EXAMPLE = `JEUDI 31 DECEMBRE 2026 :
Q  SF2340  ALG1550  1700ELU
   SF2341  ELU1735  1845ALG`;

export default function Planning() {
  const app = useApp();
  const { R, S, toast, isInstr } = app;
  const [text, setText] = useState('');
  const [run, setRun] = useState('');           // the text analysed
  const [over, setOver] = useState({});         // manual choices { rotKey: { cp: id, fo: id } }
  const [open, setOpen] = useState({});
  const [brief, setBrief] = useState('');
  const [edited, setEdited] = useState(false);
  useEffect(() => { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) { setText(s.text || ''); setRun(s.text || ''); setOver(s.over || {}); } } catch (e) {} }, []);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ text: run, over })); } catch (e) {} }, [run, over]);

  const parsed = useMemo(() => run.trim() ? parseMessage(run, S) : null, [run, S]);
  const rots = useMemo(() => parsed ? rotations(parsed.legs, S) : [], [parsed, S]);

  // rotations in date order; each choice is put in the roster before checking the next rotation
  const plan = useMemo(() => {
    let RR = R; const out = [];
    for (const r of rots) {
      const cpC = candidates(RR, S, r, 'CP'), foC = candidates(RR, S, r, 'FO');
      const pick = (C, id) => (id && C.list.find(x => x.c.id === id)) || C.list.find(x => x.legal) || null;
      const cp = pick(cpC, over[r.key]?.cp), fo = pick(foC, over[r.key]?.fo);
      out.push({ r, cpC, foC, cp, fo });
      RR = withDuty(withDuty(RR, cp && cp.c.id, r), fo && fo.c.id, r);
    }
    return out;
  }, [rots, R, S, over]);

  const memo = (Store.settings().memo || {});
  const auto = useMemo(() => parsed ? changeBrief({ rots, picks: Object.fromEntries(plan.map(p => [p.r.key, { cp: p.cp, fo: p.fo, cpList: p.cpC.list, foList: p.foC.list, outside: p.cpC.outside }])), unread: parsed.unread, basis: parsed.basis, sender: memo.from && !/^chef secteur/i.test(memo.from) ? `${memo.from.toUpperCase()} - CHEF SECTEUR Q400` : 'CHEF SECTEUR Q400' }) : '', [plan, parsed, rots, memo.from]);
  useEffect(() => { if (!edited) setBrief(auto); }, [auto, edited]);

  const analyse = () => { setRun(text); setOver({}); setEdited(false); if (!text.trim()) toast('Paste the planning message first'); };
  const choose = (key, rank, id) => { setOver(o => ({ ...o, [key]: { ...(o[key] || {}), [rank]: id } })); setEdited(false); };
  const copy = async () => { try { await navigator.clipboard.writeText(brief); toast('Change Brief copied'); } catch (e) { toast('Copy not allowed here: select the text and copy it'); } };
  const share = async () => { try { await navigator.share({ title: 'Change Brief Q400', text: brief }); } catch (e) { if (!e || e.name !== 'AbortError') copy(); } };
  const txt = () => { const u = URL.createObjectURL(new Blob([brief], { type: 'text/plain' })), a = document.createElement('a'); a.href = u; a.download = `Change_Brief_Q400_${(rots[0] && rots[0].date) || 'planning'}.txt`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); };

  return (<>
    <Card title="Planning message">
      <p className="help" style={{ marginTop: 0 }}>Paste the message from the Planning Department (telex, email or WhatsApp). The app reads the dates and flights, builds the rotations, checks them and proposes a crew for each one from the roster loaded ({R.period.from} → {R.period.to}).</p>
      <textarea className="inp mono" id="ptext" rows={9} value={text} onChange={e => setText(e.target.value)} placeholder={'Paste here, for example:\n\n' + EXAMPLE} spellCheck={false} autoCapitalize="characters" />
      <div className="row" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
        <button className="btn pri" id="panalyse" onClick={analyse}>Analyse</button>
        {text && <button className="btn" onClick={() => { setText(''); setRun(''); setOver({}); }}>Clear</button>}
      </div>
      <details className="help" style={{ marginTop: 10 }}><summary>Format the app reads</summary>
        A date line (<span className="mono">JEUDI 31 DECEMBRE 2026</span>, <span className="mono">31/12/2026</span> or <span className="mono">31DEC26</span>) followed by one line per flight: <span className="mono">SF2340 ALG1550 1700ELU</span> (flight, departure + STD, STA + arrival). Times are read as UTC (HORTU); if the message says HL / heure locale they are converted. Legs that follow each other on the same day form one rotation.</details>
    </Card>

    {parsed && <>
      <Card title={`Reading · ${parsed.legs.length} flight(s) · ${rots.length} rotation(s)`}>
        <div className="checks">
          <div className={`chk ${parsed.legs.length ? 'ok' : 'error'}`}><span>{parsed.legs.length ? '✓' : '✕'}</span><div>{parsed.legs.length ? `${parsed.legs.length} flights read, times in ${parsed.basis === 'LOCAL' ? 'local time (converted to UTC)' : 'UTC'}` : 'No flight could be read: check the format below the message box.'}</div></div>
          {parsed.unread.map((u, i) => <div key={i} className="chk warn"><span>!</span><div>Line {u.line} not understood ({u.why}): <span className="mono">{u.text}</span></div></div>)}
        </div>
      </Card>

      {plan.map(({ r, cpC, foC, cp, fo }, i) => (
        <Card key={r.key} title={`${i + 1}. ${dayFr(r.date)} · ${r.route.join(' › ')}`}>
          <table className="t stack plan-legs"><thead><tr><th>Flight</th><th>From</th><th>STD</th><th>STA</th><th>To</th><th>Block</th></tr></thead><tbody>
            {r.legs.map(l => <tr key={l.flt}><td className="mono"><b>{l.airline}{l.flt}</b></td><td>{l.dep}</td><td className="mono">{z(l.std)}Z <span className="dim">{lt(l.std)} LT</span></td><td className="mono">{z(l.sta)}Z <span className="dim">{lt(l.sta)} LT</span></td><td>{l.arr}</td><td className="mono">{dur(l.block)}</td></tr>)}
          </tbody></table>
          <div className="checks" style={{ marginTop: 10 }}>
            <div className={`chk ${r.fdp > r.fdpMax ? 'error' : 'ok'}`}><span>{r.fdp > r.fdpMax ? '✕' : '✓'}</span><div>Report {z(r.rep)}Z · release {z(r.rel)}Z · FDP {dur(r.fdp)} for {r.legs.length} sectors (max {dur(r.fdpMax)}) · block {dur(r.block)}</div></div>
            {r.issues.map((x, k) => <div key={k} className={`chk ${x.lvl}`}><span>{x.lvl === 'error' ? '✕' : '!'}</span><div>{x.t}</div></div>)}
            {cpC.noCall.length + foC.noCall.length > 0 && <div className="chk ok"><span>✓</span><div>Not proposed (ROFF, never called): {[...cpC.noCall, ...foC.noCall].map(x => x.c.name.split(',')[0]).join(', ')}</div></div>}
            {cpC.outside && <div className="chk warn"><span>!</span><div>This day is after the roster loaded: pilots are checked against the end of {R.period.from.slice(0, 7)} only. {cpC.onLeave.length + foC.onLeave.length > 0 && `Left out (on leave at month end): ${[...cpC.onLeave, ...foC.onLeave].map(x => `${x.c.name.split(',')[0]} ${x.code}`).join(', ')}.`}</div></div>}
          </div>
          <div className="grid g2 plan-crew">
            {[['cp', 'Captain', cpC, cp], ['fo', 'First Officer', foC, fo]].map(([k, label, C, sel]) => (
              <div key={k} className="plan-pick">
                <label className="f">{label}
                  <select className="inp" value={sel ? sel.c.id : ''} onChange={e => choose(r.key, k, e.target.value)}>
                    {!C.list.length && <option value="">nobody available</option>}
                    {C.list.map(x => <option key={x.c.id} value={x.c.id}>{x.legal ? '✓' : '✕'} {x.c.name} · {catLabel(x, C.outside)} · {fmtFlight(x.flight)} h</option>)}
                  </select>
                </label>
                {sel && <div className={`call-row ${sel.legal ? 'ok' : 'no'}`}>
                  <div className="call-n"><Link href={`/crew/?id=${sel.c.id}`}>{sel.c.name}</Link> <span className="mono dim">{sel.c.id}</span>{isInstr(sel.c.id) && <span className="pill tri">{S.instructorRole}</span>}<span className={`call-tag ${sel.legal ? 'ok' : 'no'}`}>{sel.legal ? 'legal' : 'check rules'}</span></div>
                  <div className="call-x">{catLabel(sel, C.outside)} · flight time {fmtFlight(sel.flight)} this month · {sel.dutyDays} duty days</div>
                  {sel.notes.map((n, j) => <div key={j} className={`call-note ${n.lvl === 'ok' ? 'ok' : n.lvl === 'warn' ? 'warn' : 'no'}`}>{n.lvl === 'ok' ? '✓' : '!'} {n.t}</div>)}
                </div>}
                <button className="btn sm" onClick={() => setOpen(o => ({ ...o, [r.key + k]: !o[r.key + k] }))}>{open[r.key + k] ? 'Hide' : 'Show'} all {C.list.length} {label === 'Captain' ? 'Captains' : 'First Officers'}</button>
                {open[r.key + k] && <div className="plan-all">{C.list.map(x => <div key={x.c.id} className={`plan-opt ${x.legal ? 'ok' : 'no'}`} onClick={() => choose(r.key, k, x.c.id)}>
                  <b>{x.legal ? '✓' : '✕'} {x.c.name}</b> <span className="dim">{catLabel(x, C.outside)} · {fmtFlight(x.flight)} h · {x.dutyDays} d</span>
                  {!x.legal && <div className="call-note no">{x.notes.filter(n => n.lvl === 'error').map(n => n.t).join(' · ')}</div>}
                </div>)}</div>}
              </div>))}
          </div>
        </Card>))}

      {rots.length > 0 && <Card title="Change Brief · to the Planning Department">
        <p className="help" style={{ marginTop: 0 }}>Written from the crews chosen above. You can edit the text before sending it.{edited && <> <button className="btn sm" onClick={() => setEdited(false)}>Rebuild from the choices</button></>}</p>
        <textarea className="inp mono brief" id="pbrief" rows={18} value={brief} onChange={e => { setBrief(e.target.value); setEdited(true); }} spellCheck={false} />
        <div className="row" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap' }}>
          <button className="btn pri" onClick={share}>Share</button><button className="btn" onClick={copy}>Copy</button><button className="btn" onClick={txt}>.txt</button>
        </div>
      </Card>}
    </>}
  </>);
}
