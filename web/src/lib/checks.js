/* Reader checks run on every PDF before it replaces the stored roster.
   level: 'error' (should not be loaded without a second look), 'warn' (check it), 'ok' (verified). */
const TIMED = ['SBY', 'SIM', 'SIMI', 'DA', 'DEP', 'RDV'];
const FLT = /^\d{4}[A-Z]?$/;

export function checkRoster(nr, cur, S) {
  const out = [], add = (level, text) => out.push({ level, text });
  const known = new Set(['', '>', '/', ...TIMED, ...S.offCodes, ...S.neutralCodes, ...S.trainingCodes, ...S.simCodes, ...S.medicalCodes, ...S.otherIgnore]);

  // 1. layout and time basis the reader recognised
  add('ok', `${nr.layout === 'daily' ? 'Daily update' : 'Monthly programme'} · times printed in ${nr.timesBasis === 'LOCAL' ? 'local time (converted to UTC)' : nr.timesBasis === 'UTC' ? 'UTC' : 'unknown basis (read as UTC)'}${nr.timesAreDuty ? ' · report/release times' : ' · departure/arrival times'}`);
  if (nr.timesBasis === 'UTC?') add('warn', 'The PDF does not say whether times are UTC or local: they are read as UTC.');

  // 2. every day of every pilot must be understood
  const unclear = [], unknown = {};
  for (const c of nr.crews) {
    if (c.codes.length !== nr.period.days) unclear.push(`${c.name}: ${c.codes.length} days read instead of ${nr.period.days}`);
    c.codes.forEach((code, d) => {
      if (/\d{1,2}:\d{2}/.test(code) || /\s/.test(code)) unclear.push(`${c.name} day ${d + 1}: "${code}"`);
      else { const k = code.split(' ')[0]; if (!FLT.test(k) && !known.has(k)) (unknown[k] = unknown[k] || []).push(`${c.name.split(',')[0]} ${d + 1}`); }
    });
    c.acts.forEach((a, i) => { if (a.kind === 'FLT' && !a.end && a.day < nr.period.days - 1) unclear.push(`${c.name} day ${a.day + 1}: flight ${a.flt} has no end time`); });
  }
  if (unclear.length) add('warn', `${unclear.length} day(s) not fully understood — check them in AIMS: ${unclear.slice(0, 6).join(' · ')}${unclear.length > 6 ? ' …' : ''}`);
  else add('ok', `All ${nr.crews.length * nr.period.days} pilot-days read`);
  const uk = Object.keys(unknown);
  if (uk.length) add('warn', `Codes the app does not know (counted as duty days; add them in Settings if they are days off or training): ${uk.map(k => `${k} (${unknown[k].length}×)`).join(', ')}`);

  // 3. block totals printed by AIMS
  if (nr.blockMissing) add('warn', 'No flight hours in this PDF (duty times only): block hours are not shown.');
  else {
    const bad = nr.crews.filter(c => { const [h, m] = c.aimsBlock.split(':').map(Number); return c.acts.reduce((s, a) => s + a.block, 0) !== h * 60 + m; });
    add(bad.length ? 'error' : 'ok', bad.length ? `Block total differs from AIMS for ${bad.map(c => c.name).join(', ')}` : 'Block totals match AIMS for every pilot');
  }

  // 4. against the roster loaded now
  if (cur) {
    const same = cur.period.from === nr.period.from;
    if (!same) add('ok', `New period: ${nr.period.from} → ${nr.period.to} replaces ${cur.period.from} → ${cur.period.to}`);
    if (same && cur.issuedAt && nr.issuedAt && nr.issuedAt < cur.issuedAt) add('error', `This PDF was printed on ${nr.issued}, before the one loaded now (${cur.issued}). Loading it would go back to an older version.`);
    else if (same && cur.issuedAt && nr.issuedAt === cur.issuedAt) add('warn', `Same print as the roster loaded now (${nr.issued}).`);
    const ids = new Set(nr.crews.map(c => c.id)), old = new Set(cur.crews.map(c => c.id));
    const gone = cur.crews.filter(c => !ids.has(c.id)), added = nr.crews.filter(c => !old.has(c.id));
    if (same && (gone.length || added.length)) add(gone.length > 2 ? 'error' : 'warn', `${gone.length ? `Missing from this PDF: ${gone.map(c => c.name).join(', ')}. ` : ''}${added.length ? `New in this PDF: ${added.map(c => c.name).join(', ')}.` : ''}`);
  }
  return out;
}
