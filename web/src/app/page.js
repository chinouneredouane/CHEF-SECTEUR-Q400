'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { useApp } from '@/components/AppContext';
import { Kpi, AlertTable, ChangesTable, Card, SectorHours } from '@/components/ui';
import { computeHours } from '@/lib/hours';
import TodayFlights from '@/components/TodayFlights';
import { useLineTraining } from '@/components/LineTraining';
import { HM, cellInfo } from '@/lib/fmt';

const COL = { flt: 'var(--flt)', sby: 'var(--sby)', trn: 'var(--gnd)', off: 'var(--off)', oth: 'var(--line2)' };

export default function Dashboard() {
  const { R, S, EV, PAIRS, TRN, SIMS, swaps, history, F } = useApp();
  const router = useRouter();
  const cs = R.crews, st = EV.stats;
  const tot = k => cs.reduce((s, c) => s + st[c.id][k], 0);
  const cnt = sev => EV.alerts.filter(a => a.sev === sev).length;
  const pend = swaps.filter(s => s.status === 'pending').length;
  const last = history[0];
  const LT = useLineTraining();
  const HRS = useMemo(() => R.blockMissing ? null : computeHours(R), [R]);
  const byB = useMemo(() => [...cs].sort((a, b) => st[b.id].blockMin - st[a.id].blockMin), [cs, st]);
  const maxB = Math.max(1, ...cs.map(c => st[c.id].blockMin));
  const cov = useMemo(() => Array.from({ length: R.period.days }, (_, d) => {
    const o = { flt: 0, sby: 0, trn: 0, off: 0, oth: 0 };
    for (const c of cs) { const ci = cellInfo(c, d, S); if (['flt', 'dh', 'cont'].includes(ci.cls)) o.flt++; else if (ci.cls === 'sby') o.sby++; else if (ci.cls === 'sim' || ci.cls === 'gnd') o.trn++; else if (ci.cls === 'off' && ci.a) o.off++; else o.oth++; }
    return o;
  }), [cs, S, R.period.days]);
  const H = 140 / cs.length;
  return (<>
    {(LT.alerts.length > 0 || LT.issues.length > 0) && <Link href="/line-training/" className="banner" style={{ display: 'block', marginBottom: 14 }}>Line training: {LT.alerts.map(a => `${a.trainee.name.split(',')[0]} reaches ${LT.limit} sectors`).join(' · ')}{LT.alerts.length && LT.issues.length ? ' · ' : ''}{LT.issues.length ? `${LT.issues.length} training point(s) to verify` : ''} ›</Link>}
    {R.crews.some(c => c.transit) && <Card title={`Crew in transit · ${R.crews.filter(c => c.transit).length}`} style={{ marginBottom: 14 }}>
      {R.crews.filter(c => c.transit).map(c => <div key={c.id} className="row" style={{ gap: 8, alignItems: 'center', padding: '3px 0', flexWrap: 'wrap' }}>
        <span className="pill dt">{c.transit.code}</span><Link href={`/crew/?id=${c.id}`}>{c.rank === 'CP' ? 'CDB' : 'OPL'} {c.name}</Link><span className="dim">{c.transit.from} → {c.transit.to} · sector change · not proposed for Q400 calls</span></div>)}
    </Card>}
    <TodayFlights />
    <SectorHours H={HRS} missing={R.blockMissing} href={`${process.env.NEXT_PUBLIC_BASE_PATH || ''}/hours/`} />
    <div className="grid k4">
      <Kpi v={cs.length} l="Pilots" s={`${cs.filter(c => c.rank === 'CP').length} Captains · ${cs.filter(c => c.rank === 'FO').length} First Officers`} />
      <Kpi v={EV.alerts.filter(a => a.sev === 'VIOLATION').reduce((s, a) => s.add(a.crewId), new Set()).size} l="Pilots with a violation" s={`of ${cs.length} pilots`} href="/alerts/" />
      <Kpi v={PAIRS.length} l="Flight duties" s={`${tot('sectors')} pilot-sectors`} />
      <Kpi v={cnt('VIOLATION')} l="Violations" s="rules not respected" alert={cnt('VIOLATION') > 0} href="/alerts/" />
      <Kpi v={TRN.length} l="Training events" s={`${SIMS.length} SIM sessions · ${TRN.filter(e => e.cat === 'Flight' && e.role !== 'Trainee').length} check flights`} href="/training/" />
      <Kpi v={pend} l="Swap requests" s="pending approval" href="/swaps/" />
    </div>
    <div className="grid g2" style={{ marginTop: 14 }}>
      <Card title="Daily crew coverage" right={<span className="dim mono" style={{ textTransform: 'none', letterSpacing: 0 }}>click a day</span>}>
        <div className="cov">{cov.map((o, d) => (
          <div key={d} className="c" title={`${F.fmtDate(d)}: ${o.flt} flying, ${o.sby} standby, ${o.trn} training/ground, ${o.off} off`} onClick={() => router.push(`/rotations/?d=${d}`)}>
            {['flt', 'sby', 'trn', 'off', 'oth'].map(k => <span key={k} style={{ height: o[k] * H, background: COL[k] }} />)}
          </div>))}</div>
        <div className="covx">{cov.map((_, d) => <div key={d} className={F.isFri(d) ? 'fri' : ''}>{d + 1}</div>)}</div>
        <div className="legend"><span><i style={{ background: 'var(--flt)' }} />Flying / positioning</span><span><i style={{ background: 'var(--sby)' }} />Standby</span><span><i style={{ background: 'var(--gnd)' }} />SIM / ground</span><span><i style={{ background: 'var(--off)' }} />Off</span><span style={{ color: 'var(--amber)' }}>Fridays in amber</span></div>
      </Card>
      <Card title="Violations" right={<Link className="btn sm" href="/alerts/">All {cnt('VIOLATION')}</Link>}>{cnt('VIOLATION') ? <AlertTable list={EV.alerts.filter(a => a.sev === 'VIOLATION').slice(0, 9)} compact /> : <p className="help" style={{ margin: 0 }}>No violation: all rules are respected.</p>}</Card>
    </div>
    <div className="grid g2" style={{ marginTop: 14 }}>
      <Card title="Block hours per pilot" right={<span className="dim mono" style={{ textTransform: 'none', letterSpacing: 0 }}>limit {S.block28MaxH} h / 28 days</span>}>
        <div className="bars">{byB.map(c => (
          <div key={c.id} className="bar"><Link className="n" href={`/crew/?id=${c.id}`}>{c.name}</Link><div className="tr"><div className={`fl ${c.rank}`} style={{ width: `${st[c.id].blockMin / maxB * 100}%` }} /></div><div className="v">{HM(st[c.id].blockMin)}</div></div>))}</div>
      </Card>
      <Card title="Last roster update">
        {last ? (<>
          <div className="kv"><div>When</div><div className="mono">{new Date(last.at).toLocaleString()}</div><div>Type</div><div>{last.type === 'swap' ? 'Crew swap' : last.type === 'rollback' ? 'Rollback' : 'PDF import'}</div><div>Source</div><div>{last.source}</div><div>Summary</div><div>{last.summary || `${(last.changes || []).length} change(s)`}</div></div>
          {last.changes && last.changes.length > 0 && <ChangesTable list={last.changes.slice(0, 8)} />}
        </>) : (<><p className="muted">No update yet. The sample January roster is loaded.</p><Link className="btn pri" href="/import/">Import a roster PDF</Link></>)}
      </Card>
        </div>
    <Card title="Distribution of duties and flights" right={<span className="dim mono" style={{ textTransform: 'none', letterSpacing: 0 }}>vs rank average · amber = 20% above, blue = 20% below</span>} style={{ marginTop: 14 }}>
      <div className="scroll"><table className="t dist"><thead><tr><th>Pilot</th><th>Flights</th><th>Sectors</th><th>Block</th><th>SBY</th><th>Duty days</th><th>Days off</th></tr></thead><tbody>
        {['CP', 'FO'].map(rk => { const L = cs.filter(c => c.rank === rk && st[c.id].flightDuties + st[c.id].sby > 0), avg = k => L.reduce((a, c) => a + st[c.id][k], 0) / Math.max(1, L.length);
          const A = { flightDuties: avg('flightDuties'), sectors: avg('sectors'), blockMin: avg('blockMin'), sby: avg('sby'), dutyDays: avg('dutyDays'), daysOff: avg('daysOff') };
          const cell = (c, k, f = x => x) => { const v = st[c.id][k], r = A[k] ? v / A[k] : 1; return <td className="mono" style={{ color: r > 1.2 ? 'var(--amber)' : r < 0.8 ? 'var(--blu)' : undefined }}>{f(v)}</td>; };
          return [<tr key={rk + 'h'}><td colSpan={7} className="muted" style={{ fontWeight: 600 }}>{rk === 'CP' ? 'Captains' : 'First Officers'} · average {A.flightDuties.toFixed(1)} flights {R.blockMissing ? '' : `· ${HM(A.blockMin)} block`} · {A.sby.toFixed(1)} SBY</td></tr>,
            ...cs.filter(c => c.rank === rk).sort((a, b) => st[b.id].blockMin - st[a.id].blockMin).map(c => <tr key={c.id}><td><Link href={`/crew/?id=${c.id}`}>{c.name}</Link></td>{cell(c, 'flightDuties')}{cell(c, 'sectors')}{R.blockMissing ? <td className="dim">—</td> : cell(c, 'blockMin', HM)}{cell(c, 'sby')}{cell(c, 'dutyDays')}{cell(c, 'daysOff')}</tr>)];
        })}
      </tbody></table></div>
    </Card>
  </>);
}
