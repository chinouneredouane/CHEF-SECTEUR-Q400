/* Q400 Crew Ops – UI */
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const HM = m => `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`;
  const DAY = 864e5;
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  let R, S, EV, PAIRS, PAIRIDX, ALIDX, TRN = [], SIMS = [];

  function recompute() {
    R = Store.roster(); S = Store.settings();
    if (!R) return;
    EV = FTL.evaluate(R, S);
    PAIRS = FTL.pairings(R);
    PAIRIDX = new Map(PAIRS.map(p => [p.key, p]));
    TRN = FTL.training(R, S);
    SIMS = FTL.simSessions(R, S);
    ALIDX = {};
    for (const a of EV.alerts) { (ALIDX[a.crewId] = ALIDX[a.crewId] || {}); (ALIDX[a.crewId][a.day] = ALIDX[a.crewId][a.day] || []).push(a); }
    const v = EV.alerts.filter(a => a.sev === 'VIOLATION').length;
    const n = $('#navAlerts'); if (n) { n.textContent = v; n.style.display = v ? '' : 'none'; }
    const pend = Store.swaps().filter(s => s.status === 'pending').length;
    const ns = $('#navSwaps'); if (ns) { ns.textContent = pend; ns.style.display = pend ? '' : 'none'; ns.style.background = 'var(--yel-d)'; ns.style.color = 'var(--yel)'; }
    setupSearch();
    $('#meta').textContent = `${fmtDate(0)} – ${fmtDate(R.period.days - 1)} · ${R.crews.length} pilots · ${R.source}`;
  }

  /* ---------- time helpers ---------- */
  const t0 = () => Date.parse(R.period.from + 'T00:00:00Z');
  const dateOf = d => new Date(t0() + d * DAY);
  const fmtDate = d => { const x = dateOf(d); return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}`; };
  const isFri = d => dateOf(d).getUTCDay() === 5;
  const hhmm = iso => iso ? iso.slice(11, 16) : '…';
  const lt = iso => { if (!iso) return '…'; const x = new Date(Date.parse(iso) + S.tzOffsetH * 36e5); return x.toISOString().slice(11, 16); };
  const dayIdx = iso => Math.floor((Date.parse(iso) - t0()) / DAY);
  const crew = id => R.crews.find(c => c.id === id);
  const RANK = { CP: 'Captain', FO: 'First Officer' };
  const isInstr = id => (S.instructorIds || []).includes(id);
  const rankPill = (rank, id) => `<span class="pill ${rank}">${RANK[rank] || esc(rank)}</span>${id && isInstr(id) ? `<span class="pill tri">${esc(S.instructorRole)}</span>` : ''}`;
  const shortName = n => { const p = n.replace(',', '').split(/\s+/); return p[0] + (p[1] ? ' ' + p[1][0] + '.' : ''); };

  function ask(msg, okLabel = 'Confirm') {
    return new Promise(res => {
      const m = document.createElement('div');
      m.className = 'modal';
      m.innerHTML = `<div class="box"><p style="white-space:pre-line;margin:0 0 16px">${esc(msg)}</p><div class="row" style="justify-content:flex-end"><button class="btn" data-v="0">Cancel</button><button class="btn pri" data-v="1">${esc(okLabel)}</button></div></div>`;
      m.onclick = e => { const v = e.target.dataset && e.target.dataset.v; if (v != null || e.target === m) { m.remove(); res(v === '1'); } };
      document.body.appendChild(m); m.querySelector('[data-v="1"]').focus();
    });
  }
  function toast(msg) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg; document.body.appendChild(el); setTimeout(() => el.remove(), 2800); }

  function cellInfo(c, d) {
    const acts = c.acts.filter(a => a.day === d);
    const code = c.codes[d] || '';
    if (acts.length) {
      const a = acts[0];
      if (a.kind === 'FLT') return { cls: a.dh ? 'dh' : 'flt', a: a.flt + (a.dh ? ' DH' : ''), b: `${hhmm(a.start)}–${a.end && dayIdx(a.end) === d ? hhmm(a.end) : '→'}`, acts };
      if (a.kind === 'SBY') return { cls: 'sby', a: 'SBY', b: `${hhmm(a.start)}–${hhmm(a.end)}`, acts };
      return { cls: 'sim', a: a.kind, b: `${hhmm(a.start)}–${hhmm(a.end)}`, acts };
    }
    if (code === '>') { const p = c.acts.find(a => (a.spanDays || []).includes(d) && a.day !== d); return { cls: 'cont', a: '↳ ' + (p ? p.route[p.route.length - 1] : ''), b: p && p.end ? hhmm(p.end) : '', acts: [] }; }
    if (code === '/') return { cls: 'off', a: '·', b: '', acts: [] };
    const k = code.split(' ')[0];
    if (!k) return { cls: 'off', a: '', b: '', acts: [] };
    if (S.offCodes.includes(k)) return { cls: 'off', a: k, b: '', acts: [] };
    if (S.neutralCodes.includes(k)) return { cls: 'neu', a: k, b: '', acts: [] };
    return { cls: 'gnd', a: k, b: '', acts: [] };
  }
  const worstSev = list => !list ? null : list.some(a => a.sev === 'VIOLATION') ? 'VIOLATION' : list.some(a => a.sev === 'AT LIMIT') ? 'LIMIT' : 'WARNING';

  /* ---------- router ---------- */
  const routes = { dashboard: viewDashboard, roster: viewRoster, crew: viewCrew, pairings: viewPairings, alerts: viewAlerts, training: viewTraining, audit: viewAudit, swaps: viewSwaps, import: viewImport, settings: viewSettings };
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '') || 'dashboard';
    const [path, q] = h.split('?'); const [name, arg] = path.split('/');
    const params = Object.fromEntries(new URLSearchParams(q || ''));
    return { name, arg, params };
  }
  function render() {
    closeDrawer();
    const { name, arg, params } = parseHash();
    document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.r === name));
    if (!R && name !== 'import' && name !== 'settings') { location.hash = '#/import'; return; }
    (routes[name] || viewDashboard)(arg, params);
    window.scrollTo(0, 0);
  }
  const setView = (title, html) => { $('#title').textContent = title; $('#view').innerHTML = html; };

  /* ---------- DASHBOARD ---------- */
  function viewDashboard() {
    const st = EV.stats, cs = R.crews;
    const tot = k => cs.reduce((s, c) => s + st[c.id][k], 0);
    const cnt = sev => EV.alerts.filter(a => a.sev === sev).length;
    const pend = Store.swaps().filter(s => s.status === 'pending').length;
    const last = Store.history()[0];
    const maxB = Math.max(...cs.map(c => st[c.id].blockMin), 1);
    const byB = [...cs].sort((a, b) => st[b.id].blockMin - st[a.id].blockMin);
    // coverage per day
    const cov = [];
    for (let d = 0; d < R.period.days; d++) {
      const o = { flt: 0, sby: 0, trn: 0, off: 0, oth: 0 };
      for (const c of cs) {
        const ci = cellInfo(c, d);
        if (ci.cls === 'flt' || ci.cls === 'dh' || ci.cls === 'cont') o.flt++; else if (ci.cls === 'sby') o.sby++; else if (ci.cls === 'sim' || ci.cls === 'gnd') o.trn++; else if (ci.cls === 'off' && ci.a) o.off++; else o.oth++;
      }
      cov.push(o);
    }
    const H = 140 / cs.length;
    const col = { flt: 'var(--flt)', sby: 'var(--sby)', trn: 'var(--gnd)', off: 'var(--off)', oth: 'var(--line2)' };
    setView('Dashboard', `
      <div class="grid k4">
        ${kpi(cs.length, 'Pilots', `${cs.filter(c => c.rank === 'CP').length} Captains · ${cs.filter(c => c.rank === 'FO').length} First Officers`)}
        ${kpi(HM(tot('blockMin')), 'Block hours', `avg ${HM(tot('blockMin') / cs.length)} per pilot`)}
        ${kpi(PAIRS.length, 'Flight duties', `${tot('sectors')} pilot-sectors`)}
        ${kpi(cnt('VIOLATION'), 'Violations', `${cnt('AT LIMIT')} at limit · ${cnt('WARNING')} warnings`, cnt('VIOLATION') ? 'alert' : '', '#/alerts')}
        ${kpi(TRN.length, 'Training events', `${SIMS.length} SIM sessions · ${TRN.filter(e => e.cat === 'Flight' && e.role !== 'Trainee').length} check flights`, '', '#/training')}
        ${kpi(pend, 'Swap requests', 'pending approval', '', '#/swaps')}
      </div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><h3>Daily crew coverage<span class="sp"></span><span class="dim mono" style="text-transform:none;letter-spacing:0">click a day</span></h3>
          <div class="cov">${cov.map((o, d) => `<div class="c" title="${fmtDate(d)}: ${o.flt} flying, ${o.sby} standby, ${o.trn} training/ground, ${o.off} off" data-day="${d}">${['flt', 'sby', 'trn', 'off', 'oth'].map(k => `<span style="height:${o[k] * H}px;background:${col[k]}"></span>`).join('')}</div>`).join('')}</div>
          <div class="covx">${cov.map((_, d) => `<div class="${isFri(d) ? 'fri' : ''}">${d + 1}</div>`).join('')}</div>
          <div class="legend"><span><i style="background:var(--flt)"></i>Flying / positioning</span><span><i style="background:var(--sby)"></i>Standby</span><span><i style="background:var(--gnd)"></i>SIM / ground</span><span><i style="background:var(--off)"></i>Off</span><span><i style="background:var(--line2)"></i>Other</span><span style="color:var(--amber)">Fridays in amber</span></div>
        </div>
        <div class="card"><h3>Top alerts<span class="sp"></span><a class="btn sm" href="#/alerts">All ${EV.alerts.length}</a></h3>
          ${alertTable(EV.alerts.slice(0, 9), true)}
        </div>
      </div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><h3>Block hours per pilot<span class="sp"></span><span class="dim mono" style="text-transform:none;letter-spacing:0">limit ${S.block28MaxH} h / 28 days</span></h3>
          <div class="bars">${byB.map(c => `<div class="bar"><a class="n" href="#/crew/${c.id}">${esc(c.name)}</a><div class="tr"><div class="fl ${c.rank}" style="width:${st[c.id].blockMin / maxB * 100}%"></div></div><div class="v">${HM(st[c.id].blockMin)}</div></div>`).join('')}</div>
        </div>
        <div class="card"><h3>Last roster update</h3>
          ${last ? `<div class="kv"><div>When</div><div class="mono">${new Date(last.at).toLocaleString()}</div><div>Type</div><div>${esc(last.type === 'swap' ? 'Crew swap' : 'PDF import')}</div><div>Source</div><div>${esc(last.source || '')}</div><div>Changes</div><div>${last.changes ? last.changes.length : 0}</div></div>
          ${changesTable((last.changes || []).slice(0, 8))}` : `<p class="muted">No update yet. The sample January roster is loaded.</p><a class="btn pri" href="#/import">Import a roster PDF</a>`}
        </div>
      </div>`);
    document.querySelectorAll('.cov .c').forEach(el => el.onclick = () => { location.hash = '#/pairings?d=' + el.dataset.day; });
  }
  const kpi = (v, l, s, cls = '', href) => `<${href ? `a href="${href}" style="text-decoration:none"` : 'div'} class="card kpi ${cls}"><div class="v">${esc(v)}</div><div class="l">${esc(l)}</div><div class="s">${esc(s)}</div></${href ? 'a' : 'div'}>`;

  function alertTable(list, compact) {
    if (!list.length) return '<div class="empty">No alerts. Roster is within limits.</div>';
    return `<div class="scroll"><table class="t"><thead><tr><th>Severity</th>${compact ? '' : '<th>Rank</th>'}<th>Pilot</th><th>Date</th><th>Rule</th><th>Detail</th></tr></thead><tbody>
      ${list.map(a => `<tr class="click" data-crew="${a.crewId}" data-day="${a.day}"><td><span class="sev ${a.sev}">${a.sev}</span></td>${compact ? '' : `<td>${rankPill(a.rank)}</td>`}<td>${esc(compact ? shortName(a.name) : a.name)}</td><td class="mono">${fmtDate(a.day)}</td><td>${esc(a.rule)}</td><td>${esc(a.msg)}${compact ? '' : `<div class="dim mono" style="font-size:11.5px">${esc(a.calc)}</div>`}</td></tr>`).join('')}
    </tbody></table></div>`;
  }
  function changesTable(ch) {
    if (!ch.length) return '<p class="muted" style="margin-top:10px">No differences.</p>';
    return `<div class="scroll" style="margin-top:10px"><table class="t"><thead><tr><th>Pilot</th><th>Date</th><th>Before</th><th>After</th></tr></thead><tbody>
      ${ch.map(x => `<tr><td>${esc(x.name)}</td><td class="mono">${x.day == null ? '—' : fmtDate(x.day)}</td><td class="mono dim">${esc(x.before)}</td><td class="mono">${esc(x.after)}</td></tr>`).join('')}</tbody></table></div>`;
  }

  /* ---------- ROSTER GRID ---------- */
  let rf = { rank: 'ALL', q: '', onlyAlerts: false, hl: '' };
  function viewRoster(_, params) {
    if (params.hl) rf.hl = params.hl;
    setView('Roster', `
      <div class="row" style="margin-bottom:12px">
        <div class="chips">${['ALL', 'CP', 'FO', 'TRI'].map(r => `<button class="chip ${rf.rank === r ? 'on' : ''}" data-rank="${r}">${{ ALL: 'All pilots', CP: 'Captains', FO: 'First Officers', TRI: esc(S.instructorRole) }[r]}</button>`).join('')}</div>
        <input class="inp" id="q" placeholder="Search pilot or ID" value="${esc(rf.q)}" style="width:200px">
        <input class="inp mono" id="hl" placeholder="Highlight flight e.g. 2332" value="${esc(rf.hl)}" style="width:200px">
        <label class="row muted" style="gap:6px;font-size:13px"><input type="checkbox" id="oa" ${rf.onlyAlerts ? 'checked' : ''}> Only pilots with alerts</label>
        <span class="sp" style="flex:1"></span>
        <div class="legend" style="margin:0"><span><span class="mk up" style="position:static">C</span> Instructor</span><span><span class="mk lo" style="position:static">c</span> Trainee</span><span><i style="background:var(--flt)"></i>Flight</span><span><i style="background:#8fcff0"></i>DH</span><span><i style="background:var(--sby)"></i>SBY</span><span><i style="background:var(--sim)"></i>SIM</span><span><i style="background:var(--gnd)"></i>Ground</span><span><i style="background:var(--red);border-radius:50%"></i>Alert</span></div>
      </div>
      <div class="rgwrap" id="rgw"></div>`);
    const draw = () => {
      let cs = R.crews.filter(c => (rf.rank === 'ALL' || c.rank === rf.rank || (rf.rank === 'TRI' && isInstr(c.id))) && (!rf.q || (c.name + ' ' + c.id).toLowerCase().includes(rf.q.toLowerCase())) && (!rf.onlyAlerts || ALIDX[c.id]));
      const days = [...Array(R.period.days).keys()];
      $('#rgw').innerHTML = `<table class="rg"><thead><tr><th class="nm">Pilot</th>${days.map(d => `<th class="${isFri(d) ? 'fri' : ''}">${WD[dateOf(d).getUTCDay()]}<small>${fmtDate(d)}</small></th>`).join('')}</tr></thead><tbody>
        ${cs.map(c => `<tr><td class="nm"><a href="#/crew/${c.id}">${esc(c.name)}</a><small>${rankPill(c.rank, c.id)} ${c.id} · ${HM(EV.stats[c.id].blockMin)}</small></td>${days.map(d => {
          const ci = cellInfo(c, d), al = ALIDX[c.id] && ALIDX[c.id][d], ws = worstSev(al);
          const hl = rf.hl && ci.acts.some(a => a.flt === rf.hl.trim());
          const mk = ci.acts.find(a => a.mark);
          return `<td><div class="cell ${ci.cls}${hl ? ' hl' : ''}" data-c="${c.id}" data-d="${d}">${ws ? `<span class="dot ${ws}"></span>` : ''}${mk ? `<span class="mk ${mk.mark === mk.mark.toUpperCase() ? 'up' : 'lo'}" title="${esc((S.flightMarks[mk.mark.toUpperCase()] || 'Mark') + (mk.mark === mk.mark.toUpperCase() ? ' – instructor/examiner' : ' – trainee'))}">${esc(mk.mark)}</span>` : ''}<div class="a">${esc(ci.a)}</div><div class="b">${esc(ci.b)}</div></div></td>`;
        }).join('')}</tr>`).join('')}</tbody></table>${cs.length ? '' : '<div class="empty">No pilot matches.</div>'}`;
      document.querySelectorAll('.cell').forEach(el => el.onclick = () => { document.querySelectorAll('.cell.sel').forEach(x => x.classList.remove('sel')); el.classList.add('sel'); openDay(el.dataset.c, +el.dataset.d); });
    };
    draw();
    document.querySelectorAll('[data-rank]').forEach(b => b.onclick = () => { rf.rank = b.dataset.rank; viewRoster(_, {}); });
    $('#q').oninput = e => { rf.q = e.target.value; draw(); };
    $('#hl').oninput = e => { rf.hl = e.target.value; draw(); };
    $('#oa').onchange = e => { rf.onlyAlerts = e.target.checked; draw(); };
  }

  /* ---------- day drawer ---------- */
  function openDrawer(title, sub, body) {
    $('#drawer').innerHTML = `<div class="hd"><div><h2>${title}</h2><div class="muted mono" style="font-size:12px">${sub}</div></div><button class="x" id="dx" aria-label="Close">×</button></div><div class="bd">${body}</div>`;
    $('#drawer').classList.add('open'); $('#dx').onclick = closeDrawer;
  }
  function closeDrawer() { const d = $('#drawer'); if (d) d.classList.remove('open'); }
  function actBlock(a, c) {
    const isF = a.kind === 'FLT';
    const rep = isF ? new Date(Date.parse(a.start) - S.reportMin * 6e4).toISOString() : a.start;
    const rel = a.end ? new Date(Date.parse(a.end) + (isF ? (a.dh ? S.dhPostMin : S.postMin) : 0) * 6e4).toISOString() : null;
    const fdp = isF && a.end && !a.dh ? (Date.parse(a.end) - Date.parse(rep)) / 6e4 : null;
    const dut = rel ? (Date.parse(rel) - Date.parse(rep)) / 6e4 : null;
    const p = isF ? PAIRIDX.get(a.flt + '|' + a.start) : null;
    return `<div class="card" style="margin-bottom:12px;background:var(--panel2)">
      <div class="row"><b class="mono" style="font-size:16px">${esc(isF ? a.flt : a.kind)}</b>${a.dh ? '<span class="pill">POSITIONING</span>' : ''}${a.mark ? `<span class="pill tri">${esc(S.flightMarks[a.mark.toUpperCase()] || 'Mark ' + a.mark)} · ${a.mark === a.mark.toUpperCase() ? 'instructor/examiner' : 'trainee'}</span>` : ''}${a.own ? '<span class="pill">OWN</span>' : ''}</div>
      ${a.route.length ? `<div class="route">${a.route.map(x => `<span>${esc(x)}</span>`).join('<i>›</i>')}</div>` : ''}
      <div class="leg"><span class="muted">Report</span><span>${hhmm(rep)}Z · ${lt(rep)} LT</span><span></span>
        <span class="muted">${isF ? 'STD' : 'Start'}</span><span>${hhmm(a.start)}Z · ${lt(a.start)} LT</span><span></span>
        <span class="muted">${isF ? 'STA' : 'End'}</span><span>${hhmm(a.end)}Z · ${lt(a.end)} LT</span><span>${a.end && dayIdx(a.end) !== a.day ? '+1' : ''}</span>
        <span class="muted">Release</span><span>${hhmm(rel)}Z · ${lt(rel)} LT</span><span></span></div>
      <div class="kv">${isF ? `<div>Sectors</div><div class="mono">${FTL.sectors(a)}</div><div>Block</div><div class="mono">${HM(a.block)}</div>` : ''}${fdp != null ? `<div>FDP</div><div class="mono">${HM(fdp)}</div>` : ''}${dut != null ? `<div>Duty</div><div class="mono">${HM(dut)}</div>` : ''}</div>
      ${p ? `<h3 style="margin:14px 0 8px;font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.8px">Crew on this rotation</h3>${p.crew.map(x => `<div class="row" style="margin:4px 0">${rankPill(x.rank, x.id)}<a href="#/crew/${x.id}">${esc(x.name)}</a>${x.dh ? '<span class="pill">DH</span>' : ''}${x.id === c.id ? '<span class="dim">(this pilot)</span>' : ''}</div>`).join('')}` : ''}
    </div>`;
  }
  function openDay(id, d) {
    const c = crew(id), ci = cellInfo(c, d), al = (ALIDX[id] && ALIDX[id][d]) || [];
    let acts = ci.acts;
    if (!acts.length && c.codes[d] === '>') acts = c.acts.filter(a => (a.spanDays || []).includes(d));
    openDrawer(esc(c.name), `${c.rank} · ${c.id} · ${WD[dateOf(d).getUTCDay()]} ${fmtDate(d)}`,
      `${al.map(a => `<div class="card" style="margin-bottom:10px;border-color:var(--line2)"><span class="sev ${a.sev}">${a.sev}</span> <b>${esc(a.rule)}</b><div style="margin-top:6px">${esc(a.msg)}</div><div class="dim mono" style="font-size:11.5px;margin-top:4px">${esc(a.calc)}</div></div>`).join('')}
       ${acts.length ? acts.map(a => actBlock(a, c)).join('') : `<div class="card" style="background:var(--panel2)"><b class="mono" style="font-size:16px">${esc(c.codes[d] || 'No activity')}</b><p class="help">${(c.codes[d] || '').split(' ')[0] === 'TEMP' ? 'Day off: awaiting licence after qualification' : S.offCodes.includes((c.codes[d] || '').split(' ')[0]) ? 'Day off' : S.neutralCodes.includes((c.codes[d] || '').split(' ')[0]) ? 'Neutral code (neither duty nor day off — see Settings)' : c.codes[d] ? 'Ground / other duty (counted as a duty day)' : ''}</p></div>`}
       <div class="row" style="margin-top:14px"><a class="btn pri" href="#/swaps?a=${id}&d=${d}">Swap this day</a><a class="btn" href="#/crew/${id}">Pilot page</a></div>`);
  }

  /* ---------- CREW PAGE ---------- */
  function viewCrew(id) {
    const c = crew(id); if (!c) { setView('Pilot', '<div class="empty">Pilot not found.</div>'); return; }
    const st = EV.stats[id], als = EV.alerts.filter(a => a.crewId === id);
    const partners = {};
    for (const p of PAIRS) if (p.crew.some(x => x.id === id && !x.dh)) for (const x of p.crew) if (x.id !== id && !x.dh) partners[x.id] = (partners[x.id] || 0) + 1;
    const top = Object.entries(partners).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const days = [...Array(R.period.days).keys()];
    setView(c.name, `
      <div class="row" style="margin-bottom:14px">${rankPill(c.rank, c.id)}<span class="mono muted">ID ${c.id} · ${c.type} · AIMS block ${c.aimsBlock}${HM(st.blockMin) !== c.aimsBlock.replace(/^0/, '') ? ' <span class="sev VIOLATION">≠ parsed ' + HM(st.blockMin) + '</span>' : ''}</span><span style="flex:1"></span><button class="btn pri" id="pdfPilot">Export schedule PDF</button><a class="btn" href="#/swaps?a=${id}">Request swap</a><a class="btn" href="#/roster?hl=">Back to roster</a></div>
      <div class="grid k4">
        ${kpi(HM(st.blockMin), 'Block hours', `${st.flightDuties} flight duties · ${st.sectors} sectors`)}
        ${kpi(HM(st.dutyMin), 'Duty hours', `report ${S.reportMin}′ / release ${S.postMin}′${S.sbyIsDuty ? ' · SBY incl.' : ''}`)}
        ${kpi(st.dutyDays, 'Duty days', `${st.sby} SBY · ${st.sim} SIM · ${st.dh} DH`)}
        ${kpi(st.daysOff, 'Days off', `Fridays off: ${st.fridaysOff.length ? st.fridaysOff.map(d => String(d).padStart(2, '0')).join(', ') : 'none'}`, st.fridaysOff.length < S.minFridaysOff ? 'alert' : '')}
        ${kpi(als.filter(a => a.sev === 'VIOLATION').length, 'Violations', `${als.length} alerts in total`, als.some(a => a.sev === 'VIOLATION') ? 'alert' : '')}
      </div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><h3>Month timeline</h3><div class="tl">
          ${days.map(d => { const ci = cellInfo(c, d); const a = ci.acts[0]; const al = ALIDX[id] && ALIDX[id][d];
            return `<div class="d ${isFri(d) ? 'fri' : ''}" style="cursor:pointer" data-d="${d}"><span class="dt">${WD[dateOf(d).getUTCDay()]} ${fmtDate(d)}</span><span class="code" style="color:${{ flt: 'var(--flt)', dh: '#8fcff0', sby: 'var(--sby)', sim: 'var(--sim)', gnd: 'var(--gnd)', cont: 'var(--muted)', off: 'var(--dim)', neu: 'var(--muted)' }[ci.cls]}">${esc(ci.a || '—')}</span><span class="rt mono muted" style="font-size:12px">${a && a.route.length ? esc(a.route.join('·')) + ' ' : ''}${esc(ci.b)}</span><span>${al ? `<span class="sev ${al[0].sev}">${esc(al[0].rule)}</span>` : (a && a.block ? `<span class="mono dim">${HM(a.block)}</span>` : '')}</span></div>`; }).join('')}
        </div></div>
        <div>
          <div class="card"><h3>Alerts</h3>${alertTable(als, true)}</div>
          <div class="card" style="margin-top:14px"><h3>Training this month<span class="sp"></span><a class="btn sm" href="#/training?p=${id}">Open</a></h3>${trainingTable(TRN.filter(e => e.crewId === id), true)}</div>
          <div class="card" style="margin-top:14px"><h3>Flies most with</h3>${top.length ? top.map(([pid, n]) => { const x = crew(pid); return `<div class="bar"><a class="n" href="#/crew/${pid}">${esc(x ? x.name : pid)}</a><div class="tr"><div class="fl ${x ? x.rank : ''}" style="width:${n / top[0][1] * 100}%"></div></div><div class="v">${n}×</div></div>`; }).join('') : '<div class="empty">No shared flights.</div>'}</div>
        </div>
      </div>`);
    document.querySelectorAll('.tl .d').forEach(el => el.onclick = () => openDay(id, +el.dataset.d));
    $('#pdfPilot').onclick = () => pilotPdf(id);
    bindAlertRows();
  }

  /* ---------- PAIRINGS ---------- */
  function viewPairings(_, params) {
    let d = params.d != null ? +params.d : 0, f = params.f || '';
    setView('Rotations & crew pairing', `
      <div class="row" style="margin-bottom:12px">
        <button class="btn" id="pv">‹</button><select class="inp" id="pd">${[...Array(R.period.days).keys()].map(i => `<option value="${i}" ${i === d ? 'selected' : ''}>${WD[dateOf(i).getUTCDay()]} ${fmtDate(i)}</option>`).join('')}</select><button class="btn" id="nx">›</button>
        <input class="inp mono" id="pf" placeholder="Flight no. (all dates)" value="${esc(f)}" style="width:190px">
        <span class="help">A rotation is matched by flight number and departure time. Rows flagged in amber do not have exactly 1 CP + 1 FO operating.</span>
      </div><div class="card" id="pl"></div>`);
    const draw = () => {
      const list = f ? PAIRS.filter(p => p.flt === f.trim()) : PAIRS.filter(p => p.day === d);
      $('#pl').innerHTML = list.length ? `<div class="scroll"><table class="t"><thead><tr><th>Date</th><th>Flight</th><th>Route</th><th>STD–STA (Z)</th><th>Block</th><th>Captain</th><th>First officer</th><th>Positioning</th></tr></thead><tbody>
        ${list.map(p => { const op = p.crew.filter(x => !x.dh), cps = op.filter(x => x.rank === 'CP'), fos = op.filter(x => x.rank === 'FO'), dh = p.crew.filter(x => x.dh);
          const bad = op.length && (cps.length !== 1 || fos.length !== 1);
          const link = x => { const oc = crew(x.id), oa = oc && oc.acts.find(y => y.flt === p.flt && y.start === p.start); return `<a href="#/crew/${x.id}">${esc(shortName(x.name))}</a>${isInstr(x.id) ? ` <span class="pill tri">${esc(S.instructorRole)}</span>` : ''}${oa && oa.mark ? ` <span class="mk ${oa.mark === oa.mark.toUpperCase() ? 'up' : 'lo'}" style="position:static">${esc(oa.mark)}</span>` : ''}`; };
          return `<tr style="${bad ? 'box-shadow:inset 3px 0 0 var(--amber)' : ''}"><td class="mono">${fmtDate(p.day)}</td><td class="mono"><b>${p.flt}</b></td><td class="mono" style="font-size:12px">${esc(p.route.join('·'))}</td><td class="mono">${hhmm(p.start)}–${hhmm(p.end)}${p.end && dayIdx(p.end) !== p.day ? '<sup>+1</sup>' : ''}</td><td class="mono">${p.block ? HM(p.block) : '—'}</td><td>${cps.map(link).join('<br>') || '<span class="sev AT LIMIT">none</span>'}</td><td>${fos.map(link).join('<br>') || (op.length ? '<span class="sev AT LIMIT">none</span>' : '—')}</td><td class="muted">${dh.map(link).join(', ')}</td></tr>`; }).join('')}
        </tbody></table></div>` : '<div class="empty">No flights.</div>';
    };
    draw();
    const go = n => { d = Math.max(0, Math.min(R.period.days - 1, n)); $('#pd').value = d; f = ''; $('#pf').value = ''; draw(); };
    $('#pd').onchange = e => go(+e.target.value); $('#pv').onclick = () => go(d - 1); $('#nx').onclick = () => go(d + 1);
    $('#pf').oninput = e => { f = e.target.value; draw(); };
  }

  /* ---------- ALERTS ---------- */
  let af = { sev: 'ALL', rule: 'ALL' };
  function viewAlerts() {
    const rules = [...new Set(EV.alerts.map(a => a.rule))];
    const list = EV.alerts.filter(a => (af.sev === 'ALL' || a.sev === af.sev) && (af.rule === 'ALL' || a.rule === af.rule));
    setView('Alerts', `<div class="row" style="margin-bottom:12px"><div class="chips">${['ALL', 'VIOLATION', 'AT LIMIT', 'WARNING'].map(s => `<button class="chip ${af.sev === s ? 'on' : ''}" data-sev="${s}">${s === 'ALL' ? 'All severities' : s}</button>`).join('')}</div>
      <select class="inp" id="ar"><option value="ALL">All rules</option>${rules.map(r => `<option ${af.rule === r ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select><span style="flex:1"></span><button class="btn" id="csv">Export CSV</button></div>
      <div class="card">${alertTable(list, false)}</div>
      <p class="help">Rules and limits are set in Settings. Rest = next report − previous release; report ${S.reportMin} min before STD, release ${S.postMin} min after STA; ${S.restBaseH} h minimum at ${esc(S.base)}, ${S.restAwayH} h away from base.</p>`);
    document.querySelectorAll('[data-sev]').forEach(b => b.onclick = () => { af.sev = b.dataset.sev; viewAlerts(); });
    $('#ar').onchange = e => { af.rule = e.target.value; viewAlerts(); };
    $('#csv').onclick = () => download('q400-alerts.csv', 'text/csv', [['Severity', 'Pilot', 'ID', 'Rank', 'Date', 'Rule', 'Detail', 'Calculation'], ...list.map(a => [a.sev, a.name, a.crewId, a.rank, fmtDate(a.day), a.rule, a.msg, a.calc])].map(r => r.map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n'));
    bindAlertRows();
  }
  function bindAlertRows() { document.querySelectorAll('tr[data-crew]').forEach(tr => tr.onclick = () => openDay(tr.dataset.crew, +tr.dataset.day)); }

  /* ---------- PILOT SEARCH ---------- */
  function findPilot(q) {
    q = (q || '').trim().toLowerCase(); if (!q) return null;
    const m = q.match(/\((\d{4,6})\)/); if (m) q = m[1];
    return R.crews.find(c => c.id === q) || R.crews.find(c => c.name.toLowerCase() === q) || R.crews.find(c => (c.name + ' ' + c.id).toLowerCase().includes(q)) || null;
  }
  function setupSearch() {
    const inp = $('#gsearch'), dl = $('#gpilots'); if (!inp || !R) return;
    dl.innerHTML = R.crews.map(c => `<option value="${esc(c.name)} (${c.id})">${RANK[c.rank] || c.rank}${isInstr(c.id) ? ' · ' + esc(S.instructorRole) : ''}</option>`).join('');
    const go = () => { const c = findPilot(inp.value); if (c) { inp.value = ''; inp.blur(); location.hash = '#/crew/' + c.id; } else if (inp.value.trim()) toast('No pilot matches "' + inp.value.trim() + '"'); };
    inp.onchange = () => { if (findPilot(inp.value) && /\(\d+\)$/.test(inp.value)) go(); };
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
  }

  /* ---------- PDF helpers (jsPDF + AutoTable) ---------- */
  const pdfTxt = v => String(v == null ? '' : v).replace(/→/g, '->').replace(/↳/g, '>').replace(/⇄/g, '<->').replace(/[–—]/g, '-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/′/g, "'").replace(/[^\x00-\xFF]/g, '');
  function newPdf(title, sub, orient = 'p') {
    if (!window.jspdf || !window.jspdf.jsPDF) { toast('PDF engine not loaded (check internet connection)'); return null; }
    const doc = new window.jspdf.jsPDF({ orientation: orient, unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    doc.setFillColor(18, 28, 41); doc.rect(0, 0, W, 24, 'F');
    doc.setFillColor(244, 183, 62); doc.roundedRect(10, 6, 12, 12, 2, 2, 'F');
    doc.setTextColor(26, 18, 5); doc.setFont('helvetica', 'bold'); doc.setFontSize(5.6); doc.text('Q400', 16, 11.6, { align: 'center' }); doc.setFontSize(7.5); doc.text('CS', 16, 16.2, { align: 'center' });
    doc.setTextColor(255, 255, 255); doc.setFontSize(14); doc.text(pdfTxt(title), 26, 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(190, 205, 222); doc.text(pdfTxt(sub), 26, 18);
    doc.text('CHEF SECTEUR Q400', W - 10, 12, { align: 'right' });
    doc.text('Generated ' + new Date().toLocaleString('en-GB'), W - 10, 18, { align: 'right' });
    doc.setTextColor(20, 20, 20);
    return doc;
  }
  function pdfFooter(doc) {
    const n = doc.getNumberOfPages(), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(120); doc.text(pdfTxt(`Source: ${R.source} · times UTC (LT = UTC+${S.tzOffsetH}) · report ${S.reportMin} min / release ${S.postMin} min`), 10, H - 6); doc.text(`Page ${i} / ${n}`, W - 10, H - 6, { align: 'right' }); }
  }
  const TBL = { theme: 'grid', styles: { font: 'helvetica', fontSize: 8, cellPadding: 1.6, lineColor: [210, 216, 225], lineWidth: 0.1 }, headStyles: { fillColor: [33, 50, 73], textColor: 255, fontStyle: 'bold' }, alternateRowStyles: { fillColor: [246, 248, 251] }, margin: { left: 10, right: 10 } };
  const sevColor = { VIOLATION: [200, 40, 40], 'AT LIMIT': [170, 120, 0], WARNING: [40, 90, 170] };
  function section(doc, y, title) {
    if (y > doc.internal.pageSize.getHeight() - 30) { doc.addPage(); y = 16; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(33, 50, 73); doc.text(pdfTxt(title), 10, y);
    doc.setDrawColor(244, 183, 62); doc.setLineWidth(0.6); doc.line(10, y + 1.5, 40, y + 1.5); doc.setTextColor(20, 20, 20); doc.setFont('helvetica', 'normal');
    return y + 5;
  }
  function kpiRow(doc, y, items) {
    const W = doc.internal.pageSize.getWidth() - 20, w = W / items.length;
    items.forEach(([v, l], i) => {
      const x = 10 + i * w; doc.setDrawColor(210, 216, 225); doc.setLineWidth(0.2); doc.roundedRect(x + 1, y, w - 2, 16, 1.5, 1.5);
      doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(20, 20, 20); doc.text(pdfTxt(v), x + 4, y + 7.5);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(100); doc.text(pdfTxt(l), x + 4, y + 12.5);
    });
    doc.setTextColor(20, 20, 20); return y + 21;
  }
  function savePdf(doc, name) {
    pdfFooter(doc);
    try { doc.save(name); toast('PDF downloaded: ' + name); }
    catch (e) { try { window.open(doc.output('bloburl'), '_blank'); } catch (e2) { toast('Download blocked here. Open the app on GitHub to export.'); } }
  }

  /* ---------- PILOT SCHEDULE PDF ---------- */
  function scheduleRows(c) {
    const rows = [];
    for (let d = 0; d < R.period.days; d++) {
      const ci = cellInfo(c, d), al = (ALIDX[c.id] && ALIDX[c.id][d]) || [];
      const date = `${WD[dateOf(d).getUTCDay()]} ${fmtDate(d)}`;
      const note = al.map(a => `${a.sev}: ${a.rule} (${a.msg})`).join('; ');
      if (ci.acts.length) {
        ci.acts.forEach(a => {
          const isF = a.kind === 'FLT';
          const rep = isF ? new Date(Date.parse(a.start) - S.reportMin * 6e4).toISOString() : a.start;
          const rel = a.end ? new Date(Date.parse(a.end) + (isF ? (a.dh ? S.dhPostMin : S.postMin) : 0) * 6e4).toISOString() : null;
          const fdp = isF && a.end && !a.dh ? HM((Date.parse(a.end) - Date.parse(rep)) / 6e4) : '';
          const tr = a.mark ? ` [${S.flightMarks[a.mark.toUpperCase()] || a.mark} ${a.mark === a.mark.toUpperCase() ? 'instr.' : 'trainee'}]` : '';
          rows.push({ date, act: (isF ? a.flt + (a.dh ? ' DH' : '') : a.kind) + tr, route: a.route.join('-'), rep: `${hhmm(rep)} / ${lt(rep)}`, std: hhmm(a.start), sta: hhmm(a.end) + (a.end && dayIdx(a.end) !== d ? ' +1' : ''), rel: rel ? `${hhmm(rel)} / ${lt(rel)}` : '', blk: a.block ? HM(a.block) : '', fdp, note, cls: ci.cls, fri: isFri(d), sev: al[0] && al[0].sev });
        });
      } else {
        const txt = ci.cls === 'cont' ? `(arrival ${ci.b})` : c.codes[d] === '/' ? '(after late arrival)' : (c.codes[d] || '-');
        rows.push({ date, act: txt, route: '', rep: '', std: '', sta: '', rel: '', blk: '', fdp: '', note, cls: ci.cls, fri: isFri(d), sev: al[0] && al[0].sev });
      }
    }
    return rows;
  }
  function pilotPdf(id) {
    const c = crew(id), st = EV.stats[id];
    const doc = newPdf(`${c.name} - ${RANK[c.rank] || c.rank}${isInstr(id) ? ' ' + S.instructorRole : ''}`, `ID ${c.id} · ${c.type} · Schedule ${fmtDate(0)} to ${fmtDate(R.period.days - 1)}/${R.period.to.slice(0, 4)}`, 'l');
    if (!doc) return;
    let y = kpiRow(doc, 30, [[HM(st.blockMin), 'Block hours'], [HM(st.dutyMin), 'Duty hours'], [String(st.flightDuties), 'Flight duties'], [String(st.sectors), 'Sectors'], [String(st.dutyDays), 'Duty days'], [String(st.daysOff), 'Days off'], [st.fridaysOff.length ? st.fridaysOff.map(x => String(x).padStart(2, '0')).join(', ') : 'none', 'Fridays off'], [String(EV.alerts.filter(a => a.crewId === id).length), 'Alerts']]);
    const rows = scheduleRows(c);
    const fill = { flt: [225, 240, 250], dh: [235, 244, 250], sby: [237, 232, 252], sim: [222, 246, 238], gnd: [252, 236, 222], cont: [240, 246, 250] };
    doc.autoTable(Object.assign({}, TBL, { startY: y,
      head: [['Date', 'Activity', 'Route', 'Report Z / LT', 'STD Z', 'STA Z', 'Release Z / LT', 'Block', 'FDP', 'Alerts']],
      body: rows.map(r => [r.date, r.act, r.route, r.rep, r.std, r.sta, r.rel, r.blk, r.fdp, r.note].map(pdfTxt)),
      columnStyles: { 0: { cellWidth: 20 }, 1: { cellWidth: 32, fontStyle: 'bold' }, 2: { cellWidth: 40 }, 9: { cellWidth: 62, fontSize: 7 } },
      didParseCell: h => { if (h.section !== 'body') return; const r = rows[h.row.index]; if (fill[r.cls] && h.column.index <= 1) h.cell.styles.fillColor = fill[r.cls]; if (r.fri && h.column.index === 0) h.cell.styles.textColor = [180, 110, 0]; if (h.column.index === 9 && r.sev) h.cell.styles.textColor = sevColor[r.sev]; }
    }));
    savePdf(doc, `Schedule_${c.name.replace(/[^A-Za-z0-9]+/g, '_')}_${R.period.from.slice(0, 7)}.pdf`);
  }

  /* ---------- AUDIT ---------- */
  function auditData() {
    const cs = R.crews, st = EV.stats;
    const by = r => cs.filter(c => c.rank === r);
    const sum = (list, k) => list.reduce((s, c) => s + st[c.id][k], 0);
    const avg = (list, k) => list.length ? sum(list, k) / list.length : 0;
    const active = cs.filter(c => st[c.id].flightDuties > 0);
    const rules = [...new Set(EV.alerts.map(a => a.rule))];
    const matrix = rules.map(r => ({ rule: r, V: EV.alerts.filter(a => a.rule === r && a.sev === 'VIOLATION').length, L: EV.alerts.filter(a => a.rule === r && a.sev === 'AT LIMIT').length, W: EV.alerts.filter(a => a.rule === r && a.sev === 'WARNING').length }));
    const viol = EV.alerts.filter(a => a.sev === 'VIOLATION');
    const hist = Store.history(), swaps = Store.swaps();
    const avgAll = avg(active, 'blockMin');
    const low = active.filter(c => st[c.id].blockMin < avgAll * 0.6);
    const top = [...cs].sort((a, b) => st[b.id].blockMin - st[a.id].blockMin).slice(0, 3);
    const noFri = cs.filter(c => st[c.id].fridaysOff.length < S.minFridaysOff);
    const sbyTotal = sum(cs, 'sby');
    const inactive = cs.filter(c => st[c.id].flightDuties === 0);
    const tr = { sim: SIMS.length, simOk: SIMS.filter(x => x.complete).length, simBad: SIMS.filter(x => !x.complete), simi: SIMS.filter(x => x.instructors.length).length, flt: TRN.filter(e => e.cat === 'Flight').length, gnd: TRN.filter(e => e.cat === 'Ground training').length, med: TRN.filter(e => e.cat === 'Medical').length, trainees: new Set(TRN.filter(e => e.role === 'Trainee').map(e => e.crewId)).size };
    const instr = cs.filter(c => isInstr(c.id)).map(c => { const m = TRN.filter(e => e.crewId === c.id); return { c, simi: SIMS.filter(x => x.instructors.some(y => y.id === c.id)).length, fi: m.filter(e => e.cat === 'Flight' && e.role !== 'Trainee').length, gnd: m.filter(e => e.cat === 'Ground training').length, blk: st[c.id].blockMin }; });
    const obs = [];
    obs.push(viol.length ? `${viol.length} rule violation(s) found: ${[...new Set(viol.map(a => a.rule))].join(', ')}. Corrective action needed before the roster is final.` : 'No rule violation found with the current limits.');
    const lim = EV.alerts.filter(a => a.sev === 'AT LIMIT').length; if (lim) obs.push(`${lim} duty/rest situation(s) exactly at the limit; there is no margin for delays.`);
    if (noFri.length) obs.push(`${noFri.length} pilot(s) without the required Friday off: ${noFri.map(c => c.name).join(', ')}.`);
    if (low.length) obs.push(`Low flying activity (below 60% of the active-pilot average of ${HM(avgAll)}): ${low.map(c => `${c.name} ${HM(st[c.id].blockMin)}`).join(', ')}.`);
    if (inactive.length) obs.push(`No flight duty this period: ${inactive.map(c => c.name).join(', ')}.`);
    obs.push(`Highest block hours: ${top.map(c => `${c.name} ${HM(st[c.id].blockMin)}`).join(', ')} (limit ${S.block28MaxH} h / 28 days).`);
    obs.push(`${sbyTotal} standby duties planned (${(sbyTotal / Math.max(1, sum(cs, 'flightDuties') + sbyTotal) * 100).toFixed(0)}% of flight + standby duties).`);
    obs.push(`Training: ${tr.sim} simulator sessions (${tr.simi} as instructor), ${tr.flt} check/instruction flight entries, ${tr.gnd} ground-training days, ${tr.trainees} pilot(s) under training.`);
    if (hist.length) obs.push(`${hist.length} roster update(s) recorded (${hist.filter(h => h.type === 'import').length} PDF import, ${hist.filter(h => h.type === 'swap').length} swap${hist.some(h => h.override) ? ', including override approvals' : ''}).`);
    if (swaps.length) obs.push(`Swap requests: ${swaps.filter(x => x.status === 'approved').length} approved, ${swaps.filter(x => x.status === 'rejected').length} rejected, ${swaps.filter(x => x.status === 'pending').length} pending.`);
    tr.fltI = TRN.filter(e => e.cat === 'Flight' && e.role !== 'Trainee').length;
    return { cs, st, cp: by('CP'), fo: by('FO'), sum, avg, active, matrix, viol, obs, tr, instr, avgAll, low };
  }
  /* ---- Note interne (français administratif) ---- */
  const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const surname = n => n.split(',')[0].trim().split(/\s+/)[0].toUpperCase();
  const who = c => { const sn = surname(c.name); const dup = R.crews.some(o => o.id !== c.id && surname(o.name) === sn); const ini = dup ? ' ' + c.name.replace(/^[^,\s]+,?\s*/, '').split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase() + '.').join('') : ''; return `${c.rank === 'CP' ? 'CDB' : 'OPL'} ${sn}${ini}`; };
  const le = c => (c.rank === 'CP' ? 'le ' : "l'") + who(c);
  const au = c => (c.rank === 'CP' ? 'au ' : "à l'") + who(c);
  const Le = c => (c.rank === 'CP' ? 'Le ' : "L'") + who(c);
  const hC = m => `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, '0')}`;
  const hrC = iso => iso ? `${iso.slice(11, 13)}h${iso.slice(14, 16)}` : '';
  const etList = a => a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' et ' + a[a.length - 1];
  const dFr = d => { const x = dateOf(d); return `${x.getUTCDate() === 1 ? '1er' : x.getUTCDate()} ${MOIS[x.getUTCMonth()]}`; };
  const dCourt = d => { const x = dateOf(d); return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}`; };
  const hFr = m => { const h = Math.floor(m / 60), mm = Math.round(m % 60); return `${h} h ${String(mm).padStart(2, '0')}`; };
  const heureFr = iso => iso ? `${iso.slice(11, 13)} h ${iso.slice(14, 16)}` : '';
  const grosH = m => Math.round(m / 60).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ');
  const plFr = (n, un, plusieurs) => `${n} ${n > 1 ? (plusieurs || un + 's') : un}`;
  const periodeFr = () => { const a = dateOf(0), b = dateOf(R.period.days - 1); return a.getUTCMonth() === b.getUTCMonth() && R.period.days >= 28 ? `${MOIS[a.getUTCMonth()]} ${a.getUTCFullYear()}` : `du ${dFr(0)} au ${dFr(R.period.days - 1)} ${b.getUTCFullYear()}`; };
  const memoDefaults = () => ({ to: 'Monsieur le Chef Pilote', from: 'Chef Secteur Q400', ref: `CS-Q400/${R.period.from.slice(0, 7).replace('-', '/')}`, remarks: '' });
  function memoState() { const m = Object.assign(memoDefaults(), S.memo || {}); if (m.to === 'Chief Pilot') m.to = 'Monsieur le Chef Pilote'; return m; }
  function saveMemo(m) { const o = Object.assign({}, Store.settings(), { memo: m }); Store.saveSettings(o); S = Store.settings(); }
  const REGLE = { 'Min rest': 'Repos minimum', 'Max FDP': 'Temps de service de vol maximal', 'Duty 7 days': 'Temps de service sur 7 jours', 'Duty 28 days': 'Temps de service sur 28 jours', 'Block 28 days': 'Heures bloc sur 28 jours', 'Consecutive duty days': 'Jours de service consécutifs', 'Friday off': 'Vendredi de repos' };
  const EQUIP = { 'Captain + First Officer': 'CDB + OPL', 'Two Captains': 'Deux CDB', 'Two First Officers': 'Deux OPL', 'One Captain': 'Un CDB seul', 'One First Officer': 'Un OPL seul', '—': '—' };
  const ANOM = { 'No instructor in the roster': 'aucun instructeur au programme', 'No trainee in the roster': 'aucun stagiaire au programme', 'Only one trainee': 'un seul stagiaire', 'Two instructors': 'deux instructeurs' };
  const anomFr = i => ANOM[i] || i.replace(/(\d+) instructors/, '$1 instructeurs').replace(/(\d+) trainees/, '$1 stagiaires');
  function detailFr(a) {
    let m;
    if (a.rule === 'Consecutive duty days' && (m = a.msg.match(/^(\d+)/))) return `${m[1]} jours de service consécutifs (maximum ${S.maxConsecDutyDays})`;
    if (a.rule === 'Friday off' && (m = a.msg.match(/^(\d+)/))) return `${m[1]} vendredi de repos (minimum ${S.minFridaysOff})`;
    if (a.rule === 'Min rest' && (m = a.msg.match(/^([\d:]+) rest (at base|at (\w+)) \(min ([\d:]+)\)/))) return `Repos de ${m[1].replace(':', ' h ')} ${m[2] === 'at base' ? 'à la base' : 'à ' + m[3]} (minimum ${m[4].replace(':', ' h ')})`;
    if ((m = a.msg.match(/^FDP ([\d:]+) for (\d+) sectors \(max ([\d:]+)\)/))) return `TSV de ${m[1].replace(':', ' h ')} pour ${m[2]} étapes (maximum ${m[3].replace(':', ' h ')})`;
    if ((m = a.msg.match(/^([\d:]+) in (\d+) days from day (\d+) \(max ([\d:]+)\)/))) return `${m[1].replace(':', ' h ')} sur ${m[2]} jours à partir du ${m[3]} (maximum ${m[4].split(':')[0]} h)`;
    return a.msg;
  }
  const calcFr = c => c.replace(/release/g, 'fin de service').replace(/report/g, 'présentation').replace(/block-on/g, 'calage').replace(/:>/g, ':suite').replace(/rolling window inside this roster only/, 'fenêtre glissante limitée au présent programme');

  function memoText(A) {
    const st = A.st, cs = A.cs, cps = A.cp, fos = A.fo;
    const tri = cps.filter(c => isInstr(c.id));
    const P = [];
    P.push(`J'ai l'honneur de vous transmettre ci-après l'analyse du programme des équipages Q400 pour la période de ${periodeFr()}. Ce programme concerne ${cs.length} pilotes : ${plFr(cps.length, 'commandant de bord', 'commandants de bord')}${tri.length ? `, dont ${tri.length} qualifiés ${S.instructorRole}` : ''}, et ${plFr(fos.length, 'officier pilote de ligne', 'officiers pilotes de ligne')}.`);
    // activité
    const byB = [...A.active].sort((a, b) => st[b.id].blockMin - st[a.id].blockMin);
    const tempDays = c => c.codes.filter(x => (x || '').split(' ')[0] === 'TEMP').length;
    const motif = c => {
      const codes = {}; c.codes.forEach(x => { const k = (x || '').split(' ')[0]; if (k && !/^\d{4}$/.test(k) && !['>', '/', 'SBY', ...S.offCodes.filter(o => o !== 'TEMP')].includes(k)) codes[k] = (codes[k] || 0) + 1; });
      c.acts.forEach(a => { if (S.simCodes.includes(a.kind)) codes.SIM = (codes.SIM || 0) + 1; });
      const top = Object.entries(codes).sort((a, b) => b[1] - a[1]);
      if (top.length && top[0][0] === 'TEMP') return `${top[0][1]} jours TEMP`;
      const main = top.filter(x => x[0] !== 'TEMP').slice(0, 2).map(x => x[0]);
      return main.length ? `en formation ${main.join(' et ')}` : '';
    };
    const lowTxt = A.low.map(c => { const mo = motif(c); return `${le(c)} (${hFr(st[c.id].blockMin)}${mo ? ', ' + mo : ''})`; });
    P.push(`Le programme totalise environ ${grosH(A.sum(cs, 'blockMin'))} heures bloc réparties sur ${PAIRS.length} services de vol. La moyenne s'établit à ${hFr(A.avg(cps, 'blockMin'))} pour les commandants de bord et à ${hFr(A.avg(fos, 'blockMin'))} pour les officiers pilotes de ligne. Les pilotes les plus sollicités sont ${etList(byB.slice(0, 3).map(c => `${le(c)} (${hFr(st[c.id].blockMin)})`))}, valeurs inférieures à la limite de ${S.block28MaxH} heures sur 28 jours.${lowTxt.length ? ` Une activité de vol réduite est relevée pour ${etList(lowTxt)}.` : ''}`);
    const temps = cs.filter(c => tempDays(c) > 0);
    if (temps.length === 1) P.push(`${Le(temps[0])} totalise ${plFr(tempDays(temps[0]), 'jour', 'jours')} en position TEMP. Ces journées sont comptabilisées comme jours de repos, dans l'attente de la délivrance de la licence à l'issue de la qualification.`);
    else if (temps.length) P.push(`Les jours en position TEMP concernent ${etList(temps.map(c => `${le(c)} (${plFr(tempDays(c), 'jour', 'jours')})`))}. Ces journées sont comptabilisées comme jours de repos, dans l'attente de la délivrance de la licence à l'issue de la qualification.`);
    // repos
    const rest = EV.alerts.filter(a => a.rule === 'Min rest');
    const rv = rest.filter(a => a.sev === 'VIOLATION'), rl = rest.filter(a => a.sev === 'AT LIMIT');
    let t = rv.length ? `${plFr(rv.length, 'temps de repos inférieur', 'temps de repos inférieurs')} aux minima (${S.restBaseH} heures à la base d'${S.base === 'ALG' ? 'Alger' : S.base}, ${S.restAwayH} heures hors base) ${rv.length > 1 ? 'ont été relevés' : 'a été relevé'}. ` : `L'ensemble des temps de repos respecte les minima de ${S.restBaseH} heures à la base d'${S.base === 'ALG' ? 'Alger' : S.base} et de ${S.restAwayH} heures hors base. `;
    if (rl.length) {
      const away = rl.filter(a => !/at base/.test(a.msg)).length, base = rl.length - away, sbyB = rl.filter(a => /SBY/.test(a.calc)).length;
      t += `Toutefois, ${plFr(rl.length, 'repos se situe', 'repos se situent')} exactement à la limite (${[base ? `${base} à la base${sbyB ? ', essentiellement entre deux réserves' : ''}` : '', away ? `${away} en découcher` : ''].filter(Boolean).join(', ')}), ce qui ne laisse aucune marge en cas de retard.`;
    }
    P.push(t);
    // points à corriger
    const cd = A.viol.filter(a => a.rule === 'Consecutive duty days'), fr = A.viol.filter(a => a.rule === 'Friday off'), other = A.viol.filter(a => a.rule !== 'Consecutive duty days' && a.rule !== 'Friday off');
    const g = {}; cd.forEach(a => (g[a.crewId] = g[a.crewId] || []).push(a));
    if (A.viol.length) {
      const parts = [];
      const nb = Object.keys(g).length;
      if (nb) parts.push(`${nb > 1 ? `${nb} pilotes dépassent` : '1 pilote dépasse'} la limite de ${S.maxConsecDutyDays} jours de service consécutifs : ${etList(Object.entries(g).map(([id, L]) => `${le(crew(id))} (${L.map(a => `${+a.msg.match(/^\d+/)[0]} jours à compter du ${dFr(a.day)}`).join(' ; ')})`))}`);
      if (fr.length) parts.push(`${etList(fr.map(a => le(crew(a.crewId))))} ne ${fr.length > 1 ? 'bénéficient' : 'bénéficie'} d'aucun vendredi de repos sur la période`);
      if (other.length) parts.push(`${plFr(other.length, 'autre point concerne', 'autres points concernent')} : ${etList([...new Set(other.map(a => (REGLE[a.rule] || a.rule).toLowerCase()))])}`);
      P.push(`${A.viol.length > 1 ? `${A.viol.length} points nécessitent` : 'Un point nécessite'} une correction avant la validation définitive du programme. ${parts.map(x => x[0].toUpperCase() + x.slice(1)).join('. ')}.`);
    } else P.push(`Aucun dépassement des limitations de temps de vol et de service n'a été relevé.`);
    // réserves
    const sby = A.sum(cs, 'sby'), fl = A.sum(cs, 'flightDuties');
    P.push(`${plFr(sby, 'réserve est programmée', 'réserves sont programmées')}, soit environ ${Math.round(sby / Math.max(1, fl + sby) * 100)} % de l'ensemble des services de vol et de réserve.`);
    // formation
    const tr = A.tr, busyI = [...A.instr].sort((a, b) => (b.simi + b.fi) - (a.simi + a.fi))[0];
    if (TRN.length) {
      const bad = tr.simBad.map(x => `le ${dFr(x.day)} à ${heureFr(x.start)}, ${anomFr(x.issues[0])}${x.trainees.length && !x.instructors.length ? ` (${etList(x.trainees.map(y => who(crew(y.id))))})` : x.instructors.length && !x.trainees.length ? ` (${etList(x.instructors.map(y => who(crew(y.id))))})` : ''}`);
      P.push(`Sur le plan de la formation, la période comprend ${plFr(tr.sim, 'séance de simulateur', 'séances de simulateur')}, dont ${tr.simOk} ${tr.simOk > 1 ? 'complètes' : 'complète'} (un instructeur ${S.instructorRole} et deux stagiaires), ${plFr(Math.round(tr.fltI), 'vol de contrôle', 'vols de contrôle')} et ${plFr(tr.gnd, 'journée de formation au sol', 'journées de formation au sol')}${tr.trainees ? ` ; ${plFr(tr.trainees, 'pilote est', 'pilotes sont')} en formation` : ''}.${bad.length ? ` ${bad.length > 1 ? `${bad.length} séances appellent` : 'Une séance appelle'} une vérification : ${bad.join(' ; ')}.` : ''}${busyI && (busyI.simi + busyI.fi) ? ` La charge d'instruction la plus importante revient ${au(busyI.c)} (${[busyI.simi ? plFr(busyI.simi, 'séance de simulateur', 'séances de simulateur') : '', busyI.fi ? plFr(busyI.fi, 'vol de contrôle', 'vols de contrôle') : ''].filter(Boolean).join(' et ')}).` : ''}`);
    }
    // mises à jour
    const hist = Store.history(), sw = Store.swaps().filter(x => x.status === 'approved');
    if (hist.length > 1 || sw.length) P.push(`Le programme a fait l'objet de ${plFr(hist.length, 'mise à jour', 'mises à jour')}${sw.length ? `, dont ${plFr(sw.length, 'permutation approuvée', 'permutations approuvées')}` : ''}${hist.some(h => h.override) ? ' ; certaines permutations ont été approuvées par dérogation et doivent être revues' : ''}.`);
    // actions demandées
    const act = [];
    Object.entries(g).forEach(([id, L]) => act.push(`Accorder un jour de repos ${au(crew(id))} dans ${L.length > 1 ? 'chacune des séquences débutant le ' + etList(L.map(a => dFr(a.day))) : 'la séquence débutant le ' + dFr(L[0].day)}.`));
    fr.forEach(a => act.push(`Programmer un vendredi de repos pour ${le(crew(a.crewId))}.`));
    if (rl.length) act.push(`Prévoir une marge sur les ${plFr(rl.length, 'repos situé', 'repos situés')} exactement à la limite, dans la mesure où le programme le permet.`);
    if (tr.simBad.length) act.push(`Vérifier la composition ${tr.simBad.length > 1 ? 'des séances simulateur' : 'de la séance simulateur'} ${etList(tr.simBad.map(x => `du ${dFr(x.day)} à ${heureFr(x.start)} (${anomFr(x.issues[0])})`))}.`);
    other.forEach(a => act.push(`${who(crew(a.crewId))} : ${(REGLE[a.rule] || a.rule).toLowerCase()} le ${dFr(a.day)} - ${detailFr(a)}.`));
    return { P, act };
  }

  function viewAudit() {
    const A = auditData(), st = A.st, M = memoState(), T = memoText(A);
    const today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    setView('Audit du secteur', `
      <div class="memo-tools">
        <label class="f">Destinataire<input class="inp" id="mto" value="${esc(M.to)}"></label>
        <label class="f">Expéditeur (votre nom)<input class="inp" id="mfrom" value="${esc(M.from)}"></label>
        <label class="f">Référence<input class="inp mono" id="mref" value="${esc(M.ref)}"></label>
        <div class="row" style="align-self:end;gap:8px"><button class="btn pri" id="apdf">Exporter en PDF</button></div>
        <label class="f" style="grid-column:1/-1">Observations (ajoutées à la note, facultatif)<textarea class="inp" id="mrem" rows="3" placeholder="Ex. : Le CDB NASRI et l'OPL MANSEUR achèvent leur qualification Q400 en fin de mois.">${esc(M.remarks)}</textarea></label>
      </div>
      <article class="memo" id="memo" lang="fr">
        <header class="lh"><div><div class="co">TASSILI AIRLINES</div><div class="dept">Opérations aériennes · Secteur Q400</div></div><div class="lh-r">NOTE INTERNE</div></header>
        <div class="stripe"></div>
        <div class="mb">
          <table class="mh"><tr><th>Destinataire</th><td id="pto">${esc(M.to)}</td><th>Date</th><td>Alger, le ${today}</td></tr>
            <tr><th>Expéditeur</th><td id="pfrom">${esc(M.from)}</td><th>Réf.</th><td id="pref">${esc(M.ref)}</td></tr>
            <tr><th>Objet</th><td colspan="3"><b>Analyse du programme des équipages Q400 - ${periodeFr()}</b></td></tr></table>
          <p id="pgreet">${esc(M.to)},</p>
          ${T.P.map(x => `<p>${esc(x)}</p>`).join('')}
          ${T.act.length ? `<h4>Actions demandées</h4><ul>${T.act.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
          <div id="premwrap" style="${M.remarks ? '' : 'display:none'}"><h4>Observations</h4><p id="prem">${esc(M.remarks)}</p></div>
          <p>Les éléments chiffrés détaillés figurent en annexe. Je reste à votre disposition pour tout complément d'information.</p>
          <p id="pclose">Veuillez agréer, ${esc(M.to)}, l'expression de mes salutations distinguées.</p>
          <div class="sig"><div class="muted2">Le Chef Secteur Q400</div><div class="sigline"></div><div><b id="pfrom2" style="${/^chef secteur q400$/i.test(M.from.trim()) ? 'display:none' : ''}">${esc(M.from)}</b></div></div>

          <h3 class="annex">Annexe A - Chiffres clés</h3>
          <table class="mt"><thead><tr><th></th><th>Pilotes</th><th>Total bloc</th><th>Moyenne</th><th>Maximum</th><th>Minimum</th><th>Jours de service (moy.)</th><th>Jours de repos (moy.)</th></tr></thead><tbody>
            ${[['Commandants de bord', A.cp], ['Officiers pilotes de ligne', A.fo], ['Ensemble', A.cs]].map(([l, L]) => { const b = L.map(c => st[c.id].blockMin); return `<tr><td>${l}</td><td>${L.length}</td><td>${hFr(A.sum(L, 'blockMin'))}</td><td>${hFr(A.avg(L, 'blockMin'))}</td><td>${hFr(Math.max(...b))}</td><td>${hFr(Math.min(...b))}</td><td>${A.avg(L, 'dutyDays').toFixed(1).replace('.', ',')}</td><td>${A.avg(L, 'daysOff').toFixed(1).replace('.', ',')}</td></tr>`; }).join('')}
          </tbody></table>
          <h3 class="annex">Annexe B - Points à corriger</h3>
          ${A.viol.length ? `<table class="mt"><thead><tr><th>Pilote</th><th>Date</th><th>Règle</th><th>Détail</th></tr></thead><tbody>${A.viol.map(a => `<tr><td>${esc(who(crew(a.crewId)))}</td><td>${dCourt(a.day)}</td><td>${esc(REGLE[a.rule] || a.rule)}</td><td>${esc(detailFr(a))}<div class="calc">${esc(calcFr(a.calc))}</div></td></tr>`).join('')}</tbody></table>` : '<p>Néant.</p>'}
          <h3 class="annex">Annexe C - Activité des instructeurs ${esc(S.instructorRole)}</h3>
          <table class="mt"><thead><tr><th>Instructeur</th><th>Séances simulateur</th><th>Vols de contrôle</th><th>Jours sol</th><th>Bloc</th></tr></thead><tbody>${A.instr.map(x => `<tr><td>${esc(who(x.c))}</td><td>${x.simi}</td><td>${x.fi}</td><td>${x.gnd}</td><td>${hFr(x.blk)}</td></tr>`).join('')}</tbody></table>
          <h3 class="annex">Annexe D - Séances simulateur</h3>
          <table class="mt"><thead><tr><th>Date</th><th>Horaire (UTC)</th><th>Instructeur</th><th>Stagiaires</th><th>Équipage</th><th>Statut</th></tr></thead><tbody>${SIMS.map(x => `<tr><td>${dCourt(x.day)}</td><td>${heureFr(x.start)} - ${heureFr(x.end)}</td><td>${esc(x.instructors.map(y => who(crew(y.id))).join(', ') || '—')}</td><td>${esc(x.trainees.map(y => who(crew(y.id))).join(', ') || '—')}</td><td>${esc(EQUIP[x.crewType] || x.crewType)}</td><td class="${x.complete ? '' : 'bad'}">${x.complete ? 'Complète' : esc(x.issues.map(anomFr).join(', '))}</td></tr>`).join('')}</tbody></table>
          <h3 class="annex">Annexe E - Détail par pilote</h3>
          <table class="mt sm"><thead><tr><th>Pilote</th><th>Matricule</th><th>Bloc</th><th>Service</th><th>Vols</th><th>Jours service</th><th>Jours repos</th><th>Ven. repos</th><th>Réserves</th><th>SIM</th><th>Points</th></tr></thead><tbody>
            ${A.cs.map(c => { const s = st[c.id], nv = A.viol.filter(a => a.crewId === c.id).length; return `<tr><td>${esc(who(c))}${isInstr(c.id) ? ` <span class="tr">${esc(S.instructorRole)}</span>` : ''}</td><td>${c.id}</td><td>${hFr(s.blockMin)}</td><td>${hFr(s.dutyMin)}</td><td>${s.flightDuties}</td><td>${s.dutyDays}</td><td>${s.daysOff}</td><td>${s.fridaysOff.length}</td><td>${s.sby}</td><td>${s.sim}</td><td class="${nv ? 'bad' : ''}">${nv || '–'}</td></tr>`; }).join('')}
          </tbody></table>
          <p class="fine">${esc(reglesFr())} Programme source : ${esc(R.source)}.</p>
        </div>
      </article>`);
    const sync = () => {
      const m = { to: $('#mto').value, from: $('#mfrom').value, ref: $('#mref').value, remarks: $('#mrem').value };
      $('#pto').textContent = m.to; $('#pfrom').textContent = m.from; $('#pfrom2').textContent = m.from; $('#pfrom2').style.display = /^chef secteur q400$/i.test(m.from.trim()) ? 'none' : ''; $('#pref').textContent = m.ref;
      $('#pgreet').textContent = `${m.to},`; $('#pclose').textContent = `Veuillez agréer, ${m.to}, l'expression de mes salutations distinguées.`;
      $('#prem').textContent = m.remarks; $('#premwrap').style.display = m.remarks.trim() ? '' : 'none';
      saveMemo(m);
    };
    ['#mto', '#mfrom', '#mref', '#mrem'].forEach(k => $(k).oninput = sync);
    $('#apdf').onclick = () => { sync(); auditPdf(A, memoState(), T); };
  }
  const reglesFr = () => `Règles appliquées : présentation ${S.reportMin} min avant le départ et fin de service ${S.postMin} min après l'arrivée ; repos minimum de ${S.restBaseH} h à ${S.base} et de ${S.restAwayH} h hors base ; ${S.maxConsecDutyDays} jours de service consécutifs au maximum ; au moins ${S.minFridaysOff} vendredi de repos ; temps de service limité à ${S.duty7MaxH} h sur 7 jours et ${S.duty28MaxH} h sur 28 jours ; heures bloc limitées à ${S.block28MaxH} h sur 28 jours ; les jours TEMP sont comptés comme jours de repos.`;

  function auditPdf(A, M, T) {
    if (!window.jspdf || !window.jspdf.jsPDF) { toast('Module PDF non chargé'); return; }
    const NAVY = [4, 44, 107], GREEN = [139, 180, 12], INK = [28, 30, 36], GREY = [110, 116, 128];
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, H = 297, L = 20, RM = 190, TW = RM - L;
    const st = A.st;
    doc.setFillColor(...NAVY); doc.rect(0, 0, W, 26, 'F');
    doc.setFillColor(...GREEN); doc.rect(0, 26, W, 1.6, 'F');
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('TASSILI AIRLINES', L, 13);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(205, 218, 240); doc.text(pdfTxt('Opérations aériennes  -  Secteur Q400'), L, 19.5);
    doc.setFontSize(9); doc.setTextColor(...GREEN); doc.setFont('helvetica', 'bold'); doc.text('NOTE INTERNE', RM, 13, { align: 'right' });
    let y = 40;
    const today = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const field = (lab, val, x, yy, lw = 24) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(8.6); doc.setTextColor(...NAVY); doc.text(pdfTxt(lab), x, yy); doc.setFont('times', 'normal'); doc.setFontSize(11); doc.setTextColor(...INK); doc.text(pdfTxt(val), x + lw, yy); };
    field('Destinataire', M.to, L, y); field('Date', `Alger, le ${today}`, 122, y, 12); y += 6.5;
    field('Expéditeur', M.from, L, y); field('Réf.', M.ref, 122, y, 12); y += 6.5;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(8.6); doc.setTextColor(...NAVY); doc.text('Objet', L, y);
    doc.setFont('times', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...INK); doc.text(pdfTxt(`Analyse du programme des équipages Q400 - ${periodeFr()}`), L + 24, y);
    y += 4; doc.setDrawColor(...GREEN); doc.setLineWidth(0.5); doc.line(L, y, RM, y); y += 9;
    const para = (txt, opt = {}) => {
      doc.setFont('times', opt.bold ? 'bold' : (opt.italic ? 'italic' : 'normal')); doc.setFontSize(opt.size || 10.8); doc.setTextColor(...(opt.color || INK));
      const lines = doc.splitTextToSize(pdfTxt(txt), opt.w || TW);
      lines.forEach(ln => { if (y > H - 22) { doc.addPage(); y = 22; } doc.text(ln, opt.x || L, y); y += opt.lh || 4.95; });
      y += opt.after == null ? 2.3 : opt.after;
    };
    const head = txt => { if (y > H - 35) { doc.addPage(); y = 22; } y += 1.5; doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(pdfTxt(txt), L, y); y += 6; };
    para(`${M.to},`);
    T.P.forEach(p => para(p));
    if (T.act.length) { head('Actions demandées'); T.act.forEach(a => { if (y > H - 22) { doc.addPage(); y = 22; } doc.setFillColor(...GREEN); doc.circle(L + 1.5, y - 1.3, 0.8, 'F'); para(a, { x: L + 5, w: TW - 5, after: 1 }); }); y += 2; }
    if ((M.remarks || '').trim()) { head('Observations'); para(M.remarks); }
    if (y > H - 58) { doc.addPage(); y = 24; }
    para("Les éléments chiffrés détaillés figurent en annexe. Je reste à votre disposition pour tout complément d'information.");
    para(`Veuillez agréer, ${M.to}, l'expression de mes salutations distinguées.`, { after: 6 });
    doc.setFont('times', 'italic'); doc.setFontSize(10.5); doc.setTextColor(...GREY); doc.text('Le Chef Secteur Q400', 125, y); y += 16;
    doc.setDrawColor(160); doc.setLineWidth(0.3); doc.line(125, y - 4, 185, y - 4);
    if (!/^chef secteur q400$/i.test(M.from.trim())) { doc.setFont('times', 'bold'); doc.setFontSize(11); doc.setTextColor(...INK); doc.text(pdfTxt(M.from), 125, y + 1); }
    // annexes
    const T2 = { theme: 'plain', styles: { font: 'helvetica', fontSize: 8.2, cellPadding: { top: 1.6, bottom: 1.6, left: 2, right: 2 }, textColor: INK, lineColor: [215, 222, 232], lineWidth: { bottom: 0.15 } }, headStyles: { textColor: NAVY, fontStyle: 'bold', lineWidth: { bottom: 0.5 }, lineColor: NAVY }, margin: { left: L, right: W - RM } };
    const sub = t => { if (y > H - 40) { doc.addPage(); y = 22; } doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(pdfTxt(t), L, y); y += 3; };
    if (y < H - 110) { y += 18; doc.setDrawColor(...GREEN); doc.setLineWidth(0.3); doc.line(L, y - 8, RM, y - 8); } else { doc.addPage(); y = 22; }
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text('Annexes', L, y); doc.setFillColor(...GREEN); doc.rect(L, y + 2, 18, 0.9, 'F'); y += 8;
    const dec = v => v.toFixed(1).replace('.', ',');
    sub('A. Chiffres clés');
    doc.autoTable(Object.assign({}, T2, { startY: y, head: [['', 'Pilotes', 'Total bloc', 'Moyenne', 'Maximum', 'Minimum', 'Jours service (moy.)', 'Jours repos (moy.)'].map(pdfTxt)],
      body: [['Commandants de bord', A.cp], ['Officiers pilotes de ligne', A.fo], ['Ensemble', A.cs]].map(([l, Ls]) => { const b = Ls.map(c => st[c.id].blockMin); return [l, Ls.length, hC(A.sum(Ls, 'blockMin')), hC(A.avg(Ls, 'blockMin')), hC(Math.max(...b)), hC(Math.min(...b)), dec(A.avg(Ls, 'dutyDays')), dec(A.avg(Ls, 'daysOff'))].map(pdfTxt); }) }));
    y = doc.lastAutoTable.finalY + 9;
    sub('B. Points à corriger');
    doc.autoTable(Object.assign({}, T2, { startY: y, head: [['Pilote', 'Date', 'Règle', 'Détail'].map(pdfTxt)],
      body: A.viol.length ? A.viol.map(a => [who(crew(a.crewId)), dCourt(a.day), REGLE[a.rule] || a.rule, detailFr(a) + '\n' + calcFr(a.calc)].map(pdfTxt)) : [['Néant', '', '', ''].map(pdfTxt)], columnStyles: { 3: { cellWidth: 88 } } }));
    y = doc.lastAutoTable.finalY + 9;
    sub(`C. Activité des instructeurs ${S.instructorRole}`);
    doc.autoTable(Object.assign({}, T2, { startY: y, head: [['Instructeur', 'Séances simulateur', 'Vols de contrôle', 'Jours sol', 'Bloc'].map(pdfTxt)], body: A.instr.map(x => [who(x.c), x.simi, x.fi, x.gnd, hC(x.blk)]) }));
    y = doc.lastAutoTable.finalY + 9;
    sub('D. Séances simulateur');
    doc.autoTable(Object.assign({}, T2, { startY: y, head: [['Date', 'Horaire (UTC)', 'Instructeur', 'Stagiaires', 'Équipage', 'Statut'].map(pdfTxt)],
      body: SIMS.length ? SIMS.map(x => [dCourt(x.day), `${hrC(x.start)}-${hrC(x.end)}`, x.instructors.map(q => who(crew(q.id))).join(', ') || '-', x.trainees.map(q => who(crew(q.id))).join(', ') || '-', EQUIP[x.crewType] || x.crewType, x.complete ? 'Complète' : x.issues.map(anomFr).join(', ')].map(pdfTxt)) : [['Néant', '', '', '', '', ''].map(pdfTxt)],
      didParseCell: h => { if (h.section === 'body' && h.column.index === 5 && h.cell.raw !== pdfTxt('Complète')) h.cell.styles.textColor = [190, 40, 40]; } }));
    y = doc.lastAutoTable.finalY + 9;
    sub('E. Détail par pilote');
    doc.autoTable(Object.assign({}, T2, { startY: y, head: [['Pilote', 'Matricule', 'Bloc', 'Service', 'Vols', 'Jours service', 'Jours repos', 'Ven. repos', 'Réserves', 'SIM', 'Points'].map(pdfTxt)],
      body: A.cs.map(c => { const s = st[c.id], nv = A.viol.filter(a => a.crewId === c.id).length; return [who(c) + (isInstr(c.id) ? ' (' + S.instructorRole + ')' : ''), c.id, hC(s.blockMin), hC(s.dutyMin), s.flightDuties, s.dutyDays, s.daysOff, s.fridaysOff.length, s.sby, s.sim, nv || '-'].map(pdfTxt); }),
      styles: Object.assign({}, T2.styles, { fontSize: 7.6 }),
      didParseCell: h => { if (h.section === 'body' && h.column.index === 10 && h.cell.raw !== '-') { h.cell.styles.textColor = [190, 40, 40]; h.cell.styles.fontStyle = 'bold'; } } }));
    y = doc.lastAutoTable.finalY + 6;
    if (y > H - 25) { doc.addPage(); y = 22; }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.3); doc.setTextColor(...GREY);
    doc.text(doc.splitTextToSize(pdfTxt(reglesFr()), TW), L, y);
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setDrawColor(...GREEN); doc.setLineWidth(0.3); doc.line(L, H - 12, RM, H - 12); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...GREY); doc.text(pdfTxt(`Tassili Airlines  -  Secteur Q400  -  ${M.ref}`), L, H - 7.5); doc.text(`${i} / ${n}`, RM, H - 7.5, { align: 'right' }); }
    try { doc.save(`Note_Programme_Q400_${R.period.from.slice(0, 7)}.pdf`); toast('PDF téléchargé'); } catch (e) { toast('Téléchargement bloqué ici. Ouvrez l\'application sur GitHub.'); }
  }

  /* ---------- TRAINING ---------- */
  const CATS = ['Flight', 'Simulator', 'Ground training', 'Medical', 'Other code'];
  const CATCOL = { Flight: 'var(--flt)', Simulator: 'var(--sim)', 'Ground training': 'var(--gnd)', Medical: 'var(--sby)', 'Other code': 'var(--muted)' };
  function trainingTable(list, compact) {
    if (!list.length) return '<div class="empty">No training event.</div>';
    return `<div class="scroll"><table class="t"><thead><tr><th>Date</th>${compact ? '' : '<th>Pilot</th>'}<th>Category</th><th>Activity</th><th>Times (Z)</th><th>Role</th>${compact ? '' : '<th>With</th>'}</tr></thead><tbody>
      ${list.map(e => `<tr class="click" data-crew="${e.crewId}" data-day="${e.day}"><td class="mono">${WD[dateOf(e.day).getUTCDay()]} ${fmtDate(e.day)}</td>${compact ? '' : `<td>${esc(e.name)}<div>${rankPill(e.rank, e.crewId)}</div></td>`}
        <td><span style="color:${CATCOL[e.cat]};font-weight:600">${esc(e.cat)}</span></td><td><b class="mono">${esc(e.code)}</b> <span class="muted">${esc(e.type)}</span>${e.route.length ? `<div class="dim mono" style="font-size:11.5px">${esc(e.route.join('·'))}</div>` : ''}</td>
        <td class="mono">${e.start ? hhmm(e.start) + '–' + hhmm(e.end) : '<span class="dim">no times</span>'}</td><td>${esc(e.role)}</td>
        ${compact ? '' : `<td>${e.partners.map(x => `<a href="#/crew/${x.id}">${esc(shortName(x.name))}</a> <span class="dim mono">${RANK[x.rank] ? (x.rank === 'CP' ? 'CPT' : 'F/O') : ''}${x.mark ? ' ' + esc(x.mark) : ''}</span>`).join('<br>')}</td>`}</tr>`).join('')}
    </tbody></table></div>`;
  }
  function simTable(list) {
    if (!list.length) return '<div class="empty">No simulator session.</div>';
    const nm = x => `<a href="#/crew/${x.id}">${esc(shortName(x.name))}</a> <span class="dim mono">${x.rank === 'CP' ? 'CPT' : 'F/O'}</span>`;
    return `<div class="scroll"><table class="t"><thead><tr><th>#</th><th>Date</th><th>Time (Z)</th><th>Instructor (${esc(S.instructorRole)})</th><th>Trainee 1</th><th>Trainee 2</th><th>Crew</th><th>Status</th></tr></thead><tbody>
      ${list.map(x => `<tr><td class="mono dim">${x.id}</td><td class="mono">${WD[dateOf(x.day).getUTCDay()]} ${fmtDate(x.day)}</td><td class="mono">${hhmm(x.start)}–${hhmm(x.end)}</td>
        <td>${x.instructors.map(nm).join('<br>') || '<span class="sev AT LIMIT">none</span>'}</td><td>${x.trainees[0] ? nm(x.trainees[0]) : '<span class="dim">—</span>'}</td><td>${x.trainees.slice(1).map(nm).join('<br>') || '<span class="dim">—</span>'}</td>
        <td>${esc(x.crewType)}</td><td>${x.complete ? '<span class="sev WARNING" style="background:#14372a;color:#5fd6a2">COMPLETE</span>' : x.issues.map(i => `<span class="sev AT LIMIT">${esc(i)}</span>`).join(' ')}</td></tr>`).join('')}
    </tbody></table></div>
    <p class="help">${list.filter(x => x.complete).length} complete · ${['Captain + First Officer', 'Two Captains', 'Two First Officers'].map(t => `${list.filter(x => x.crewType === t).length} ${t.toLowerCase()}`).join(' · ')}</p>`;
  }
  let tf = { cat: 'ALL', p: '' };
  function viewTraining(_, params) {
    if (params.p != null) tf.p = params.p;
    const list = TRN.filter(e => (tf.cat === 'ALL' || e.cat === tf.cat) && (!tf.p || e.crewId === tf.p));
    const cnt = c => TRN.filter(e => e.cat === c).length;
    const trainees = new Set(TRN.filter(e => e.role === 'Trainee').map(e => e.crewId));
    const instr = R.crews.filter(c => isInstr(c.id));
    const iRow = c => {
      const mine = TRN.filter(e => e.crewId === c.id);
      const simi = SIMS.filter(x => x.instructors.some(y => y.id === c.id)).length;
      const fi = mine.filter(e => e.cat === 'Flight' && e.role !== 'Trainee').length;
      const ft = mine.filter(e => e.cat === 'Flight' && e.role === 'Trainee').length;
      const gnd = mine.filter(e => e.cat === 'Ground training').length;
      return `<tr class="click" data-p="${c.id}"><td><b>${esc(c.name)}</b><div>${rankPill(c.rank, c.id)}</div></td><td class="mono">${simi}</td><td class="mono">${fi}</td><td class="mono">${ft}</td><td class="mono">${gnd}</td><td class="mono">${HM(EV.stats[c.id].blockMin)}</td></tr>`;
    };
    // per day load
    const perDay = [...Array(R.period.days).keys()].map(d => CATS.map(cat => TRN.filter(e => e.day === d && e.cat === cat).length));
    const maxD = Math.max(1, ...perDay.map(x => x.reduce((a, b) => a + b, 0)));
    setView('Training', `
      <div class="grid k4">
        ${kpi(TRN.length, 'Training events', `${trainees.size} pilots as trainee`)}
        ${kpi(SIMS.length, 'Simulator sessions', `${SIMS.filter(x => x.complete).length} complete (TRI + 2 trainees) · ${SIMS.filter(x => !x.complete).length} to check`, SIMS.some(x => !x.complete) ? 'alert' : '')}
        ${kpi(TRN.filter(e => e.cat === 'Flight' && e.role !== 'Trainee').length, 'Check / instruction flights', `codes I · C · L · E · ${TRN.filter(e => e.cat === 'Flight').length} pilot entries`)}
        ${kpi(cnt('Ground training'), 'Ground training days', 'QT4, ESET, DGR, CRM, TCAS…')}
        ${kpi(cnt('Medical') + cnt('Other code'), 'Medical & other codes', `${cnt('Medical')} medical · ${cnt('Other code')} other`)}
      </div>
      <div class="grid g2" style="margin-top:14px">
        <div class="card"><h3>Training load per day</h3>
          <div class="cov">${perDay.map((v, d) => `<div class="c" title="${fmtDate(d)}: ${CATS.map((c, i) => v[i] + ' ' + c).join(', ')}">${v.map((n, i) => `<span style="height:${n / maxD * 140}px;background:${CATCOL[CATS[i]]}"></span>`).join('')}</div>`).join('')}</div>
          <div class="covx">${perDay.map((_, d) => `<div class="${isFri(d) ? 'fri' : ''}">${d + 1}</div>`).join('')}</div>
          <div class="legend">${CATS.map(c => `<span><i style="background:${CATCOL[c]}"></i>${c}</span>`).join('')}</div>
        </div>
        <div class="card"><h3>${esc(S.instructorRole)} instructors<span class="sp"></span><a class="btn sm" href="#/settings">Edit list</a></h3>
          ${instr.length ? `<div class="scroll"><table class="t"><thead><tr><th>Instructor</th><th>SIM sessions</th><th>Flights instr.</th><th>Flights trainee</th><th>Ground</th><th>Block</th></tr></thead><tbody>${instr.map(iRow).join('')}</tbody></table></div>` : '<div class="empty">No instructor set. Add them in Settings.</div>'}
        </div>
      </div>
      <div class="card" style="margin-top:14px"><h3>Simulator sessions<span class="sp"></span><span class="dim" style="text-transform:none;letter-spacing:0;font-weight:400">pilots in the simulator at the same time = one session</span></h3>
        ${simTable(tf.p ? SIMS.filter(x => [...x.instructors, ...x.trainees].some(y => y.id === tf.p)) : SIMS)}
      </div>
      <div class="card" style="margin-top:14px">
        <div class="row" style="margin-bottom:12px"><div class="chips">${['ALL', ...CATS].map(c => `<button class="chip ${tf.cat === c ? 'on' : ''}" data-cat="${c}">${c === 'ALL' ? 'All categories' : c}</button>`).join('')}</div>
          <select class="inp" id="tp"><option value="">All pilots</option>${R.crews.map(c => `<option value="${c.id}" ${tf.p === c.id ? 'selected' : ''}>${esc(c.name)} · ${RANK[c.rank] || c.rank}${isInstr(c.id) ? ' · ' + esc(S.instructorRole) : ''}</option>`).join('')}</select>
          <span class="help">Flight marks: upper case = instructor / examiner, lower case = trainee. ${Object.entries(S.flightMarks).map(([k, v]) => `${k} = ${esc(v)}`).join(' · ')}</span></div>
        ${trainingTable(list, false)}
      </div>`);
    document.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { tf.cat = b.dataset.cat; viewTraining(null, {}); });
    $('#tp').onchange = e => { tf.p = e.target.value; viewTraining(null, {}); };
    document.querySelectorAll('tr[data-p]').forEach(tr => tr.onclick = () => { tf.p = tr.dataset.p; viewTraining(null, {}); });
    bindAlertRows();
  }

  /* ---------- SWAPS ---------- */
  let sw = { a: '', b: '', d1: 0, d2: 0, reason: '' };
  function viewSwaps(_, params) {
    if (params.a) { sw.a = params.a; sw.b = ''; }
    if (params.d != null) { sw.d1 = sw.d2 = +params.d; }
    const A = crew(sw.a);
    const opts = (sel, filter) => R.crews.filter(filter).map(c => `<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)} · ${RANK[c.rank] || c.rank}${isInstr(c.id) ? ' · ' + esc(S.instructorRole) : ''} · ${c.id}</option>`).join('');
    const dayOpts = sel => [...Array(R.period.days).keys()].map(i => `<option value="${i}" ${i === sel ? 'selected' : ''}>${WD[dateOf(i).getUTCDay()]} ${fmtDate(i)}</option>`).join('');
    const reqs = Store.swaps();
    setView('Crew swaps (permutations)', `
      <div class="card"><h3>New swap request</h3>
        <div class="formgrid">
          <label class="f">Requesting pilot<select class="inp" id="sa"><option value="">Choose…</option>${opts(sw.a, () => true)}</select></label>
          <label class="f">Swap with (same rank &amp; type)<select class="inp" id="sb"><option value="">Choose…</option>${A ? opts(sw.b, c => c.id !== A.id && c.rank === A.rank && c.type === A.type) : ''}</select></label>
          <label class="f">From<select class="inp" id="s1">${dayOpts(sw.d1)}</select></label>
          <label class="f">To<select class="inp" id="s2">${dayOpts(sw.d2)}</select></label>
          <label class="f" style="grid-column:1/-1">Reason (optional)<input class="inp" id="sr" value="${esc(sw.reason)}" placeholder="e.g. family event, medical appointment"></label>
        </div>
        <div class="row" style="margin-top:14px"><button class="btn pri" id="chk">Check legality</button><span class="help">Both pilots' duties in the chosen days are exchanged. A duty that crosses midnight is always moved whole.</span></div>
        <div id="res"></div>
      </div>
      <div class="card" style="margin-top:14px"><h3>Requests</h3>
        ${reqs.length ? `<div class="scroll"><table class="t"><thead><tr><th>Created</th><th>Pilots</th><th>Days</th><th>Reason</th><th>Check at request</th><th>Status</th><th></th></tr></thead><tbody>
        ${reqs.map(r => `<tr><td class="mono" style="font-size:12px">${new Date(r.created).toLocaleString()}</td><td>${esc(r.aName)} ⇄ ${esc(r.bName)}</td><td class="mono">${fmtDate(r.from)}${r.to !== r.from ? '–' + fmtDate(r.to) : ''}</td><td class="muted">${esc(r.reason || '')}</td><td>${r.newViolations ? `<span class="sev VIOLATION">${r.newViolations} new violation(s)</span>` : '<span class="sev WARNING">legal</span>'}</td><td><span class="pill ${r.status}">${r.status.toUpperCase()}</span>${r.decided ? `<div class="dim mono" style="font-size:11px">${new Date(r.decided).toLocaleDateString()}</div>` : ''}</td>
          <td>${r.status === 'pending' ? `<div class="row" style="gap:6px"><button class="btn sm" data-rc="${r.id}">Re-check</button><button class="btn sm ok" data-ap="${r.id}">Approve</button><button class="btn sm bad" data-rj="${r.id}">Reject</button></div>` : ''}</td></tr>`).join('')}
        </tbody></table></div>` : '<div class="empty">No swap requests yet.</div>'}
      </div>`);
    $('#sa').onchange = e => { sw.a = e.target.value; sw.b = ''; viewSwaps(null, {}); };
    $('#sb').onchange = e => { sw.b = e.target.value; };
    $('#s1').onchange = e => { sw.d1 = +e.target.value; if (sw.d2 < sw.d1) { sw.d2 = sw.d1; $('#s2').value = sw.d2; } };
    $('#s2').onchange = e => { sw.d2 = +e.target.value; };
    $('#sr').oninput = e => { sw.reason = e.target.value; };
    $('#chk').onclick = () => checkSwap(sw.a, sw.b, sw.d1, sw.d2, sw.reason, $('#res'));
    document.querySelectorAll('[data-rc]').forEach(b => b.onclick = () => { const r = reqs.find(x => x.id === b.dataset.rc); sw = { a: r.a, b: r.b, d1: r.from, d2: r.to, reason: r.reason }; viewSwaps(null, {}); checkSwap(r.a, r.b, r.from, r.to, r.reason, $('#res'), r.id); });
    document.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => approveSwap(b.dataset.ap));
    document.querySelectorAll('[data-rj]').forEach(b => b.onclick = () => { const all = Store.swaps(); const r = all.find(x => x.id === b.dataset.rj); r.status = 'rejected'; r.decided = new Date().toISOString(); Store.saveSwaps(all); recompute(); viewSwaps(null, {}); toast('Request rejected'); });
  }

  function simulate(a, b, d1, d2) {
    const res = FTL.swap(R, a, b, d1, d2);
    const after = FTL.evaluate(res.roster, S);
    const key = x => x.rule + '|' + x.msg;
    const pick = (ev, id) => ev.alerts.filter(x => x.crewId === id);
    const per = [a, b].map(id => {
      const bef = pick(EV, id), aft = pick(after, id), bk = new Set(bef.map(key));
      return { id, bef, aft, added: aft.filter(x => !bk.has(key(x))), removed: bef.filter(x => !new Set(aft.map(key)).has(key(x))) };
    });
    return { res, after, per, newViolations: per.reduce((s, p) => s + p.added.filter(x => x.sev === 'VIOLATION').length, 0) };
  }

  function checkSwap(a, b, d1, d2, reason, el, reqId) {
    if (!a || !b) { el.innerHTML = '<p class="help" style="color:var(--red)">Choose both pilots.</p>'; return; }
    let sim;
    try { sim = simulate(a, b, d1, d2); } catch (e) { el.innerHTML = `<p class="help" style="color:var(--red)">${esc(e.message)}</p>`; return; }
    const { res, per, newViolations } = sim;
    const strip = (c, rr) => `<div class="mini">${[...Array(R.period.days).keys()].slice(Math.max(0, res.from - 3), Math.min(R.period.days, res.to + 4)).map(d => { const save = R; R = rr; const ci = cellInfo(rr.crews.find(x => x.id === c), d); R = save; return `<div class="${d >= res.from && d <= res.to ? 'in' : ''}" style="background:var(--${{ flt: 'flt-d', dh: 'flt-d', sby: 'sby-d', sim: 'sim-d', gnd: 'gnd-d', cont: 'flt-d', off: 'panel2', neu: 'panel2' }[ci.cls]})" title="${fmtDate(d)}">${esc(ci.a)}</div>`; }).join('')}</div>`;
    el.innerHTML = `<div style="margin-top:16px">
      ${res.from !== Math.min(d1, d2) || res.to !== Math.max(d1, d2) ? `<p class="help" style="color:var(--amber)">Range extended to ${fmtDate(res.from)}–${fmtDate(res.to)} so that no duty is split at midnight.</p>` : ''}
      <div class="cmp">${per.map(p => { const c = crew(p.id); return `<div class="card" style="background:var(--panel2)"><div class="row">${rankPill(c.rank, c.id)}<b>${esc(c.name)}</b></div>
        <div class="help" style="margin-top:8px">Before</div>${strip(p.id, R)}<div class="help">After</div>${strip(p.id, res.roster)}
        <div style="margin-top:10px">${p.added.length ? p.added.map(x => `<div class="newal" style="margin:6px 0"><span class="sev ${x.sev}">NEW ${x.sev}</span> ${esc(x.rule)} — ${esc(x.msg)}<div class="dim mono" style="font-size:11px">${esc(x.calc)}</div></div>`).join('') : '<div class="help" style="color:#5fd6a2">No new alert.</div>'}
        ${p.removed.length ? `<div class="help" style="margin-top:6px">Cleared: ${p.removed.map(x => esc(x.rule)).join(', ')}</div>` : ''}</div></div>`; }).join('')}</div>
      <div class="row" style="margin-top:14px">
        ${newViolations ? `<span class="sev VIOLATION" style="font-size:12px">${newViolations} new violation(s) — approval needs an override</span>` : '<span class="sev WARNING" style="font-size:12px">Swap is within limits</span>'}
        <span style="flex:1"></span>
        ${reqId ? '' : '<button class="btn" id="sub">Save as pending request</button>'}
        <button class="btn ok" id="app">Approve &amp; apply now</button>
      </div></div>`;
    const ca = crew(a), cb = crew(b);
    if (!reqId) $('#sub').onclick = () => { Store.addSwap({ a, b, aName: ca.name, bName: cb.name, from: res.from, to: res.to, reason, newViolations }); recompute(); sw = { a: '', b: '', d1: 0, d2: 0, reason: '' }; viewSwaps(null, {}); toast('Request saved'); };
    $('#app').onclick = () => {
      if (reqId) return approveSwap(reqId);
      Store.addSwap({ a, b, aName: ca.name, bName: cb.name, from: res.from, to: res.to, reason, newViolations });
      approveSwap(Store.swaps()[0].id);
    };
  }

  async function approveSwap(id) {
    const all = Store.swaps(), r = all.find(x => x.id === id);
    let sim;
    try { sim = simulate(r.a, r.b, r.from, r.to); } catch (e) { toast(e.message); return; }
    if (sim.newViolations && !(await ask(`This swap creates ${sim.newViolations} new violation(s):\n\n${sim.per.flatMap(p => p.added.filter(x => x.sev === 'VIOLATION').map(x => '• ' + x.name + ': ' + x.rule + ' — ' + x.msg)).join('\n')}\n\nApprove anyway (override)?`, 'Approve with override'))) return;
    const before = R;
    const changes = FTL.diff(before, sim.res.roster);
    Store.saveRoster(sim.res.roster);
    Store.addHistory({ type: 'swap', source: `${r.aName} ⇄ ${r.bName}`, changes, snapshot: before, override: !!sim.newViolations });
    r.status = 'approved'; r.decided = new Date().toISOString(); r.override = !!sim.newViolations;
    Store.saveSwaps(all);
    recompute(); sw = { a: '', b: '', d1: 0, d2: 0, reason: '' }; viewSwaps(null, {}); toast('Swap applied to the roster');
  }

  /* ---------- IMPORT ---------- */
  let pending = null;
  function viewImport() {
    const hist = Store.history();
    setView('Daily roster update', `
      <label class="drop" id="drop"><input type="file" id="file" accept="application/pdf" hidden><b>Drop the new AIMS crew schedule PDF here</b><span class="muted">or click to choose · "Crew Schedule – Flight Details Narrow Format" · the new roster replaces the current one completely · read on this device, nothing is uploaded</span></label>
      <div id="prev"></div>
      <div class="card" style="margin-top:14px"><h3>Update history</h3>
        ${hist.length ? `<div class="scroll"><table class="t"><thead><tr><th>When</th><th>Type</th><th>Source</th><th>Changes</th><th></th></tr></thead><tbody>
        ${hist.map(h => `<tr><td class="mono" style="font-size:12px">${new Date(h.at).toLocaleString()}</td><td>${h.type === 'swap' ? 'Swap' : h.type === 'rollback' ? 'Rollback' : 'PDF import'}${h.override ? ' <span class="sev VIOLATION">override</span>' : ''}</td><td>${esc(h.source || '')}</td><td>${h.summary ? esc(h.summary) : `<a href="#" data-hc="${h.id}">${(h.changes || []).length} change(s)</a>`}</td><td>${h.snapshot ? `<button class="btn sm" data-rb="${h.id}">Undo (restore before)</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">No updates yet.</div>'}
      </div>`);
    const drop = $('#drop'), file = $('#file');
    file.onchange = () => file.files[0] && handlePdf(file.files[0]);
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) handlePdf(f); });
    document.querySelectorAll('[data-hc]').forEach(a => a.onclick = e => { e.preventDefault(); const h = hist.find(x => x.id === a.dataset.hc); openDrawer('Changes', esc(h.source || ''), changesTable(h.changes || [])); });
    document.querySelectorAll('[data-rb]').forEach(b => b.onclick = async () => {
      const h = hist.find(x => x.id === b.dataset.rb);
      if (!(await ask('Restore the roster as it was before this update? Later updates will be undone too.', 'Restore'))) return;
      const cur = R; Store.saveRoster(h.snapshot);
      Store.addHistory({ type: 'rollback', source: 'Restored state before ' + new Date(h.at).toLocaleString(), changes: FTL.diff(cur, h.snapshot), snapshot: cur });
      recompute(); viewImport(); toast('Roster restored');
    });
  }
  async function handlePdf(f) {
    const el = $('#prev');
    el.innerHTML = '<div class="card" style="margin-top:14px">Reading PDF…</div>';
    try {
      if (!window.pdfjsLib) throw new Error('PDF engine not loaded (check your internet connection).');
      const nr = await AIMSParser.parseFile(f);
      if (!nr.crews.length) throw new Error('No crew rows found. Is this the "Flight Details – Narrow Format" export?');
      const ev = FTL.evaluate(nr, S);
      const mism = nr.crews.filter(c => { const b = c.acts.reduce((s, a) => s + a.block, 0); const [h, m] = c.aimsBlock.split(':').map(Number); return b !== h * 60 + m; });
      const changes = R ? FTL.diff(R, nr) : [];
      const samePeriod = R && R.period.from === nr.period.from;
      pending = { nr, changes };
      el.innerHTML = `<div class="card" style="margin-top:14px"><h3>Preview — ${esc(f.name)}</h3>
        <div class="grid k4" style="margin-bottom:14px">
          ${kpi(nr.crews.length, 'Pilots read', `${nr.crews.filter(c => c.rank === 'CP').length} Captains · ${nr.crews.filter(c => c.rank === 'FO').length} First Officers`)}
          ${kpi(`${nr.period.from.slice(8)}/${nr.period.from.slice(5, 7)}–${nr.period.to.slice(8)}/${nr.period.to.slice(5, 7)}`, 'Period', nr.timesUTC ? 'times in UTC' : 'time basis not found')}
          ${kpi(mism.length ? mism.length : '✓', 'Block check vs AIMS', mism.length ? 'pilot(s) differ — check before applying' : 'all totals match', mism.length ? 'alert' : '')}
          ${kpi(samePeriod ? changes.length : 'new', 'Changes', samePeriod ? 'vs current roster' : 'different period: replaces roster')}
          ${kpi(ev.alerts.filter(a => a.sev === 'VIOLATION').length, 'Violations', `${ev.alerts.length} alerts`, ev.alerts.some(a => a.sev === 'VIOLATION') ? 'alert' : '')}
        </div>
        ${mism.length ? `<p class="help" style="color:var(--red)">Block totals differ for: ${mism.map(c => esc(c.name)).join(', ')}</p>` : ''}
        ${samePeriod ? changesTable(changes.slice(0, 200)) + (changes.length > 200 ? `<p class="help">…and ${changes.length - 200} more</p>` : '') : ''}
        <div class="row" style="margin-top:14px"><button class="btn pri" id="apply">Replace roster with this PDF</button><button class="btn" id="cancel">Cancel</button></div></div>`;
      $('#apply').onclick = async () => {
        if (R && !(await ask(`Replace the current roster (${fmtDate(0)}–${fmtDate(R.period.days - 1)}/${R.period.to.slice(0, 4)}, ${R.crews.length} pilots) with ${f.name}?\n\nAll old roster data will be erased: duties, swap requests and update history. Your settings and instructor list are kept.`, 'Replace roster'))) return;
        const n = pending.nr;
        Store.replaceRoster(n, f.name, `${n.crews.length} pilots · ${n.period.from} to ${n.period.to}${samePeriod ? ` · ${pending.changes.length} changes vs previous` : ''}`);
        pending = null;
        rf = { rank: 'ALL', q: '', onlyAlerts: false, hl: '' }; af = { sev: 'ALL', rule: 'ALL' }; tf = { cat: 'ALL', p: '' }; sw = { a: '', b: '', d1: 0, d2: 0, reason: '' };
        recompute(); toast(`New roster loaded: ${n.crews.length} pilots`); location.hash = '#/roster';
      };
      $('#cancel').onclick = () => { pending = null; el.innerHTML = ''; };
    } catch (e) {
      console.error(e);
      el.innerHTML = `<div class="card" style="margin-top:14px;border-color:#6b2c2c"><b style="color:var(--red)">Could not read this PDF</b><p class="help">${esc(e.message)}</p></div>`;
    }
  }

  /* ---------- SETTINGS ---------- */
  function viewSettings() {
    const num = (k, l, h) => `<label class="f">${l}<input class="inp mono" type="number" step="any" data-k="${k}" value="${S[k]}">${h ? `<span class="help">${h}</span>` : ''}</label>`;
    setView('Settings & rules', `
      <div class="card"><h3>Duty definition</h3><div class="formgrid">
        <label class="f">Home base<input class="inp mono" data-k="base" data-t="s" value="${esc(S.base)}"></label>
        ${num('tzOffsetH', 'Local time offset (h)', 'ALG = +1')}
        ${num('reportMin', 'Report before STD (min)')}${num('postMin', 'Release after STA (min)')}${num('dhPostMin', 'Release after positioning (min)')}
        <label class="f">Standby<select class="inp" data-k="sbyIsDuty" data-t="b"><option value="true" ${S.sbyIsDuty ? 'selected' : ''}>counts as duty</option><option value="false" ${!S.sbyIsDuty ? 'selected' : ''}>does not count</option></select></label>
      </div></div>
      <div class="card" style="margin-top:14px"><h3>Limits</h3><div class="formgrid">
        ${num('restBaseH', 'Min rest at base (h)')}${num('restAwayH', 'Min rest away from base (h)')}${num('warnMarginMin', 'Warning margin (min)')}
        ${num('maxConsecDutyDays', 'Max consecutive duty days')}${num('minFridaysOff', 'Min Fridays off per roster')}
        ${num('fdpBaseH', 'FDP base (h)')}${num('fdpPerSectorMin', 'FDP reduction per sector (min)')}${num('fdpFreeSectors', 'Sectors before reduction')}${num('fdpMinH', 'FDP minimum (h)')}
        ${num('duty7MaxH', 'Max duty / 7 days (h)')}${num('duty28MaxH', 'Max duty / 28 days (h)')}${num('block28MaxH', 'Max block / 28 days (h)')}
      </div></div>
      <div class="card" style="margin-top:14px"><h3>Roster codes</h3><div class="formgrid">
        <label class="f" style="grid-column:span 2">Day-off codes<input class="inp mono" data-k="offCodes" data-t="l" value="${esc(S.offCodes.join(', '))}"><span class="help">Count as days off (and for the Friday rule).</span></label>
        <label class="f" style="grid-column:span 2">Neutral codes<input class="inp mono" data-k="neutralCodes" data-t="l" value="${esc(S.neutralCodes.join(', '))}"><span class="help">Neither duty nor day off. Every other code (VM, DGR, QT4, ESET, OWN…) counts as a duty day.</span></label>
      </div></div>
      <div class="card" style="margin-top:14px"><h3>Instructors &amp; training</h3><div class="formgrid">
        <label class="f">Instructor title<input class="inp mono" data-k="instructorRole" data-t="s" value="${esc(S.instructorRole)}"></label>
        <label class="f" style="grid-column:span 2">Simulator codes<input class="inp mono" data-k="simCodes" data-t="l" value="${esc(S.simCodes.join(', '))}"><span class="help">A code ending in I (SIMI) = instructor seat.</span></label>
        <label class="f" style="grid-column:1/-1">Ground training codes<input class="inp mono" data-k="trainingCodes" data-t="l" value="${esc(S.trainingCodes.join(', '))}"></label>
        <label class="f" style="grid-column:span 2">Medical codes<input class="inp mono" data-k="medicalCodes" data-t="l" value="${esc(S.medicalCodes.join(', '))}"></label>
        <label class="f" style="grid-column:span 2">Codes left out of training<input class="inp mono" data-k="otherIgnore" data-t="l" value="${esc(S.otherIgnore.join(', '))}"></label>
      </div>
      <div class="help" style="margin:14px 0 8px">Pilots holding the ${esc(S.instructorRole)} qualification</div>
      <div class="chips" id="instr">${R ? R.crews.filter(c => c.rank === 'CP').map(c => `<label class="chip ${isInstr(c.id) ? 'on' : ''}" style="display:flex;gap:6px;align-items:center"><input type="checkbox" value="${c.id}" ${isInstr(c.id) ? 'checked' : ''} style="margin:0">${esc(c.name)}</label>`).join('') : ''}</div></div>
      <div class="row" style="margin-top:14px"><button class="btn pri" id="save">Save &amp; recalculate</button><button class="btn" id="def">Restore defaults</button><span style="flex:1"></span>
        <button class="btn" id="exp">Export backup (JSON)</button><label class="btn">Import backup<input type="file" id="imp" accept="application/json" hidden></label><button class="btn bad" id="rst">Reset all data</button></div>`);
    $('#save').onclick = () => {
      const o = {};
      document.querySelectorAll('[data-k]').forEach(el => { const k = el.dataset.k, t = el.dataset.t; o[k] = t === 's' ? el.value.trim() : t === 'b' ? el.value === 'true' : t === 'l' ? el.value.split(',').map(x => x.trim().toUpperCase()).filter(Boolean) : Number(el.value); });
      const ib = document.querySelectorAll('#instr input'); if (ib.length) o.instructorIds = [...ib].filter(x => x.checked).map(x => x.value);
      Store.saveSettings(o); recompute(); viewSettings(); toast('Settings saved — alerts recalculated');
    };
    $('#def').onclick = () => { Store.saveSettings({}); recompute(); viewSettings(); toast('Defaults restored'); };
    $('#exp').onclick = () => download('q400-crew-backup.json', 'application/json', JSON.stringify(Store.exportAll()));
    $('#imp').onchange = async e => { try { Store.importAll(JSON.parse(await e.target.files[0].text())); recompute(); toast('Backup imported'); viewSettings(); } catch (er) { toast('Invalid backup file'); } };
    $('#rst').onclick = async () => { if (await ask('Delete the stored roster, history, swaps and settings? The sample roster will be loaded again.', 'Delete all')) { Store.reset(); recompute(); location.hash = '#/dashboard'; render(); } };
  }

  function download(name, type, data) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

  window.addEventListener('hashchange', render);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });
  /* ---------- password lock ---------- */
  const b64 = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
  async function decryptRoster(pw) {
    const E = window.ENC_ROSTER;
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(E.salt), iterations: E.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(E.iv) }, key, b64(E.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }
  function start() {
    if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.js', location.href).href;
    const net = () => { const el = $('#net'); if (el) { el.textContent = navigator.onLine ? '' : 'Offline'; el.style.display = navigator.onLine ? 'none' : ''; } };
    addEventListener('online', net); addEventListener('offline', net); net();
    $('#importBtn').onclick = () => { location.hash = '#/import'; };
    recompute(); render();
  }
  function lock() {
    const el = document.createElement('div');
    el.className = 'lock';
    el.innerHTML = `<form class="box" id="lockf" autocomplete="off"><div class="brand" style="padding:0 0 18px"><div class="mark"><span>Q400</span><span>CS</span></div><div><b>Q400 CS</b><small>Chef Secteur · DHC-8-400 · ALG</small></div></div>
      <label class="f">Password<input class="inp mono" id="lockpw" type="password" inputmode="numeric" autofocus style="font-size:18px;letter-spacing:3px"></label>
      <div class="help" id="lockmsg" style="min-height:20px;margin:8px 0"></div><button class="btn pri" style="width:100%">Unlock</button></form>`;
    document.body.appendChild(el);
    $('#lockpw').focus();
    $('#lockf').onsubmit = async e => {
      e.preventDefault();
      const msg = $('#lockmsg'); msg.style.color = ''; msg.textContent = 'Checking…';
      try {
        window.SAMPLE_ROSTER = await decryptRoster($('#lockpw').value);
        el.remove(); start();
      } catch (er) { msg.style.color = 'var(--red)'; msg.textContent = 'Wrong password.'; $('#lockpw').select(); }
    };
  }
  document.addEventListener('DOMContentLoaded', () => { if (window.ENC_ROSTER) lock(); else start(); });
  // Offline: cache every file of the app (works on https sites such as GitHub Pages)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').then(reg => {
        if (!navigator.serviceWorker.controller) reg.addEventListener('updatefound', () => { const w = reg.installing; w && w.addEventListener('statechange', () => { if (w.state === 'activated') toast('Ready to use offline'); }); });
      }).catch(() => { /* not allowed here (e.g. inside a preview frame) */ });
    });
  }
})();
