'use client';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useApp } from '@/components/AppContext';
import { makeReport } from '@/lib/report';
import Store from '@/lib/store';
import { BASE } from '@/lib/fmt';
import Link from 'next/link';

function Audit() {
  const app = useApp();
  const { R, S, SIMS, crew, isInstr } = app;
  const rep = useMemo(() => makeReport(app), [app]);
  const A = useMemo(() => rep.auditData(), [rep]);
  const T = useMemo(() => rep.memoText(A), [rep, A]);
  const [M, setM] = useState(() => rep.memoState());
  useEffect(() => { const t = setTimeout(() => Store.saveSettings(Object.assign({}, Store.settings(), { memo: M })), 300); return () => clearTimeout(t); }, [M]);
  const params = useSearchParams(), router = useRouter();
  const done = useRef(false);
  const [archive, setArchive] = useState([]);
  useEffect(() => { setArchive(Store.audits()); }, []);
  const [mode, setMode] = useState('full');   // 'short' = text only, 'full' = text + all annexes
  const save = async (download = true, auto = false, m = mode) => {
    const f = await rep.auditPdf(A, M, T, { download, mode: m });
    await Store.addAudit({ month: R.period.from.slice(0, 7), period: rep.periodeFr(), source: R.source, ref: M.ref, from: M.from, auto, mode: m, violations: A.viol.length, name: f.name, pdf: f.dataUri });
    setArchive(Store.audits());
  };
  // a new roster was just uploaded: generate its audit automatically (once)
  useEffect(() => {
    if (params.get('auto') !== '1' || done.current) return;
    done.current = true;
    // both versions are kept in the history; the expanded one is downloaded
    save(false, true, 'short').then(() => save(true, true, 'full')).then(() => { app.toast(`Nouvel audit généré (court et complet) : ${rep.periodeFr()}`); router.replace('/audit/'); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);
  const dl = async a => {
    const uri = await Store.auditPdf(a.id);
    if (!uri) { app.toast('PDF no longer kept on this device'); return; }
    const blob = await (await fetch(uri)).blob();
    const url = URL.createObjectURL(blob), l = document.createElement('a');
    l.href = url; l.download = a.name; document.body.appendChild(l); l.click(); l.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const { who, dCourt, hFr, heureFr, periodeFr, REGLE, EQUIP, anomFr, detailFr, calcFr, reglesFr } = rep;
  const hb = v => app.R.blockMissing ? 'n.c.' : hFr(v);   // non communiqué: the PDF has no flight hours
  const st = A.st;
  const today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const upd = k => e => setM(m => ({ ...m, [k]: e.target.value }));
  const defaultFrom = /^chef secteur q400$/i.test(M.from.trim());
  const dec = v => v.toFixed(1).replace('.', ',');
  return (<>
    <div className="memo-tools" style={{ marginBottom: 10 }}>
      <div className="card" style={{ gridColumn: '1/-1', padding: '10px 14px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <span>Audit of the loaded roster: <b>{periodeFr()}</b></span>
        <span className="dim mono" style={{ fontSize: 12 }}>{R.source}{R.importedAt ? ' · loaded ' + new Date(R.importedAt).toLocaleString('fr-FR') : ''}</span>
        <span style={{ flex: 1 }} />
        <Link className="btn sm" href="/import/">Load another roster</Link>
      </div>
    </div>
    <div className="memo-tools">
      <label className="f">Destinataire<input className="inp" id="mto" value={M.to} onChange={upd('to')} /></label>
      <label className="f">Expéditeur (votre nom)<input className="inp" id="mfrom" value={M.from} onChange={upd('from')} /></label>
      <label className="f">Référence<input className="inp mono" id="mref" value={M.ref} onChange={upd('ref')} /></label>
      <div className="row" style={{ alignSelf: 'end', gap: 8, flexWrap: 'wrap' }}>
        <div className="seg" role="tablist"><button className={mode === 'short' ? 'on' : ''} id="mshort" onClick={() => setMode('short')}>Audit court</button><button className={mode === 'full' ? 'on' : ''} id="mfull" onClick={() => setMode('full')}>Audit complet</button></div>
        <button className="btn pri" id="apdf" onClick={() => save(true)}>Exporter en PDF ({mode === 'short' ? 'court' : 'complet'})</button></div>
      <label className="f" style={{ gridColumn: '1/-1' }}>Observations (ajoutées à la note, facultatif)<textarea className="inp" id="mrem" rows={3} value={M.remarks} onChange={upd('remarks')} placeholder="Ex. : Le CDB NASRI et l'OPL MANSEUR achèvent leur qualification Q400 en fin de mois." /></label>
    </div>
    <article className="memo" lang="fr">
      <header className="lh">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${BASE}/brand/domestic-airlines.png`} alt="Domestic Airlines - الخطوط الجوية الداخلية" className="logo" />
        <div className="lh-r"><div>NOTE INTERNE</div><div className="dept">Opérations aériennes · Secteur Q400</div></div>
      </header>
      <div className="stripe" />
      <div className="mb">
        <table className="mh"><tbody>
          <tr><th>Destinataire</th><td>{M.to}</td><th>Date</th><td>Alger, le {today}</td></tr>
          <tr><th>Expéditeur</th><td>{M.from}</td><th>Réf.</th><td>{M.ref}</td></tr>
          <tr><th>Objet</th><td colSpan={3}><b>Analyse du programme des équipages Q400 - {periodeFr()}</b></td></tr>
        </tbody></table>
        <p>{M.to},</p>
        {T.P.map((x, i) => <p key={i}>{x}</p>)}
        {T.act.length > 0 && <><h4>Actions demandées</h4><ul>{T.act.map((x, i) => <li key={i}>{x}</li>)}</ul></>}
        {M.remarks.trim() && <><h4>Observations</h4><p>{M.remarks}</p></>}
        <p>{mode === 'short' ? "Je reste à votre disposition pour tout complément d'information, ainsi que pour la transmission du détail chiffré." : "Les éléments chiffrés détaillés figurent en annexe. Je reste à votre disposition pour tout complément d'information."}</p>
        <p>Veuillez agréer, {M.to}, l&apos;expression de mes salutations distinguées.</p>
        <div className="sig"><div className="muted2">Le Chef Secteur Q400</div><div className="sigline" />{!defaultFrom && <div><b>{M.from}</b></div>}</div>

        {mode === 'short' ? <p className="fine">{reglesFr()}</p> : <>
        <h3 className="annex">Annexe A - Chiffres clés</h3>
        <table className="mt"><thead><tr><th /><th>Pilotes</th><th>Total bloc</th><th>Moyenne</th><th>Maximum</th><th>Minimum</th><th>Jours de service (moy.)</th><th>Jours de repos (moy.)</th></tr></thead><tbody>
          {[['Commandants de bord', A.cp], ['Officiers pilotes de ligne', A.fo], ['Ensemble', A.cs]].map(([l, L]) => { const b = L.map(c => st[c.id].blockMin); return (
            <tr key={l}><td>{l}</td><td>{L.length}</td><td>{hb(A.sum(L, 'blockMin'))}</td><td>{hb(A.avg(L, 'blockMin'))}</td><td>{hb(Math.max(...b))}</td><td>{hb(Math.min(...b))}</td><td>{dec(A.avg(L, 'dutyDays'))}</td><td>{dec(A.avg(L, 'daysOff'))}</td></tr>); })}
        </tbody></table>
        <p className="fine" style={{ marginTop: 6 }}>{A.hours ? <>Heures du secteur Q400 (vols appariés CDB / OPL) : <b>{hFr(A.hours.sectorMin)}</b> · commandants de bord : {hFr(A.hours.cpMin)} · officiers pilotes de ligne : {hFr(A.hours.foMin)}</> : 'Heures du secteur Q400 : non communiquées dans la mise à jour reçue.'}</p>
        <h3 className="annex">Annexe B - Points à corriger</h3>
        {A.viol.length ? <table className="mt"><thead><tr><th>Pilote</th><th>Date</th><th>Règle</th><th>Détail</th></tr></thead><tbody>
          {A.viol.map((a, i) => <tr key={i}><td>{who(crew(a.crewId))}</td><td>{dCourt(a.day)}</td><td>{REGLE[a.rule] || a.rule}</td><td>{detailFr(a)}<div className="calc">{calcFr(a.calc)}</div></td></tr>)}
        </tbody></table> : <p>Néant.</p>}
        <h3 className="annex">Annexe C - Points de vigilance</h3>
        {A.watch.length ? <table className="mt"><thead><tr><th>Pilote</th><th>Date</th><th>Règle</th><th>Niveau</th><th>Détail</th></tr></thead><tbody>
          {A.watch.map((a, i) => <tr key={i}><td>{who(crew(a.crewId))}</td><td>{dCourt(a.day)}</td><td>{REGLE[a.rule] || a.rule}</td><td>{a.sev === 'AT LIMIT' ? 'À la limite' : 'Proche'}</td><td>{detailFr(a)}</td></tr>)}
        </tbody></table> : <p>Néant.</p>}
        <h3 className="annex">Annexe D - Activité des instructeurs {S.instructorRole}</h3>
        <table className="mt"><thead><tr><th>Instructeur</th><th>Séances simulateur</th><th>Vols de contrôle</th><th>Jours sol</th><th>Bloc</th></tr></thead><tbody>
          {A.instr.map(x => <tr key={x.c.id}><td>{who(x.c)}</td><td>{x.simi}</td><td>{x.fi}</td><td>{x.gnd}</td><td>{hb(x.blk)}</td></tr>)}
        </tbody></table>
        <h3 className="annex">Annexe E - Séances simulateur</h3>
        <table className="mt"><thead><tr><th>Date</th><th>Horaire (UTC)</th><th>Instructeur</th><th>Stagiaires</th><th>Équipage</th><th>Statut</th></tr></thead><tbody>
          {SIMS.map(x => <tr key={x.id}><td>{dCourt(x.day)}</td><td>{heureFr(x.start)} - {heureFr(x.end)}</td><td>{x.instructors.map(y => who(crew(y.id))).join(', ') || '—'}</td><td>{x.trainees.map(y => who(crew(y.id))).join(', ') || '—'}</td><td>{EQUIP[x.crewType] || x.crewType}</td><td className={x.complete ? '' : 'bad'}>{x.complete ? 'Complète' : x.issues.map(anomFr).join(', ')}</td></tr>)}
        </tbody></table>
        <h3 className="annex">Annexe F - Entraînement en ligne</h3>
        {A.LT && A.LT.trainees.length ? <table className="mt"><thead><tr><th>Stagiaire</th><th>Date</th><th>Vol</th><th>Étapes</th><th>Cumul</th><th>Instructeur</th><th>Pilote de sécurité</th></tr></thead><tbody>
          {A.LT.trainees.flatMap(t => t.sessions.map((x, i) => <tr key={t.trainee.id + i} style={t.reached === x ? { fontWeight: 600 } : undefined}><td>{who(t.trainee)}</td><td>{dCourt(x.day)}</td><td>{x.flt} {x.route.join('-')}</td><td>{x.sectors}</td><td>{x.total}{t.reached === x ? ` (${A.LT.limit}e étape)` : ''}</td><td>{x.instructor ? who(x.instructor) : 'aucun'}</td><td>{x.safety.length ? who(x.safety[0]) : '-'}</td></tr>))}
        </tbody></table> : <p>Néant.</p>}
        <h3 className="annex">Annexe G - Détail par pilote</h3>
        <table className="mt sm"><thead><tr><th>Pilote</th><th>Matricule</th><th>Bloc</th><th>Service</th><th>Vols</th><th>Jours service</th><th>Jours repos</th><th>Ven. repos</th><th>Réserves</th><th>SIM</th><th>Points</th></tr></thead><tbody>
          {A.cs.map(c => { const s = st[c.id], nv = A.viol.filter(a => a.crewId === c.id).length; return (
            <tr key={c.id}><td>{who(c)}{isInstr(c.id) && <> <span className="tr">{S.instructorRole}</span></>}</td><td>{c.id}</td><td>{hb(s.blockMin)}</td><td>{hFr(s.dutyMin)}</td><td>{s.flightDuties}</td><td>{s.dutyDays}</td><td>{s.daysOff}</td><td>{s.fridaysOff.length}</td><td>{s.sby}</td><td>{s.sim}</td><td className={nv ? 'bad' : ''}>{nv || '–'}</td></tr>); })}
        </tbody></table>
        <p className="fine">{reglesFr()} Programme source : {R.source}.</p></>}
      </div>
    </article>
    <div className="card" style={{ maxWidth: 860, margin: '18px auto 0' }}>
      <h3>Historique des audits<span className="sp" /><span className="dim" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>un audit est généré à chaque chargement de programme</span></h3>
      {archive.length ? <div className="scroll"><table className="t stack"><thead><tr><th>Généré le</th><th>Période</th><th>Programme</th><th>Réf.</th><th>Points</th><th /></tr></thead><tbody>
        {archive.map(a => <tr key={a.id}><td className="mono" style={{ fontSize: 12 }}>{new Date(a.at).toLocaleString('fr-FR')}{a.auto && <div className="dim" style={{ fontSize: 11 }}>automatique</div>}</td><td>{a.period}</td><td className="dim" style={{ fontSize: 12 }}>{a.source}</td><td className="mono">{a.ref}</td><td className="mono">{a.violations}</td>
          <td><div className="row" style={{ gap: 6, justifyContent: 'flex-end' }}>{a.hasPdf || a.pdf ? <button className="btn sm" onClick={() => dl(a)}>PDF {a.mode === 'short' ? 'court' : a.mode === 'full' ? 'complet' : ''}</button> : <span className="dim" style={{ fontSize: 11 }}>PDF non conservé</span>}
            <button className="btn sm bad" onClick={async () => { await Store.deleteAudit(a.id); setArchive(Store.audits()); }}>×</button></div></td></tr>)}
      </tbody></table></div> : <div className="empty">Aucun audit généré pour le moment.</div>}
    </div>
  </>);
}
export default function Page() { return <Suspense><Audit /></Suspense>; }
