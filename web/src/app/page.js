'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { useApp } from '@/components/AppContext';
import { Kpi, AlertTable, ChangesTable, Card } from '@/components/ui';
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
  const byB = useMemo(() => [...cs].sort((a, b) => st[b.id].blockMin - st[a.id].blockMin), [cs, st]);
  const maxB = Math.max(1, ...cs.map(c => st[c.id].blockMin));
  const cov = useMemo(() => Array.from({ length: R.period.days }, (_, d) => {
    const o = { flt: 0, sby: 0, trn: 0, off: 0, oth: 0 };
    for (const c of cs) { const ci = cellInfo(c, d, S); if (['flt', 'dh', 'cont'].includes(ci.cls)) o.flt++; else if (ci.cls === 'sby') o.sby++; else if (ci.cls === 'sim' || ci.cls === 'gnd') o.trn++; else if (ci.cls === 'off' && ci.a) o.off++; else o.oth++; }
    return o;
  }), [cs, S, R.period.days]);
  const H = 140 / cs.length;
  return (<>
    <div className="grid k4">
      <Kpi v={cs.length} l="Pilots" s={`${cs.filter(c => c.rank === 'CP').length} Captains · ${cs.filter(c => c.rank === 'FO').length} First Officers`} />
      <Kpi v={HM(tot('blockMin'))} l="Block hours" s={`avg ${HM(tot('blockMin') / cs.length)} per pilot`} />
      <Kpi v={PAIRS.length} l="Flight duties" s={`${tot('sectors')} pilot-sectors`} />
      <Kpi v={cnt('VIOLATION')} l="Violations" s={`${cnt('AT LIMIT')} at limit · ${cnt('WARNING')} warnings`} alert={cnt('VIOLATION') > 0} href="/alerts/" />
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
      <Card title="Top alerts" right={<Link className="btn sm" href="/alerts/">All {EV.alerts.length}</Link>}><AlertTable list={EV.alerts.slice(0, 9)} compact /></Card>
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
  </>);
}
