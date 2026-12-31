'use client';
/* Line training panel: trainees with their instructor and safety pilot, sector count toward the 8-sector point,
   cross-check of the L / l / S letters, and the messages (trainee, instructor, 8-sector confirmation). */
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useApp } from '@/components/AppContext';
import { Card } from '@/components/ui';
import { Store } from '@/lib/store';
import { lineTraining, msgTrainee, msgInstructor, msgConfirm } from '@/lib/linetraining';

const two = n => String(n).padStart(2, '0');
const dShort = iso => { const d = new Date(Date.parse(iso) + 36e5); return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}`; };
const nm = c => c ? c.name.split(',')[0].trim() : '—';

export function useLineTraining() {
  const { R, S } = useApp();
  return useMemo(() => lineTraining(R, S), [R, S]);
}

export default function LineTraining() {
  const app = useApp();
  const { S, setDrawer, toast } = app;
  const L = useLineTraining();
  const memo = Store.settings().memo || {};
  const sender = memo.from ? `${memo.from}\nChef Secteur Q400` : 'Le Chef Secteur Q400';

  const show = (title, text) => setDrawer({ title, sub: 'Message ready to send — you can edit it', body: <Msg text={text} toast={toast} /> });

  return (
    <Card title={`Line training · ${L.trainees.length} trainee(s)`} right={<span className="dim mono" style={{ textTransform: 'none', letterSpacing: 0 }}>L line training · S safety pilot · alert at {L.limit} sectors</span>}>
      {L.issues.length > 0 && <div className="checks" id="ltissues">
        <b>Cross-check of the training letters</b>
        {L.issues.map((i, k) => <div key={k} className={`chk ${i.lvl}`}><span>{i.lvl === 'error' ? '✕' : '!'}</span><div><b className="mono">{dShortDay(app.R, i.day)}</b> {i.t}</div></div>)}
      </div>}
      {!L.trainees.length && <p className="help" style={{ margin: 0 }}>No line training (letter L) in the roster loaded.</p>}
      <div className="lt-list">
        {L.trainees.map(t => {
          const pct = Math.min(1, t.sectors / t.limit);
          return (
            <div key={t.trainee.id} className={`lt-card ${t.reached ? 'reached' : ''}`}>
              <div className="lt-head">
                <div><Link href={`/crew/?id=${t.trainee.id}`}><b>{t.trainee.rank === 'CP' ? 'CDB' : 'OPL'} {t.trainee.name}</b></Link> <span className="dim mono">{t.trainee.id}</span></div>
                <div className="lt-count mono"><b>{t.sectors}</b> / {t.limit} sectors</div>
              </div>
              <div className="lt-bar"><div style={{ width: `${pct * 100}%` }} /></div>
              <div className="dim" style={{ fontSize: 12.5, marginTop: 4 }}>Start {dShort(t.start.start)} on {t.start.flt} · instructor{t.instructors.length > 1 ? 's' : ''} {t.instructors.map(nm).join(', ') || '—'} · safety pilot on {t.withSafety} sector{t.withSafety === 1 ? '' : 's'}</div>
              {t.reached && <div className="chk warn" style={{ marginTop: 6 }}><span>!</span><div><b>{t.limit} sectors reached on {dShort(t.reached.start)}</b>, flight {t.reached.flt} (leg {t.reached.limitLeg}). Ask the instructor to confirm: keep the safety pilot, or fly with the trainee without a safety pilot.</div></div>}
              <table className="t stack lt-t"><thead><tr><th>Date</th><th>Flight</th><th>Sectors</th><th>Total</th><th>Instructor</th><th>Safety pilot</th></tr></thead><tbody>
                {t.sessions.map((s, i) => <tr key={i} className={t.reached === s ? 'hit' : ''}><td className="mono">{dShort(s.start)}</td><td className="mono">{s.flt} <span className="dim">{s.route.join('-')}</span></td><td className="mono">{s.sectors}</td><td className="mono"><b>{s.total}</b></td><td>{s.instructor ? nm(s.instructor) : <span className="bad">none</span>}</td><td>{s.safety.length ? nm(s.safety[0]) : <span className="dim">—</span>}</td></tr>)}
              </tbody></table>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                <button className="btn sm" onClick={() => show(`Message to ${nm(t.trainee)} (trainee)`, msgTrainee(t, sender))}>Message to trainee</button>
                {t.instructors.map(ins => <button key={ins.id} className="btn sm" onClick={() => show(`Message to ${nm(ins)} (instructor)`, msgInstructor(t, ins, sender))}>Message to {nm(ins)}</button>)}
                {t.reached && <button className="btn sm pri" onClick={() => show(`${t.limit} sectors — confirmation from the instructor`, msgConfirm(t, sender))}>{t.limit}-sector confirmation</button>}
              </div>
            </div>);
        })}
      </div>
    </Card>);
}

function dShortDay(R, day) { const d = new Date(Date.parse(R.period.from + 'T00:00:00Z') + day * 864e5); return `${two(d.getUTCDate())}/${two(d.getUTCMonth() + 1)}`; }

function Msg({ text, toast }) {
  const [t, setT] = useState(text);
  const copy = async () => { try { await navigator.clipboard.writeText(t); toast('Message copied'); } catch (e) { toast('Select the text and copy it'); } };
  const share = async () => { try { await navigator.share({ text: t }); } catch (e) { if (!e || e.name !== 'AbortError') copy(); } };
  return (<div>
    <textarea className="inp brief" rows={18} value={t} onChange={e => setT(e.target.value)} spellCheck={false} />
    <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}><button className="btn pri" onClick={share}>Share</button><button className="btn" onClick={copy}>Copy</button></div>
  </div>);
}
