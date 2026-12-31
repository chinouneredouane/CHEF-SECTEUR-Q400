'use client';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApp } from '@/components/AppContext';
import { Kpi, Card, RankPill } from '@/components/ui';
import { TrainingTable, SimTable, CATS, CATCOL } from '@/components/training';
import { HM, RANK } from '@/lib/fmt';

function Training() {
  const { R, S, EV, TRN, SIMS, F, isInstr } = useApp();
  const params = useSearchParams();
  const [cat, setCat] = useState('ALL');
  const [p, setP] = useState(params.get('p') || '');
  useEffect(() => { if (params.get('p')) setP(params.get('p')); }, [params]);
  const list = TRN.filter(e => (cat === 'ALL' || e.cat === cat) && (!p || e.crewId === p));
  const cnt = c => TRN.filter(e => e.cat === c).length;
  const trainees = new Set(TRN.filter(e => e.role === 'Trainee').map(e => e.crewId));
  const instr = R.crews.filter(c => isInstr(c.id));
  const perDay = Array.from({ length: R.period.days }, (_, d) => CATS.map(c => TRN.filter(e => e.day === d && e.cat === c).length));
  const maxD = Math.max(1, ...perDay.map(x => x.reduce((a, b) => a + b, 0)));
  const sims = p ? SIMS.filter(x => [...x.instructors, ...x.trainees].some(y => y.id === p)) : SIMS;
  return (<>
    <Link href="/line-training/" className="banner" style={{ display: 'block', marginBottom: 14 }}>Line training (L / S letters, sector count, messages) has its own tab ›</Link>
    <div className="grid k4">
      <Kpi v={TRN.length} l="Training events" s={`${trainees.size} pilots as trainee`} />
      <Kpi v={SIMS.length} l="Simulator sessions" s={`${SIMS.filter(x => x.complete).length} complete (TRI + 2 trainees) · ${SIMS.filter(x => !x.complete).length} to check`} alert={SIMS.some(x => !x.complete)} />
      <Kpi v={TRN.filter(e => e.cat === 'Flight' && e.role !== 'Trainee').length} l="Check / instruction flights" s={`codes I · C · L · E · ${cnt('Flight')} pilot entries`} />
      <Kpi v={cnt('Ground training')} l="Ground training days" s="QT4, ESET, DGR, CRM, TCAS…" />
      <Kpi v={cnt('Medical') + cnt('Other code')} l="Medical & other codes" s={`${cnt('Medical')} medical · ${cnt('Other code')} other`} />
    </div>
    <div className="grid g2" style={{ marginTop: 14 }}>
      <Card title="Training load per day">
        <div className="cov">{perDay.map((v, d) => <div key={d} className="c" title={`${F.fmtDate(d)}: ${CATS.map((c, i) => v[i] + ' ' + c).join(', ')}`}>{v.map((n, i) => <span key={i} style={{ height: n / maxD * 140, background: CATCOL[CATS[i]] }} />)}</div>)}</div>
        <div className="covx">{perDay.map((_, d) => <div key={d} className={F.isFri(d) ? 'fri' : ''}>{d + 1}</div>)}</div>
        <div className="legend">{CATS.map(c => <span key={c}><i style={{ background: CATCOL[c] }} />{c}</span>)}</div>
      </Card>
      <Card title={`${S.instructorRole} instructors`} right={<Link className="btn sm" href="/settings/">Edit list</Link>}>
        <div className="scroll"><table className="t"><thead><tr><th>Instructor</th><th>SIM sessions</th><th>Flights instr.</th><th>Flights trainee</th><th>Ground</th><th>Block</th></tr></thead><tbody>
          {instr.map(c => { const mine = TRN.filter(e => e.crewId === c.id); return (
            <tr key={c.id} className="click" onClick={() => setP(c.id)}><td><b>{c.name}</b><div><RankPill rank={c.rank} id={c.id} /></div></td>
              <td className="mono">{SIMS.filter(x => x.instructors.some(y => y.id === c.id)).length}</td>
              <td className="mono">{mine.filter(e => e.cat === 'Flight' && e.role !== 'Trainee').length}</td>
              <td className="mono">{mine.filter(e => e.cat === 'Flight' && e.role === 'Trainee').length}</td>
              <td className="mono">{mine.filter(e => e.cat === 'Ground training').length}</td><td className="mono">{HM(EV.stats[c.id].blockMin)}</td></tr>); })}
        </tbody></table></div>
      </Card>
    </div>
    <Card title="Simulator sessions" right={<span className="dim" style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>pilots in the simulator at the same time = one session</span>} style={{ marginTop: 14 }}><SimTable list={sims} /></Card>
    <Card style={{ marginTop: 14 }}>
      <div className="row" style={{ marginBottom: 12 }}>
        <div className="chips">{['ALL', ...CATS].map(c => <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c === 'ALL' ? 'All categories' : c}</button>)}</div>
        <select className="inp" value={p} onChange={e => setP(e.target.value)}><option value="">All pilots</option>{R.crews.map(c => <option key={c.id} value={c.id}>{c.name} · {RANK[c.rank]}{isInstr(c.id) ? ' · ' + S.instructorRole : ''}</option>)}</select>
        <span className="help">Flight marks: upper case = instructor / examiner, lower case = trainee. {Object.entries(S.flightMarks).map(([k, v]) => `${k} = ${v}`).join(' · ')}</span>
      </div>
      <TrainingTable list={list} />
    </Card>
  </>);
}
export default function Page() { return <Suspense><Training /></Suspense>; }
