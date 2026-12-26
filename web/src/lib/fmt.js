/* Formatting helpers bound to a roster period */
export const DAY = 864e5;
export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const RANK = { CP: 'Captain', FO: 'First Officer' };
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';
export const HM = m => `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`;
export const hhmm = iso => (iso ? iso.slice(11, 16) : '…');
export const shortName = n => { const p = n.replace(',', '').split(/\s+/); return p[0] + (p[1] ? ' ' + p[1][0] + '.' : ''); };

export function makeFmt(R, S) {
  const t0 = R ? Date.parse(R.period.from + 'T00:00:00Z') : 0;
  const dateOf = d => new Date(t0 + d * DAY);
  const fmtDate = d => { const x = dateOf(d); return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}`; };
  return {
    t0, dateOf, fmtDate,
    wd: d => WD[dateOf(d).getUTCDay()],
    isFri: d => dateOf(d).getUTCDay() === 5,
    dayIdx: iso => Math.floor((Date.parse(iso) - t0) / DAY),
    lt: iso => (iso ? new Date(Date.parse(iso) + (S?.tzOffsetH ?? 1) * 36e5).toISOString().slice(11, 16) : '…')
  };
}

/* What to show in one roster cell */
export function cellInfo(c, d, S) {
  const acts = c.acts.filter(a => a.day === d);
  const code = c.codes[d] || '';
  const dayOfIso = iso => (iso ? new Date(iso).getUTCDate() : null);
  if (acts.length) {
    const a = acts[0];
    if (a.kind === 'FLT') return { cls: a.dh ? 'dh' : 'flt', a: a.flt + (a.dh ? ' DH' : ''), b: `${hhmm(a.start)}–${a.end && dayOfIso(a.end) === dayOfIso(a.start) ? hhmm(a.end) : '→'}`, acts };
    if (a.kind === 'SBY') return { cls: 'sby', a: 'SBY', b: `${hhmm(a.start)}–${hhmm(a.end)}`, acts };
    return { cls: 'sim', a: a.kind, b: `${hhmm(a.start)}–${hhmm(a.end)}`, acts };
  }
  if (code === '>' && d === 0 && c.carryIn && !c.acts.some(a => (a.spanDays || []).includes(0) && a.day !== 0)) return { cls: 'cont', a: '↳ ' + c.carryIn.route[c.carryIn.route.length - 1], b: hhmm(c.carryIn.end), acts: [] };
  if (code === '>') { const p = c.acts.find(a => (a.spanDays || []).includes(d) && a.day !== d); return { cls: 'cont', a: '↳ ' + (p ? p.route[p.route.length - 1] : ''), b: p && p.end ? hhmm(p.end) : '', acts: [] }; }
  if (code === '/') return { cls: 'off', a: '·', b: '', acts: [] };
  const k = code.split(' ')[0];
  if (!k) return { cls: 'off', a: '', b: '', acts: [] };
  if (S.offCodes.includes(k)) return { cls: 'off', a: k, b: '', acts: [] };
  if (S.neutralCodes.includes(k)) return { cls: 'neu', a: k, b: '', acts: [] };
  return { cls: 'gnd', a: k, b: '', acts: [] };
}
export const worstSev = list => (!list ? null : list.some(a => a.sev === 'VIOLATION') ? 'VIOLATION' : list.some(a => a.sev === 'AT LIMIT') ? 'LIMIT' : 'WARNING');
export const CLS_COLOR = { flt: 'var(--flt)', dh: '#8fcff0', sby: 'var(--sby)', sim: 'var(--sim)', gnd: 'var(--gnd)', cont: 'var(--muted)', off: 'var(--dim)', neu: 'var(--muted)' };
