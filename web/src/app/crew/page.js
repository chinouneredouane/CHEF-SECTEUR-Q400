'use client';
import Link from 'next/link';
import { Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApp } from '@/components/AppContext';
import { Kpi, AlertTable, RankPill, Sev, Card, Empty, useOpenDay } from '@/components/ui';
import { TrainingTable } from '@/components/training';
import { HM, cellInfo, CLS_COLOR } from '@/lib/fmt';
import { makeReport } from '@/lib/report';

function Pilot() {
  const app = useApp();
  const { R, S, EV, PAIRS, TRN, ALIDX, F, crew } = app;
  const id = useSearchParams().get('id');
  const openDay = useOpenDay();
  const c = crew(id);
  const partners = useMemo(() => {
    const p = {};
    for (const x of PAIRS) if (x.crew.some(y => y.id === id && !y.dh)) for (const y of x.crew) if (y.id !== id && !y.dh) p[y.id] = (p[y.id] || 0) + 1;
    return Object.entries(p).sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [PAIRS, id]);
  if (!c) return <Empty>Pilot not found. Use the search box above.</Empty>;
  const st = EV.stats[id], als = EV.alerts.filter(a => a.crewId === id && a.sev === 'VIOLATION');
  const days = Array.from({ length: R.period.days }, (_, i) => i);
  const pdf = () => makeReport(app).pilotPdf(id);
  return (<>
    <div className="row" style={{ marginBottom: 14 }}>
      <h2 style={{ margin: 0, fontSize: 20 }}>{c.name}</h2><RankPill rank={c.rank} id={c.id} />
      <span className="mono muted">ID {c.id} · {c.type} · AIMS block {c.aimsBlock}</span>
      <span style={{ flex: 1 }} />
      <button className="btn pri" id="pdfPilot" onClick={pdf}>Export schedule PDF</button>
      <Link className="btn" href={`/swaps/?a=${id}`}>Request swap</Link>
    </div>
    <div className="grid k4">
      <Kpi v={HM(st.blockMin)} l="Block hours" s={`${st.flightDuties} flight duties · ${st.sectors} sectors`} />
      <Kpi v={HM(st.dutyMin)} l="Duty hours" s={`report ${S.reportMin}′ / release ${S.postMin}′${S.sbyIsDuty ? ' · SBY incl.' : ''}`} />
      <Kpi v={st.dutyDays} l="Duty days" s={`${st.sby} SBY · ${st.sim} SIM · ${st.dh} DH`} />
      <Kpi v={st.daysOff} l="Days off" s={`Fridays off: ${st.fridaysOff.length ? st.fridaysOff.map(d => String(d).padStart(2, '0')).join(', ') : 'none'}`} alert={st.fridaysOff.length < S.minFridaysOff} />
      <Kpi v={als.filter(a => a.sev === 'VIOLATION').length} l="Violations" s={als.length ? 'rules not respected' : 'all rules respected'} alert={als.some(a => a.sev === 'VIOLATION')} />
    </div>
    <div className="grid g2" style={{ marginTop: 14 }}>
      <Card title="Month timeline"><div className="tl">
        {days.map(d => {
          const ci = cellInfo(c, d, S), a = ci.acts[0], al = ALIDX[id] && ALIDX[id][d];
          return (
            <div key={d} className={`d ${F.isFri(d) ? 'fri' : ''}`} style={{ cursor: 'pointer' }} onClick={() => openDay(id, d)}>
              <span className="dt">{F.wd(d)} {F.fmtDate(d)}</span>
              <span className="code" style={{ color: CLS_COLOR[ci.cls] }}>{ci.a || '—'}</span>
              <span className="rt mono muted" style={{ fontSize: 12 }}>{a && a.route.length ? a.route.join('·') + ' ' : ''}{ci.b}</span>
              <span>{al ? <Sev s={al[0].sev}>{al[0].rule}</Sev> : (a && a.block ? <span className="mono dim">{HM(a.block)}</span> : '')}</span>
            </div>);
        })}
      </div></Card>
      <div>
        <Card title="Violations">{als.length ? <AlertTable list={als} compact /> : <p className="help" style={{ margin: 0 }}>All rules respected.</p>}</Card>
        <Card title="Training this month" right={<Link className="btn sm" href={`/training/?p=${id}`}>Open</Link>} style={{ marginTop: 14 }}><TrainingTable list={TRN.filter(e => e.crewId === id)} compact /></Card>
        <Card title="Flies most with" style={{ marginTop: 14 }}>
          {partners.length ? partners.map(([pid, n]) => { const x = crew(pid); return (
            <div key={pid} className="bar"><Link className="n" href={`/crew/?id=${pid}`}>{x ? x.name : pid}</Link><div className="tr"><div className={`fl ${x ? x.rank : ''}`} style={{ width: `${n / partners[0][1] * 100}%` }} /></div><div className="v">{n}×</div></div>); })
            : <Empty>No shared flights.</Empty>}
        </Card>
      </div>
    </div>
  </>);
}
export default function Page() { return <Suspense><Pilot /></Suspense>; }
