'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/components/AppContext';
import { Card, ChangesTable, Empty, Kpi } from '@/components/ui';
import AIMSParser from '@/lib/parser';
import FTL from '@/lib/rules';
import Store from '@/lib/store';
import { BASE } from '@/lib/fmt';

export default function Import() {
  const app = useApp();
  const { R, S, F, toast, ask, refresh, history, setDrawer } = app;
  const router = useRouter();
  const [state, setState] = useState(null);   // {busy}|{err}|{nr, changes, name, ...}
  const [over, setOver] = useState(false);
  const fileRef = useRef(null);
  const fd = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

  const handle = async file => {
    setState({ busy: true });
    try {
      const nr = await AIMSParser.parseFile(file, `${location.origin}${BASE}/pdf.worker.min.js`);
      if (!nr.crews.length) throw new Error('No crew rows found. Is this the "Flight Details – Narrow Format" export?');
      const ev = FTL.evaluate(nr, S);
      const mism = nr.crews.filter(c => { const b = c.acts.reduce((s, a) => s + a.block, 0); const [h, m] = c.aimsBlock.split(':').map(Number); return b !== h * 60 + m; });
      const same = R && R.period.from === nr.period.from;
      setState({ nr, name: file.name, ev, mism, same, changes: same ? FTL.diff(R, nr) : [] });
    } catch (e) { console.error(e); setState({ err: e.message }); }
  };
  const apply = async () => {
    const { nr, name, same, changes } = state;
    if (R && !(await ask(`Replace the current roster (${F.fmtDate(0)}–${F.fmtDate(R.period.days - 1)}/${R.period.to.slice(0, 4)}, ${R.crews.length} pilots) with ${name}?\n\nAll old roster data will be erased: duties, swap requests and update history. Your settings and instructor list are kept.`, 'Replace roster'))) return;
    Store.replaceRoster(nr, name, `${nr.crews.length} pilots · ${nr.period.from} to ${nr.period.to}${same ? ` · ${changes.length} changes vs previous` : ''}`);
    setState(null); refresh(); toast(`New roster loaded: ${nr.crews.length} pilots`); router.push('/roster/');
  };
  const rollback = async h => {
    if (!(await ask('Restore the roster as it was before this update? Later updates will be undone too.', 'Restore'))) return;
    Store.saveRoster(h.snapshot); Store.addHistory({ type: 'rollback', source: 'Restored state before ' + new Date(h.at).toLocaleString(), changes: FTL.diff(R, h.snapshot), snapshot: R });
    refresh(); toast('Roster restored');
  };
  const s = state;
  return (<>
    <label className={`drop ${over ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) handle(f); }}>
      <input ref={fileRef} id="file" type="file" accept="application/pdf" hidden onChange={e => e.target.files[0] && handle(e.target.files[0])} />
      <b>Drop the new AIMS crew schedule PDF here</b>
      <span className="muted">or click to choose · &quot;Crew Schedule – Flight Details Narrow Format&quot; · the new roster replaces the current one completely · read on this device, nothing is uploaded</span>
    </label>
    {s && s.busy && <Card style={{ marginTop: 14 }}>Reading PDF…</Card>}
    {s && s.err && <div className="card" style={{ marginTop: 14, borderColor: '#6b2c2c' }}><b style={{ color: 'var(--red)' }}>Could not read this PDF</b><p className="help">{s.err}</p></div>}
    {s && s.nr && (
      <div className="card" id="prev" style={{ marginTop: 14 }}><h3>Preview — {s.name}</h3>
        <div className="grid k4" style={{ marginBottom: 14 }}>
          <Kpi v={s.nr.crews.length} l="Pilots read" s={`${s.nr.crews.filter(c => c.rank === 'CP').length} Captains · ${s.nr.crews.filter(c => c.rank === 'FO').length} First Officers`} />
          <Kpi v={`${fd(s.nr.period.from)}–${fd(s.nr.period.to)}`} l="Period" s={s.nr.timesUTC ? 'times in UTC' : 'time basis not found'} />
          <Kpi v={s.mism.length || '✓'} l="Block check vs AIMS" s={s.mism.length ? 'pilot(s) differ — check before applying' : 'all totals match'} alert={s.mism.length > 0} />
          <Kpi v={s.same ? s.changes.length : 'new'} l="Changes" s={s.same ? 'vs current roster' : 'different period'} />
          <Kpi v={s.ev.alerts.filter(a => a.sev === 'VIOLATION').length} l="Violations" s={`${s.ev.alerts.length} alerts`} alert={s.ev.alerts.some(a => a.sev === 'VIOLATION')} />
        </div>
        {s.mism.length > 0 && <p className="help" style={{ color: 'var(--red)' }}>Block totals differ for: {s.mism.map(c => c.name).join(', ')}</p>}
        {s.same && <ChangesTable list={s.changes.slice(0, 200)} />}
        <div className="row" style={{ marginTop: 14 }}><button className="btn pri" id="apply" onClick={apply}>Replace roster with this PDF</button><button className="btn" onClick={() => setState(null)}>Cancel</button></div>
      </div>)}
    <Card title="Update history" style={{ marginTop: 14 }}>
      {history.length ? <div className="scroll"><table className="t"><thead><tr><th>When</th><th>Type</th><th>Source</th><th>Changes</th><th /></tr></thead><tbody>
        {history.map(h => <tr key={h.id}><td className="mono" style={{ fontSize: 12 }}>{new Date(h.at).toLocaleString()}</td>
          <td>{h.type === 'swap' ? 'Swap' : h.type === 'rollback' ? 'Rollback' : 'PDF import'}{h.override && <> <span className="sev VIOLATION">override</span></>}</td><td>{h.source}</td>
          <td>{h.summary || <a href="#" onClick={e => { e.preventDefault(); setDrawer({ title: 'Changes', sub: h.source, body: <ChangesTable list={h.changes || []} /> }); }}>{(h.changes || []).length} change(s)</a>}</td>
          <td>{h.snapshot && <button className="btn sm" onClick={() => rollback(h)}>Undo (restore before)</button>}</td></tr>)}
      </tbody></table></div> : <Empty>No updates yet.</Empty>}
    </Card>
  </>);
}
