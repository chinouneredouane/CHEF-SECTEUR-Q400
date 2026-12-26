'use client';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '@/components/AppContext';
import { makeReport } from '@/lib/report';
import Store from '@/lib/store';
import { BASE } from '@/lib/fmt';

export default function Audit() {
  const app = useApp();
  const { R, S, SIMS, crew, isInstr } = app;
  const rep = useMemo(() => makeReport(app), [app]);
  const A = useMemo(() => rep.auditData(), [rep]);
  const T = useMemo(() => rep.memoText(A), [rep, A]);
  const [M, setM] = useState(() => rep.memoState());
  useEffect(() => { const t = setTimeout(() => Store.saveSettings(Object.assign({}, Store.settings(), { memo: M })), 300); return () => clearTimeout(t); }, [M]);
  const { who, dCourt, hFr, heureFr, periodeFr, REGLE, EQUIP, anomFr, detailFr, calcFr, reglesFr } = rep;
  const st = A.st;
  const today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const upd = k => e => setM(m => ({ ...m, [k]: e.target.value }));
  const defaultFrom = /^chef secteur q400$/i.test(M.from.trim());
  const dec = v => v.toFixed(1).replace('.', ',');
  return (<>
    <div className="memo-tools">
      <label className="f">Destinataire<input className="inp" id="mto" value={M.to} onChange={upd('to')} /></label>
      <label className="f">Expéditeur (votre nom)<input className="inp" id="mfrom" value={M.from} onChange={upd('from')} /></label>
      <label className="f">Référence<input className="inp mono" id="mref" value={M.ref} onChange={upd('ref')} /></label>
      <div className="row" style={{ alignSelf: 'end', gap: 8 }}><button className="btn pri" id="apdf" onClick={() => rep.auditPdf(A, M, T)}>Exporter en PDF</button></div>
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
        <p>Les éléments chiffrés détaillés figurent en annexe. Je reste à votre disposition pour tout complément d&apos;information.</p>
        <p>Veuillez agréer, {M.to}, l&apos;expression de mes salutations distinguées.</p>
        <div className="sig"><div className="muted2">Le Chef Secteur Q400</div><div className="sigline" />{!defaultFrom && <div><b>{M.from}</b></div>}</div>

        <h3 className="annex">Annexe A - Chiffres clés</h3>
        <table className="mt"><thead><tr><th /><th>Pilotes</th><th>Total bloc</th><th>Moyenne</th><th>Maximum</th><th>Minimum</th><th>Jours de service (moy.)</th><th>Jours de repos (moy.)</th></tr></thead><tbody>
          {[['Commandants de bord', A.cp], ['Officiers pilotes de ligne', A.fo], ['Ensemble', A.cs]].map(([l, L]) => { const b = L.map(c => st[c.id].blockMin); return (
            <tr key={l}><td>{l}</td><td>{L.length}</td><td>{hFr(A.sum(L, 'blockMin'))}</td><td>{hFr(A.avg(L, 'blockMin'))}</td><td>{hFr(Math.max(...b))}</td><td>{hFr(Math.min(...b))}</td><td>{dec(A.avg(L, 'dutyDays'))}</td><td>{dec(A.avg(L, 'daysOff'))}</td></tr>); })}
        </tbody></table>
        <h3 className="annex">Annexe B - Points à corriger</h3>
        {A.viol.length ? <table className="mt"><thead><tr><th>Pilote</th><th>Date</th><th>Règle</th><th>Détail</th></tr></thead><tbody>
          {A.viol.map((a, i) => <tr key={i}><td>{who(crew(a.crewId))}</td><td>{dCourt(a.day)}</td><td>{REGLE[a.rule] || a.rule}</td><td>{detailFr(a)}<div className="calc">{calcFr(a.calc)}</div></td></tr>)}
        </tbody></table> : <p>Néant.</p>}
        <h3 className="annex">Annexe C - Activité des instructeurs {S.instructorRole}</h3>
        <table className="mt"><thead><tr><th>Instructeur</th><th>Séances simulateur</th><th>Vols de contrôle</th><th>Jours sol</th><th>Bloc</th></tr></thead><tbody>
          {A.instr.map(x => <tr key={x.c.id}><td>{who(x.c)}</td><td>{x.simi}</td><td>{x.fi}</td><td>{x.gnd}</td><td>{hFr(x.blk)}</td></tr>)}
        </tbody></table>
        <h3 className="annex">Annexe D - Séances simulateur</h3>
        <table className="mt"><thead><tr><th>Date</th><th>Horaire (UTC)</th><th>Instructeur</th><th>Stagiaires</th><th>Équipage</th><th>Statut</th></tr></thead><tbody>
          {SIMS.map(x => <tr key={x.id}><td>{dCourt(x.day)}</td><td>{heureFr(x.start)} - {heureFr(x.end)}</td><td>{x.instructors.map(y => who(crew(y.id))).join(', ') || '—'}</td><td>{x.trainees.map(y => who(crew(y.id))).join(', ') || '—'}</td><td>{EQUIP[x.crewType] || x.crewType}</td><td className={x.complete ? '' : 'bad'}>{x.complete ? 'Complète' : x.issues.map(anomFr).join(', ')}</td></tr>)}
        </tbody></table>
        <h3 className="annex">Annexe E - Détail par pilote</h3>
        <table className="mt sm"><thead><tr><th>Pilote</th><th>Matricule</th><th>Bloc</th><th>Service</th><th>Vols</th><th>Jours service</th><th>Jours repos</th><th>Ven. repos</th><th>Réserves</th><th>SIM</th><th>Points</th></tr></thead><tbody>
          {A.cs.map(c => { const s = st[c.id], nv = A.viol.filter(a => a.crewId === c.id).length; return (
            <tr key={c.id}><td>{who(c)}{isInstr(c.id) && <> <span className="tr">{S.instructorRole}</span></>}</td><td>{c.id}</td><td>{hFr(s.blockMin)}</td><td>{hFr(s.dutyMin)}</td><td>{s.flightDuties}</td><td>{s.dutyDays}</td><td>{s.daysOff}</td><td>{s.fridaysOff.length}</td><td>{s.sby}</td><td>{s.sim}</td><td className={nv ? 'bad' : ''}>{nv || '–'}</td></tr>); })}
        </tbody></table>
        <p className="fine">{reglesFr()} Programme source : {R.source}.</p>
      </div>
    </article>
  </>);
}
