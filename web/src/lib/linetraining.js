/* Line training (LIFUS) from the AIMS training letters printed above the duty codes:
   L / l = line training (on the instructor's line and on the trainee's line), S / s = safety pilot.
   The role comes from who the pilot is (instructor list), not from capital or small letter.
   A flight is identified by day + first flight number + start time, as AIMS prints it on every crew member's line. */
const DAY = 864e5;
const two = n => String(n).padStart(2, '0');
const name = c => c ? c.name.split(',')[0].trim() : '—';

export function lineTraining(R, S) {
  const instr = new Set(S.instructorIds || []);
  const limit = S.lineSafetySectors || 8;
  const groups = new Map();                       // flight key -> { L: [], S: [], all: [] }
  const key = a => `${a.day}|${a.flt}|${a.start}`;
  for (const c of R.crews) for (const a of c.acts) {
    if (a.kind !== 'FLT') continue;
    const k = key(a);
    if (!groups.has(k)) groups.set(k, { act: a, L: [], S: [], all: [] });
    const g = groups.get(k);
    g.all.push({ c, a });
    const m = (a.mark || '').toUpperCase();
    if (m === 'L') g.L.push({ c, a });
    if (m === 'S') g.S.push({ c, a });
  }
  const issues = [], sessions = [];
  for (const [k, g] of groups) {
    if (!g.L.length && !g.S.length) continue;
    const ins = g.L.filter(x => instr.has(x.c.id)), trn = g.L.filter(x => !instr.has(x.c.id));
    // two instructors with L on the same flight: the one marked in small letter is the trainee (instructor upgrade)
    if (!trn.length && ins.length > 1) { const small = ins.find(x => x.a.mark === 'l'); if (small) { trn.push(small); ins.splice(ins.indexOf(small), 1); } }
    const a = g.act, marked = new Set([...g.L, ...g.S].map(x => x.c.id)), others = g.all.filter(x => !marked.has(x.c.id) && !x.a.dh);
    const flt = { day: a.day, flt: a.flt, start: a.start, end: a.end, route: a.route, sectors: Math.max(1, a.route.length - 1) };
    if (trn.length && !ins.length) issues.push({ lvl: 'error', day: a.day, flt: a.flt, t: `${trn.map(x => name(x.c)).join(', ')} (trainee, L) on ${a.flt} without an instructor marked L on the same flight${others.length ? ` — crew on that flight: ${others.map(x => name(x.c)).join(', ')}` : ''}` });
    if (ins.length && !trn.length) issues.push({ lvl: 'error', day: a.day, flt: a.flt, t: `${ins.map(x => name(x.c)).join(', ')} (instructor, L) on ${a.flt} without a trainee marked L on the same flight` });
    if (g.S.length && !g.L.length) issues.push({ lvl: 'warn', day: a.day, flt: a.flt, t: `${g.S.map(x => name(x.c)).join(', ')} (safety pilot, S) on ${a.flt} with no line training on that flight` });
    for (const t of trn) sessions.push({ ...flt, trainee: t.c, instructor: ins[0] ? ins[0].c : null, safety: g.S.map(x => x.c), dh: t.a.dh });
  }
  // per trainee, in date order, with the running sector count
  const byTrainee = new Map();
  for (const s of sessions.sort((x, y) => Date.parse(x.start) - Date.parse(y.start))) {
    if (!byTrainee.has(s.trainee.id)) byTrainee.set(s.trainee.id, { trainee: s.trainee, sessions: [] });
    byTrainee.get(s.trainee.id).sessions.push(s);
  }
  const trainees = [...byTrainee.values()].map(T => {
    let n = 0, reached = null;
    for (const s of T.sessions) { s.before = n; n += s.sectors; s.total = n; if (!reached && n >= limit) { reached = s; const k = limit - s.before; s.limitLeg = `${s.route[k - 1]}-${s.route[k]}`; } }
    const after = reached ? T.sessions.slice(T.sessions.indexOf(reached) + 1) : [];
    const instructors = [...new Set(T.sessions.map(s => s.instructor && s.instructor.id).filter(Boolean))].map(id => R.crews.find(c => c.id === id));
    return { ...T, sectors: n, limit, start: T.sessions[0], reached, after, safetyAfter: after.filter(s => s.safety.length), instructors,
      withSafety: T.sessions.filter(s => s.safety.length).reduce((x, s) => x + s.sectors, 0) };
  });
  const alerts = trainees.filter(t => t.reached).map(t => ({ trainee: t.trainee, at: t.reached, instructor: t.reached.instructor, safetyAfter: t.safetyAfter.length }));
  return { trainees, issues: issues.sort((a, b) => a.day - b.day), alerts, limit };
}

/* ---------- messages (French, administrative) ---------- */
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const dFr = iso => { const d = new Date(Date.parse(iso) + 36e5); return `${JOURS[d.getUTCDay()]} ${d.getUTCDate()} ${MOIS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const hZ = iso => iso ? new Date(iso).toISOString().slice(11, 16).replace(':', 'h') : '';
const full = c => c ? `${c.rank === 'CP' ? 'CDB' : 'OPL'} ${c.name.replace(/,/, '').replace(/\s+/g, ' ').trim()} (${c.id})` : 'à désigner';
// every session names its instructor (or says none is programmed) and the safety pilot when there is one
const line = s => `- ${dFr(s.start)} : vol ${s.flt} ${s.route.join('-')} (${s.sectors} étape${s.sectors > 1 ? 's' : ''}), départ ${hZ(s.start)} TU, instructeur ${s.instructor ? full(s.instructor) : 'NON PROGRAMME - à désigner'}${s.safety.length ? `, pilote de sécurité ${full(s.safety[0])}` : ''}`;
const listFr = a => a.length < 2 ? (a[0] || '') : `${a.slice(0, -1).join(', ')} et ${a[a.length - 1]}`;
const insList = t => listFr(t.instructors.map(full));
const noIns = t => t.sessions.filter(s => !s.instructor);
const noInsTxt = t => noIns(t).length ? `Attention : aucun instructeur n'est programmé sur ${noIns(t).length > 1 ? 'les vols' : 'le vol'} ${listFr(noIns(t).map(s => `${s.flt} du ${dFr(s.start)}`))} ; la programmation sera corrigée.` : '';

export function msgTrainee(t, sender) {
  const s0 = t.start;
  return [`Objet : début de votre entraînement en ligne Q400`, '', `${t.trainee.rank === 'CP' ? 'Commandant' : 'Monsieur'},`, '',
    `J'ai l'honneur de vous informer que votre entraînement en ligne sur Q400 débutera le ${dFr(s0.start)}, sur le vol ${s0.flt} ${s0.route.join('-')}${s0.safety.length ? `, avec ${full(s0.safety[0])} en qualité de pilote de sécurité` : ''}.`,
    t.instructors.length ? `${t.instructors.length > 1 ? 'Les instructeurs programmés avec vous sont' : "L'instructeur programmé avec vous est"} : ${insList(t)}.` : "Aucun instructeur n'est encore programmé.", '',
    `Les séances programmées à ce jour sont les suivantes :`, ...t.sessions.map(line), '',
    ...(noInsTxt(t) ? [noInsTxt(t), ''] : []),
    `Total programmé : ${t.sectors} étape${t.sectors > 1 ? 's' : ''}. Je vous prie de vous présenter ${S_REPORT} avant chaque départ, muni de vos documents de vol et de votre dossier d'entraînement.`, '',
    `Veuillez agréer, ${t.trainee.rank === 'CP' ? 'Commandant' : 'Monsieur'}, l'expression de mes salutations distinguées.`, '', sender || 'Le Chef Secteur Q400'].join('\n');
}
const S_REPORT = '75 minutes';

export function msgInstructor(t, ins, sender) {
  const mine = t.sessions.filter(s => s.instructor && s.instructor.id === ins.id);
  return [`Objet : désignation instructeur - entraînement en ligne de ${full(t.trainee)}`, '', 'Commandant,', '',
    `J'ai l'honneur de vous informer que vous êtes désigné instructeur pour l'entraînement en ligne de ${full(t.trainee)}, qui débutera le ${dFr(t.start.start)} sur le vol ${t.start.flt} ${t.start.route.join('-')}.`,
    t.instructors.length > 1 ? `Cet entraînement est assuré conjointement par ${insList(t)}.` : '', '',
    `Vos séances avec le stagiaire (${mine.reduce((x, s) => x + s.sectors, 0)} étapes) :`, ...mine.map(line), '',
    ...(t.sessions.length > mine.length ? [`Programme complet de l'entraînement (${t.sectors} étapes) :`, ...t.sessions.map(line), ''] : []),
    ...(noInsTxt(t) ? [noInsTxt(t), ''] : []),
    `À l'issue de ${t.limit} étapes, je vous remercie de me faire connaître votre décision quant au maintien ou non du pilote de sécurité.`, '',
    'Veuillez agréer, Commandant, l\'expression de mes salutations distinguées.', '', sender || 'Le Chef Secteur Q400'].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
}

export function msgConfirm(t, sender) {
  const at = t.reached, next = t.after;
  return [`Objet : ${t.trainee.name.split(',')[0].trim()} - ${t.limit} étapes d'entraînement en ligne atteintes - pilote de sécurité`,
    t.instructors.length ? `A : ${insList(t)}` : '', '', t.instructors.length > 1 ? 'Commandants,' : 'Commandant,', '',
    `Le stagiaire ${full(t.trainee)} atteindra sa ${t.limit}e étape d'entraînement en ligne le ${dFr(at.start)}, sur le vol ${at.flt} (étape ${at.limitLeg}), soit ${at.total} étapes à l'issue de cette rotation ${at.route.join('-')}.`,
    t.withSafety ? `Un pilote de sécurité a été programmé sur ${t.withSafety} des ${t.sectors} étapes prévues à ce jour.` : `Aucun pilote de sécurité n'est programmé sur les étapes prévues à ce jour.`, '',
    `Séances effectuées ou programmées jusqu'à cette étape :`, ...t.sessions.slice(0, t.sessions.indexOf(at) + 1).map(line), '',
    next.length ? `Les prochaines séances programmées sont :\n${next.map(line).join('\n')}` : `Aucune autre séance n'est programmée à ce jour.`, '',
    ...(noInsTxt(t) ? [noInsTxt(t), ''] : []),
    `Je vous remercie de bien vouloir me confirmer ${t.instructors.length > 1 ? 'votre décision commune' : 'votre décision'} :`,
    `- maintien du pilote de sécurité pour les prochaines étapes, ou`,
    `- poursuite de l'entraînement avec le stagiaire sans pilote de sécurité.`, '',
    `Votre réponse me permettra de faire ajuster la programmation en conséquence.`, '',
    `Veuillez agréer, ${t.instructors.length > 1 ? 'Commandants' : 'Commandant'}, l'expression de mes salutations distinguées.`, '', sender || 'Le Chef Secteur Q400'].filter((x, i, a) => !(x === '' && a[i - 1] === '')).join('\n');
}
