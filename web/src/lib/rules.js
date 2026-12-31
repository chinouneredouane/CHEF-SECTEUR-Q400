/* FTL rules engine – pure functions, no DOM. Browser: window.FTL, Node: module.exports */
  const MIN = 6e4, HOUR = 36e5, DAY = 864e5;

  const DEFAULTS = {
    base: 'ALG',
    tzOffsetH: 1,             // ALG local = UTC+1, no DST
    reportMin: 75,            // report before first STD
    postMin: 30,              // release after last block-on
    dhPostMin: 0,             // release after a positioning arrival
    restBaseH: 12,            // minimum rest at home base
    restAwayH: 10,            // minimum rest away from base
    warnMarginMin: 30,        // "WARNING" when margin below this
    sbyIsDuty: true,          // standby counts as duty for rest and duty-day checks
    maxConsecDutyDays: 6,     // then 1 RLH; one more day allowed if followed by restAfterExtended RLH
    restAfterExtended: 2,
    lineSafetySectors: 8,     // line training: instructor confirms keeping the safety pilot after this many sectors
    noCallCodes: ['ROFF'],   // pilots on these days are never called (Captain or First Officer)
    minFridaysOff: 1,         // per roster period
    fdpBaseH: 13, fdpPerSectorMin: 30, fdpFreeSectors: 2, fdpMinH: 9,
    duty7MaxH: 60, duty28MaxH: 190, block28MaxH: 100,
    offCodes: ['RLH', 'ROFF', 'CONG', 'OFF', 'TEMP', 'CA', 'CM', 'INPV'],   // CA annual leave, CM sick leave, INPV unavailable   // TEMP = off, awaiting licence after qualification
    neutralCodes: ['AVLB', 'EOS'],  // neither duty nor day off (unknown meaning) – editable in Settings
    // training
    instructorIds: ['40771', '43088', '40509', '41947', '40542'],   // KADDECHE, TOUAZI, SOUCI, ZABI, DJEMLI
    instructorRole: 'TRI/TRE',
    flightMarks: { I: 'Instruction', C: 'Check', L: 'Line training', E: 'Examination' },
    simCodes: ['SIM', 'SIMI', 'SIMS', 'FFS', 'FTD'],
    trainingCodes: ['QT4', 'ESET', 'ED', 'PER4', 'DGR', 'CRM', 'TCAS', 'PBN', 'CARA', 'MELC', 'PCFM', 'SUR1', 'SUR9', 'TRG', 'CRS', 'GND', 'LPC', 'OPC', 'LC', 'QTB', 'UPST', 'HAMP', 'QMS', 'CNLF', 'DIAI', 'IMEL'],
    medicalCodes: ['VM', 'VMC'],
    otherIgnore: ['OWN']   // codes left out of the "other" training list
  };

  const t = s => Date.parse(s);
  const fmtHM = ms => { const s = Math.round(ms / MIN), sg = s < 0 ? '-' : ''; const a = Math.abs(s); return `${sg}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`; };
  const fmtZ = ms => new Date(ms).toISOString().slice(8, 16).replace('T', ' ') + 'Z';
  const sectors = a => (a.kind === 'FLT' && !a.dh ? Math.max(0, a.route.length - 1) : 0);

  function dutyOf(a, S) {
    if (!a.end) return null;
    const isF = a.kind === 'FLT';
    const rep = t(a.start) - (isF ? S.reportMin * MIN : 0);
    const off = t(a.end) + (isF ? (a.dh ? S.dhPostMin : S.postMin) * MIN : 0);
    const endLoc = isF ? a.route[a.route.length - 1] : S.base;
    return { a, rep, off, endLoc, label: isF ? a.flt + (a.dh ? ' DH' : '') : a.kind };
  }

  function evaluateCrew(c, roster, S) {
    const alerts = [];
    const t0 = t(roster.period.from + 'T00:00:00Z');
    const nDays = roster.period.days;
    const push = (rule, sev, day, msg, calc) => alerts.push({ crewId: c.id, name: c.name, rank: c.rank, rule, sev, day, msg, calc });
    const all = c.acts.map(a => dutyOf(a, S)).filter(Boolean).sort((x, y) => x.rep - y.rep);
    const duties = all.filter(d => S.sbyIsDuty || d.a.kind !== 'SBY');

    // 1. minimum rest
    for (let i = 1; i < duties.length; i++) {
      const p = duties[i - 1], n = duties[i];
      const away = p.endLoc !== S.base;
      const req = (away ? S.restAwayH : S.restBaseH) * HOUR;
      const rest = n.rep - p.off, margin = rest - req;
      if (margin < S.warnMarginMin * MIN) {
        const sev = margin < 0 ? 'VIOLATION' : margin === 0 ? 'AT LIMIT' : 'WARNING';
        push('Min rest', sev, Math.floor((p.off - t0) / DAY),
          `${fmtHM(rest)} rest ${away ? 'at ' + p.endLoc : 'at base'} (min ${fmtHM(req)})`,
          `${p.label} release ${fmtZ(p.off)} → ${n.label} report ${fmtZ(n.rep)} = ${fmtHM(rest)}`);
      }
    }
    // 2. FDP
    for (const d of all) {
      if (d.a.kind !== 'FLT' || d.a.dh) continue;
      const s = sectors(d.a);
      const lim = Math.max(S.fdpBaseH * HOUR - Math.max(0, s - S.fdpFreeSectors) * S.fdpPerSectorMin * MIN, S.fdpMinH * HOUR);
      const fdp = t(d.a.end) - d.rep;
      if (lim - fdp < S.warnMarginMin * MIN)
        push('Max FDP', fdp > lim ? 'VIOLATION' : 'WARNING', d.a.day, `FDP ${fmtHM(fdp)} for ${s} sectors (max ${fmtHM(lim)})`, `report ${fmtZ(d.rep)} → block-on ${fmtZ(t(d.a.end))}`);
    }
    // 3. cumulative duty / block (rolling windows inside the period)
    const rolling = (win, valFn) => {
      let best = { v: 0, d: 0 };
      for (let st = 0; st + win <= nDays; st++) {
        const ws = t0 + st * DAY, we = ws + win * DAY; let v = 0;
        for (const x of valFn) v += Math.max(0, Math.min(x.e, we) - Math.max(x.s, ws)) * (x.k || 1);
        if (v > best.v) best = { v, d: st };
      }
      return best;
    };
    const dutyIv = duties.map(d => ({ s: d.rep, e: d.off }));
    const blockIv = c.acts.filter(a => a.block && a.end).map(a => ({ s: t(a.start), e: t(a.end), k: a.block * MIN / (t(a.end) - t(a.start)) }));
    for (const [win, maxH, iv, rule] of [[7, S.duty7MaxH, dutyIv, 'Duty 7 days'], [28, S.duty28MaxH, dutyIv, 'Duty 28 days'], [28, S.block28MaxH, blockIv, 'Block 28 days']]) {
      if (win > nDays) continue;
      const b = rolling(win, iv), lim = maxH * HOUR;
      if (lim - b.v < 60 * MIN) push(rule, b.v > lim ? 'VIOLATION' : 'WARNING', b.d, `${fmtHM(b.v)} in ${win} days from day ${b.d + 1} (max ${maxH}:00)`, 'rolling window inside this roster only');
    }
    // 4. consecutive duty days (local calendar days)
    const tz = S.tzOffsetH * HOUR;
    const busy = new Array(nDays).fill(null);
    for (const d of duties) {
      const first = Math.floor((d.rep + tz - t0) / DAY);
      for (let x = first; x <= Math.floor((d.off - 1 + tz - t0) / DAY); x++) {
        if (x < 0 || x >= nDays) continue;
        // a duty landing after midnight does not turn the next day into a duty day when AIMS rosters that day as RLH / off
        if (x > first && S.offCodes.includes((c.codes[x] || '').split(' ')[0])) continue;
        busy[x] = busy[x] || d.label;
      }
    }
    c.codes.forEach((code, i) => {
      if (busy[i] || !code || code === '/' || code === '>') return;
      const k = code.split(' ')[0];
      if (S.offCodes.includes(k) || S.neutralCodes.includes(k)) return;
      if (!S.sbyIsDuty && k === 'SBY') return;
      busy[i] = k;
    });
    let run = [];
    // 6 duty days in a row (SBY and training included) must be followed by 1 RLH; 7 are allowed only if followed by 2 RLH; 8 or more never.
    const isRest = i => !busy[i] && S.offCodes.includes(((c.codes[i] || '').split(' ')[0]));
    const flush = () => {
      const n = run.length, max = S.maxConsecDutyDays, ext = max + 1, need = S.restAfterExtended || 2;
      if (n >= max) {
        const end = run[n - 1], calc = run.map(i => `${i + 1}:${busy[i]}`).join(' · ');
        const after = k => end + k < nDays ? (isRest(end + k) ? 'rest' : 'no') : 'unknown';
        const say = (sev, msg, fr) => { push('Consecutive duty days', sev, run[0], msg, calc); alerts[alerts.length - 1].fr = fr; };
        if (n > ext) say('VIOLATION', `${n} duty days in a row (max ${ext}, then ${need} RLH)`, `${n} jours de service consécutifs (maximum ${ext}, suivis de ${need} RLH)`);
        else if (n === ext) {
          const f = [...Array(need)].map((_, k) => after(k + 1));
          if (f.includes('no')) say('VIOLATION', `${n} duty days in a row not followed by ${need} RLH`, `${n} jours de service consécutifs non suivis de ${need} RLH`);
          // run ending with the month: nothing broken in this roster, so no alert
        } else if (after(1) === 'no') say('VIOLATION', `${n} duty days in a row not followed by an RLH`, `${n} jours de service consécutifs non suivis d'un RLH`);
      }
      run = [];
    };
    for (let i = 0; i < nDays; i++) { if (busy[i]) run.push(i); else flush(); }
    flush();
    // 5. Fridays off
    const fridays = [], fridaysOff = [];
    for (let i = 0; i < nDays; i++) {
      if (new Date(t0 + i * DAY).getUTCDay() !== 5) continue;
      fridays.push(i);
      if (!busy[i] && S.offCodes.includes((c.codes[i] || '').split(' ')[0])) fridaysOff.push(i);
    }
    if (fridaysOff.length < S.minFridaysOff) push('Friday off', 'VIOLATION', fridays[0] || 0, `${fridaysOff.length} Friday off (min ${S.minFridaysOff})`, fridays.map(i => `${i + 1}:${c.codes[i] || '-'}`).join(' · '));

    const blockMin = c.acts.reduce((s, a) => s + (a.block || 0), 0);
    const dutyMs = duties.reduce((s, d) => s + (d.off - d.rep), 0);
    const flights = all.filter(d => d.a.kind === 'FLT');
    const stats = {
      blockMin, dutyMin: Math.round(dutyMs / MIN),
      flightDuties: flights.length, sectors: flights.reduce((s, d) => s + sectors(d.a), 0),
      dh: flights.filter(d => d.a.dh).length,
      sby: c.acts.filter(a => a.kind === 'SBY').length,
      sim: c.acts.filter(a => a.kind === 'SIM' || a.kind === 'SIMI').length,
      daysOff: c.codes.filter(x => S.offCodes.includes((x || '').split(' ')[0])).length,
      dutyDays: busy.filter(Boolean).length,
      fridays: fridays.length, fridaysOff: fridaysOff.map(i => i + 1),
      openEnd: c.acts.some(a => !a.end),
      busy
    };
    return { alerts, stats };
  }

  function evaluate(roster, settings) {
    const S = Object.assign({}, DEFAULTS, settings || {});
    const out = { alerts: [], stats: {} };
    for (const c of roster.crews) {
      const r = evaluateCrew(c, roster, S);
      out.alerts.push(...r.alerts); out.stats[c.id] = r.stats;
    }
    const order = { VIOLATION: 0, 'AT LIMIT': 1, WARNING: 2 };
    out.alerts.sort((a, b) => order[a.sev] - order[b.sev] || a.day - b.day);
    return out;
  }

  /* Flights flown together: key = flight number + STD */
  function pairings(roster) {
    const map = new Map();
    for (const c of roster.crews) for (const a of c.acts) {
      if (a.kind !== 'FLT') continue;
      const k = a.flt + '|' + a.start;
      if (!map.has(k)) map.set(k, { key: k, flt: a.flt, start: a.start, end: a.end, day: a.day, route: a.route, block: a.block, crew: [] });
      const p = map.get(k);
      if (!a.dh && a.route.length > p.route.length) p.route = a.route;
      p.crew.push({ id: c.id, name: c.name, rank: c.rank, dh: a.dh, own: a.own });
    }
    return [...map.values()].sort((x, y) => t(x.start) - t(y.start));
  }

  const daySig = (c, d) => {
    const acts = c.acts.filter(a => a.day === d).map(a => `${a.flt || a.kind} ${a.start.slice(11, 16)}-${a.end ? a.end.slice(11, 16) : '…'}${a.dh ? ' DH' : ''}`);
    return acts.length ? acts.join(' + ') : (c.codes[d] === '>' ? '(continues)' : c.codes[d] || '—');
  };

  /* Changes between two rosters for the same period (by crew id and day) */
  function diff(oldR, newR) {
    const changes = [];
    if (!oldR) return changes;
    const om = new Map(oldR.crews.map(c => [c.id, c]));
    const sameStart = oldR.period.from === newR.period.from;
    for (const c of newR.crews) {
      const o = om.get(c.id);
      if (!o) { changes.push({ id: c.id, name: c.name, day: null, before: '—', after: 'added to roster' }); continue; }
      if (!sameStart) continue;
      for (let d = 0; d < newR.period.days; d++) {
        const a = daySig(o, d), b = daySig(c, d);
        if (a !== b) changes.push({ id: c.id, name: c.name, day: d, before: a, after: b });
      }
    }
    for (const o of oldR.crews) if (!newR.crews.some(c => c.id === o.id)) changes.push({ id: o.id, name: o.name, day: null, before: 'on roster', after: 'removed' });
    return changes;
  }

  /* Swap (permutation) of days d1..d2 between crew A and B. Expands the range so a
     duty crossing midnight is never cut. Returns { roster, from, to } or throws. */
  /* Where each pilot is: a flight must depart from the station where the previous flight ended.
     Returns the list of breaks (day, expected station, departure station). */
  function continuity(c, base) {
    const out = []; let loc = base;
    for (const a of [...c.acts].sort((x, y) => t(x.start) - t(y.start))) {
      if (a.kind !== 'FLT' || !a.route.length) continue;
      if (a.route[0] !== loc) out.push({ day: a.day, flt: a.flt, at: loc, dep: a.route[0] });
      loc = a.route[a.route.length - 1];
    }
    return out;
  }

  /* Swap (permutation) of days d1..d2 between crew A and B. The range is extended so that a duty
     crossing midnight is never cut and, by default, so that whole rotations (night-stops away from
     base) are exchanged. Returns { roster, from, to, breaks } or throws. */
  function swap(roster, idA, idB, d1, d2, opts) {
    const o = Object.assign({ base: 'ALG', wholeRotation: true }, opts || {});
    const R = JSON.parse(JSON.stringify(roster));
    const A = R.crews.find(c => c.id === idA), B = R.crews.find(c => c.id === idB);
    if (!A || !B) throw new Error('Crew not found');
    if (A.id === B.id) throw new Error('Choose two different crew members');
    if (A.rank !== B.rank) throw new Error(`Rank mismatch: a ${A.rank === 'CP' ? 'Captain' : 'First Officer'} cannot swap with a ${B.rank === 'CP' ? 'Captain' : 'First Officer'}`);
    if (A.type !== B.type) throw new Error(`Type mismatch: ${A.type} vs ${B.type}`);
    let lo = Math.min(d1, d2), hi = Math.max(d1, d2), changed = true;
    const flightsIn = c => c.acts.filter(a => a.kind === 'FLT' && a.day >= lo && a.day <= hi).sort((x, y) => t(x.start) - t(y.start));
    while (changed) {
      changed = false;
      for (const c of [A, B]) {
        for (const a of c.acts) {
          const sd = a.spanDays || [a.day];
          const s0 = Math.min(...sd), e0 = Math.max(...sd);
          if (e0 >= lo && s0 <= hi && (s0 < lo || e0 > hi)) { lo = Math.min(lo, s0); hi = Math.max(hi, e0); changed = true; }
        }
        if (o.wholeRotation) {
          const f = flightsIn(c);
          if (f.length && f[0].route[0] !== o.base && lo > 0) { lo--; changed = true; }
          if (f.length && f[f.length - 1].route[f[f.length - 1].route.length - 1] !== o.base && hi < roster.period.days - 1) { hi++; changed = true; }
        }
      }
    }
    const before = { A: continuity(A, o.base).length, B: continuity(B, o.base).length };
    const inR = a => a.day >= lo && a.day <= hi;
    const aIn = A.acts.filter(inR), bIn = B.acts.filter(inR);
    A.acts = A.acts.filter(a => !inR(a)).concat(bIn).sort((x, y) => t(x.start) - t(y.start));
    B.acts = B.acts.filter(a => !inR(a)).concat(aIn).sort((x, y) => t(x.start) - t(y.start));
    for (let d = lo; d <= hi; d++) { const tmp = A.codes[d]; A.codes[d] = B.codes[d]; B.codes[d] = tmp; }
    const breaks = [];
    for (const [c, n0] of [[A, before.A], [B, before.B]]) { const br = continuity(c, o.base); if (br.length > n0) br.filter(x => x.day >= lo - 1 && x.day <= hi + 1).forEach(x => breaks.push({ ...x, id: c.id, name: c.name })); }
    return { roster: R, from: lo, to: hi, breaks };
  }

  /* Simulator sessions: pilots in the simulator at the same time on the same day form one session.
     Normal session = 1 instructor (code ending in I, e.g. SIMI) + 2 trainees
     (Captain + First Officer, two Captains or two First Officers). */
  function simSessions(roster, settings) {
    const S = Object.assign({}, DEFAULTS, settings || {});
    const items = [];
    for (const c of roster.crews) for (const a of c.acts) {
      if (!S.simCodes.includes(a.kind) || !a.end) continue;
      items.push({ c, a, s: t(a.start), e: t(a.end), instr: /I$/.test(a.kind) });
    }
    items.sort((x, y) => x.s - y.s || x.e - y.e);
    const sessions = [];
    for (const it of items) {
      // same session if it starts at the same time, or overlaps by more than half of the shorter slot
      const g = sessions.find(ss => ss.day === it.a.day && (ss.s === it.s || (Math.min(ss.e, it.e) - Math.max(ss.s, it.s)) > 0.5 * Math.min(ss.e - ss.s, it.e - it.s)));
      if (g) { g.items.push(it); g.s = Math.min(g.s, it.s); g.e = Math.max(g.e, it.e); }
      else sessions.push({ day: it.a.day, s: it.s, e: it.e, items: [it] });
    }
    return sessions.map((ss, i) => {
      const P = x => ({ id: x.c.id, name: x.c.name, rank: x.c.rank, code: x.a.kind, start: x.a.start, end: x.a.end });
      const instructors = ss.items.filter(x => x.instr).map(P), trainees = ss.items.filter(x => !x.instr).map(P);
      const cp = trainees.filter(x => x.rank === 'CP').length, fo = trainees.filter(x => x.rank === 'FO').length;
      const crewType = trainees.length === 2 ? (cp === 1 ? 'Captain + First Officer' : cp === 2 ? 'Two Captains' : 'Two First Officers') : trainees.length === 1 ? (cp ? 'One Captain' : 'One First Officer') : trainees.length ? `${trainees.length} trainees` : '—';
      const issues = [];
      if (!instructors.length) issues.push('No instructor in the roster');
      if (instructors.length > 1) issues.push(instructors.length === 2 ? 'Two instructors' : `${instructors.length} instructors`);
      if (!trainees.length) issues.push('No trainee in the roster');
      else if (trainees.length === 1) issues.push('Only one trainee');
      else if (trainees.length > 2) issues.push(`${trainees.length} trainees`);
      return { id: i + 1, day: ss.day, start: new Date(ss.s).toISOString(), end: new Date(ss.e).toISOString(), instructors, trainees, crewType, complete: !issues.length, issues };
    });
  }

  /* Training events: marked flights (I/C/L/E: upper case = instructor/examiner, lower case = trainee),
     simulator sessions, ground training codes and any other non-flying code. */
  function training(roster, settings) {
    const S = Object.assign({}, DEFAULTS, settings || {});
    const instr = new Set(S.instructorIds);
    const P = pairings(roster), pidx = new Map(P.map(p => [p.key, p]));
    const crewById = new Map(roster.crews.map(c => [c.id, c]));
    const ev = [];
    const sess = simSessions(roster, S), sessOf = new Map();
    sess.forEach(ss => [...ss.instructors, ...ss.trainees].forEach(x => sessOf.set(x.id + '|' + x.start, ss)));
    for (const c of roster.crews) {
      for (const a of c.acts) {
        if (a.kind === 'FLT' && a.mark) {
          const up = a.mark === a.mark.toUpperCase();
          const label = S.flightMarks[a.mark.toUpperCase()] || ('Mark ' + a.mark);
          const p = pidx.get(a.flt + '|' + a.start);
          const others = p ? p.crew.filter(x => x.id !== c.id && !x.dh) : [];
          const partnerMarks = others.map(x => { const oc = crewById.get(x.id); const oa = oc && oc.acts.find(y => y.flt === a.flt && y.start === a.start); return { id: x.id, name: x.name, rank: x.rank, mark: oa ? oa.mark : null }; });
          ev.push({ crewId: c.id, name: c.name, rank: c.rank, day: a.day, cat: 'Flight', type: label, code: a.flt + ' ' + a.mark, start: a.start, end: a.end, route: a.route,
            role: up ? 'Instructor / examiner' : 'Trainee', partners: partnerMarks });
        } else if (S.simCodes.includes(a.kind)) {
          const isI = /I$/.test(a.kind);
          const ss = sessOf.get(c.id + '|' + a.start);
          const partners = ss ? [...ss.instructors, ...ss.trainees].filter(x => x.id !== c.id).map(x => ({ id: x.id, name: x.name, rank: x.rank, mark: /I$/.test(x.code) ? 'TRI' : '' })) : [];
          ev.push({ crewId: c.id, name: c.name, rank: c.rank, day: a.day, cat: 'Simulator', type: isI ? 'Simulator – instructor' : 'Simulator session', code: a.kind, start: a.start, end: a.end, route: [],
            role: isI ? 'Instructor / examiner' : 'Trainee', partners, session: ss ? ss.id : null });
        }
      }
      c.codes.forEach((code, d) => {
        const k = (code || '').split(' ')[0];
        if (!k || k === '/' || k === '>' || /^\d{4}$/.test(k) || S.simCodes.includes(k) || k === 'SBY') return;
        if (S.offCodes.includes(k) || S.neutralCodes.includes(k) || S.otherIgnore.includes(k)) return;
        const cat = S.trainingCodes.includes(k) ? 'Ground training' : S.medicalCodes.includes(k) ? 'Medical' : 'Other code';
        ev.push({ crewId: c.id, name: c.name, rank: c.rank, day: d, cat, type: k, code: k, start: null, end: null, route: [], role: instr.has(c.id) && cat === 'Ground training' ? 'Instructor or attendee' : 'Attendee', partners: [] });
      });
    }
    ev.sort((x, y) => x.day - y.day || x.name.localeCompare(y.name));
    return ev;
  }

  /* Join the previous month in front of the current one so that rest, consecutive days and
     rolling limits are checked across the month change. Returns null if not contiguous. */
  function combine(prev, cur) {
    const p0 = t(prev.period.from + 'T00:00:00Z'), c0 = t(cur.period.from + 'T00:00:00Z');
    if (p0 + prev.period.days * DAY !== c0) return null;
    const off = prev.period.days;
    const ids = [...new Set([...prev.crews.map(c => c.id), ...cur.crews.map(c => c.id)])];
    const crews = ids.map(id => {
      const a = prev.crews.find(c => c.id === id), b = cur.crews.find(c => c.id === id);
      const base = b || a;
      const acts = (a ? JSON.parse(JSON.stringify(a.acts)) : []);
      if (a && b && b.carryIn) {   // duty started on the last day(s) of the previous month
        const open = acts.filter(x => !x.end).pop();
        if (open) { open.end = b.carryIn.end; open.route = open.route.concat(b.carryIn.route.slice(open.route[open.route.length - 1] === b.carryIn.route[0] ? 1 : 0)); open.block += b.carryIn.block || 0; open.spanDays = [...(open.spanDays || [open.day]), off]; }
      }
      const shifted = b ? b.acts.map(x => ({ ...x, day: x.day + off, spanDays: (x.spanDays || [x.day]).map(y => y + off) })) : [];
      return { ...base, codes: [...(a ? a.codes : Array(off).fill('')), ...(b ? b.codes : Array(cur.period.days).fill(''))], acts: acts.concat(shifted) };
    });
    return { ...cur, period: { from: prev.period.from, to: cur.period.to, days: off + cur.period.days }, crews };
  }

  /* Evaluate a month with the previous month as history (if available).
     Alerts are reported on the current month's days; statistics are for the current month only. */
  function evaluateWithHistory(cur, prev, settings) {
    const own = evaluate(cur, settings);
    const comb = prev ? combine(prev, cur) : null;
    if (!comb) return { ...own, history: null };
    const all = evaluate(comb, settings), off = prev.period.days;
    const WIN = { 'Duty 7 days': 7, 'Duty 28 days': 28, 'Block 28 days': 28 };
    const ids = new Set(cur.crews.map(c => c.id));
    const alerts = [];
    for (const a of all.alerts) {
      if (!ids.has(a.crewId) || a.rule === 'Friday off') continue;
      let keep;
      if (WIN[a.rule]) keep = a.day + WIN[a.rule] > off;
      else if (a.rule === 'Consecutive duty days') { const n = +((a.msg.match(/^(\d+)/) || [0, 1])[1]); keep = a.day + n - 1 >= off; }
      else if (a.rule === 'Min rest') keep = a.day >= off - 1;
      else keep = a.day >= off;
      if (keep) alerts.push({ ...a, day: Math.max(0, a.day - off), cross: a.day < off });
    }
    alerts.push(...own.alerts.filter(a => a.rule === 'Friday off'));
    const order = { VIOLATION: 0, 'AT LIMIT': 1, WARNING: 2 };
    alerts.sort((x, y) => order[x.sev] - order[y.sev] || x.day - y.day);
    return { alerts, stats: own.stats, history: prev.period.from.slice(0, 7) };
  }

  export const FTL = { DEFAULTS, combine, evaluateWithHistory, simSessions, training, evaluate, pairings, diff, swap, continuity, daySig, fmtHM, sectors };
  export default FTL;
