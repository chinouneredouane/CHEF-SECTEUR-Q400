'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/components/AppContext';
import { Card, Empty, Kpi } from '@/components/ui';
import ChangeReport from '@/components/ChangeReport';
import AIMSParser from '@/lib/parser';
import Store from '@/lib/store';
import { BASE, HM } from '@/lib/fmt';
import { splitByMonth, mergeMonth, monthKey, monthLabel, prevKey } from '@/lib/months';
import changeReport from '@/lib/changes';

export default function Import() {
  const app = useApp();
  const { S, toast, ask, refresh, history, sample, setDrawer, monthKeys = [] } = app;
  const router = useRouter();
  const [state, setState] = useState(null);
  const [over, setOver] = useState(false);
  const fd = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

  /* Read the PDF and work out what it changes, month by month (nothing is saved yet) */
  const handle = async file => {
    setState({ busy: true });
    try {
      const nr = await AIMSParser.parseFile(file, `${location.origin}${BASE}/pdf.worker.min.js`);
      if (!nr.crews.length) throw new Error('No crew rows found. Is this the "Flight Details – Narrow Format" export?');
      let months = Store.months();
      const seeded = !Object.keys(months).length && sample;
      if (seeded) months = { [monthKey(sample.period.from)]: sample };
      const after = { ...months };
      const parts = splitByMonth(nr), plan = [];
      for (const p of parts) { const m = mergeMonth(months[p.key], nr, p); after[p.key] = m.roster; plan.push({ part: p, merge: m }); }
      const reports = plan.map(({ part, merge }) => changeReport(months[part.key] || null, merge.roster, months[prevKey(part.key)] || null, after[prevKey(part.key)] || null, S, months[part.key] ? merge.range : null));
      const mism = nr.crews.filter(c => { const b = c.acts.reduce((s, a) => s + a.block, 0); const [h, m] = c.aimsBlock.split(':').map(Number); return b !== h * 60 + m; });
      setState({ nr, name: file.name, months, after, plan, reports, mism, seeded });
    } catch (e) { console.error(e); setState({ err: e.message }); }
  };
  const apply = async () => {
    const { name, months, after, plan, reports, seeded } = state;
    const total = reports.reduce((s, r) => s + (r.newMonth ? 0 : r.total), 0);
    const kept = plan.reduce((s, p) => s + p.merge.kept.length, 0);
    if (!(await ask(`Apply ${name}?\n\n${reports.map(r => r.newMonth ? `• ${monthLabel(r.month)}: new month (${r.perPilot.length} pilots)` : `• ${monthLabel(r.month)}: ${r.total} change(s), ${r.pilots} pilot(s) affected`).join('\n')}${kept ? `\n\n${kept} pilot(s) not in this PDF are kept unchanged.` : ''}\n\nThe alerts, hours, training and audit are recalculated.`, 'Apply update'))) return;
    const snapshot = {}; plan.forEach(({ part }) => { snapshot[part.key] = months[part.key] || null; });
    Store.saveMonths(after);
    const target = plan.slice().sort((a, b) => (b.part.srcTo - b.part.srcFrom) - (a.part.srcTo - a.part.srcFrom))[0].part.key;
    Store.setActive(target);
    if (seeded) Store.addHistory({ type: 'import', source: sample.source, summary: `${monthLabel(monthKey(sample.period.from))} sample kept`, ack: new Date().toISOString() });
    Store.addHistory({ type: 'import', source: name, months: plan.map(p => p.part.key), reports, snapshot, summary: reports.map(r => r.newMonth ? `${monthLabel(r.month)}: new month` : `${monthLabel(r.month)}: ${r.total} change(s)`).join(' · '), ack: null });
    setState(null); refresh(); toast(total ? `Roster updated: ${total} change(s)` : 'Roster updated'); window.scrollTo(0, 0);
  };
  const undo = async h => {
    if (!(await ask(`Undo the update "${h.source}"? ${Object.keys(h.snapshot).map(monthLabel).join(', ')} will go back to the previous version. Later updates of these months are undone too.`, 'Undo update'))) return;
    const m = Store.months(); Object.entries(h.snapshot).forEach(([k, v]) => { if (v) m[k] = v; else delete m[k]; });
    Store.saveMonths(m); Store.addHistory({ type: 'rollback', source: `Undo of ${h.source}`, summary: Object.keys(h.snapshot).map(monthLabel).join(', '), ack: new Date().toISOString() });
    refresh(); toast('Update undone');
  };
  const pending = history.find(h => h.type === 'import' && h.reports && !h.ack);
  const s = state;
  return (<>
    {pending && !s && (
      <div className="card" style={{ marginBottom: 14, borderColor: 'var(--amber)' }}>
        <h3 style={{ color: 'var(--amber)' }}>Update to acknowledge — {pending.source}<span className="sp" /><span className="mono dim" style={{ textTransform: 'none', letterSpacing: 0 }}>{new Date(pending.at).toLocaleString()}</span></h3>
        {pending.reports.map((r, i) => <ChangeReport key={i} r={r} />)}
        <div className="row"><button className="btn pri" id="ack" onClick={() => { Store.acknowledge(pending.id); refresh(); toast('Update acknowledged'); }}>Acknowledge</button>
          <Link className="btn" href="/alerts/">Open alerts</Link><Link className="btn" href="/hours/">Open block hours</Link><Link className="btn" href="/audit/">Open audit</Link></div>
      </div>)}
    <label className={`drop ${over ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) handle(f); }}>
      <input id="file" type="file" accept="application/pdf" hidden onChange={e => { if (e.target.files[0]) handle(e.target.files[0]); e.target.value = ''; }} />
      <b>Drop the AIMS crew schedule PDF here — any month, full month or daily update</b>
      <span className="muted">Only the days and pilots in the PDF are replaced · each month is kept separately · read on this device, nothing is uploaded</span>
    </label>
    {s && s.busy && <Card style={{ marginTop: 14 }}>Reading PDF and comparing with the stored roster…</Card>}
    {s && s.err && <div className="card" style={{ marginTop: 14, borderColor: '#6b2c2c' }}><b style={{ color: 'var(--red)' }}>Could not read this PDF</b><p className="help">{s.err}</p></div>}
    {s && s.nr && (
      <div className="card" id="prev" style={{ marginTop: 14 }}>
        <h3>Preview — {s.name}</h3>
        <div className="grid k4" style={{ marginBottom: 14 }}>
          <Kpi v={s.nr.crews.length} l="Pilots in the PDF" s={`${s.nr.crews.filter(c => c.rank === 'CP').length} Captains · ${s.nr.crews.filter(c => c.rank === 'FO').length} First Officers`} />
          <Kpi v={`${fd(s.nr.period.from).slice(0, 5)}–${fd(s.nr.period.to).slice(0, 5)}`} l="Period in the PDF" s={`${s.nr.period.days} days · ${s.plan.map(p => monthLabel(p.part.key)).join(' + ')}`} />
          <Kpi v={s.mism.length || '✓'} l="Block check vs AIMS" s={s.mism.length ? 'pilot(s) differ — check before applying' : 'all totals match'} alert={s.mism.length > 0} />
          <Kpi v={s.plan.reduce((t, p) => t + p.merge.kept.length, 0)} l="Pilots kept unchanged" s="stored pilots not in this PDF" />
        </div>
        {s.mism.length > 0 && <p className="help" style={{ color: 'var(--red)' }}>Block totals differ for: {s.mism.map(c => c.name).join(', ')}</p>}
        {s.reports.map((r, i) => <ChangeReport key={i} r={r} />)}
        <div className="row" style={{ marginTop: 6 }}><button className="btn pri" id="apply" onClick={apply}>Apply update</button><button className="btn" onClick={() => setState(null)}>Cancel</button></div>
      </div>)}
    <div className="grid g2" style={{ marginTop: 14 }}>
      <Card title="Stored months">
        {monthKeys.length ? <table className="t"><tbody>{monthKeys.map(k => { const r = Store.months()[k]; return (
          <tr key={k}><td><b>{monthLabel(k)}</b><div className="dim mono" style={{ fontSize: 11.5 }}>{r.crews.length} pilots · {r.source}</div></td>
            <td><div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}><button className="btn sm" onClick={() => { Store.setActive(k); refresh(); router.push('/'); }}>Open</button>
              <button className="btn sm bad" onClick={async () => { if (await ask(`Delete ${monthLabel(k)} from this device?`, 'Delete month')) { Store.deleteMonth(k); refresh(); } }}>Delete</button></div></td></tr>); })}</tbody></table>
          : <Empty>Only the sample month is loaded. Import a PDF to start.</Empty>}
      </Card>
      <Card title="Update log">
        {history.length ? <div className="scroll" style={{ maxHeight: 420 }}><table className="t"><tbody>
          {history.map(h => <tr key={h.id}><td className="mono" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>{new Date(h.at).toLocaleString()}</td>
            <td>{h.type === 'swap' ? 'Swap' : h.type === 'rollback' ? 'Undo' : 'PDF update'}{h.override && <> <span className="sev VIOLATION">override</span></>}<div className="dim" style={{ fontSize: 12 }}>{h.source}</div></td>
            <td style={{ fontSize: 12.5 }}>{h.reports ? <a href="#" onClick={e => { e.preventDefault(); setDrawer({ title: 'Change report', sub: h.source, body: <>{h.reports.map((r, i) => <ChangeReport key={i} r={r} />)}</> }); }}>{h.summary}</a> : (h.summary || `${(h.changes || []).length} change(s)`)}
              <div>{h.type === 'import' && h.reports ? (h.ack ? <span className="dim" style={{ fontSize: 11 }}>acknowledged {new Date(h.ack).toLocaleDateString()}</span> : <span className="sev AT LIMIT">to acknowledge</span>) : null}</div></td>
            <td>{h.snapshot && h.months && <button className="btn sm" onClick={() => undo(h)}>Undo</button>}</td></tr>)}
        </tbody></table></div> : <Empty>No updates yet.</Empty>}
      </Card>
    </div>
  </>);
}
