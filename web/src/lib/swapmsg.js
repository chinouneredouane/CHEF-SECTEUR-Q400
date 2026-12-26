/* Swap helpers: describe a pilot's programme over a range of days and write the request
   to the Programming Department (French administrative style or English). */
import { hhmm } from './fmt';

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CODE_FR = { RLH: 'repos (RLH)', ROFF: 'repos demandé (ROFF)', TEMP: 'repos - attente licence (TEMP)', AVLB: 'disponible (AVLB)', VM: 'visite médicale (VM)' };
const CODE_EN = { RLH: 'day off (RLH)', ROFF: 'requested day off (ROFF)', TEMP: 'off - awaiting licence (TEMP)', AVLB: 'available (AVLB)', VM: 'medical (VM)' };

export const pilotName = c => { const [sn, gv = ''] = c.name.split(','); return `${sn.trim().toUpperCase()} ${gv.trim().split(/\s+/).map(w => w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : '').join(' ')}`.trim(); };
export const title = (c, fr) => (c.rank === 'CP' ? (fr ? 'CDB' : 'Capt.') : (fr ? 'OPL' : 'F/O'));

/* One line per day: flights with route and times, standby, simulator or roster code */
export function programme(R, c, from, to, fr) {
  const t0 = Date.parse(R.period.from + 'T00:00:00Z');
  const dd = d => { const x = new Date(t0 + d * 864e5); return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}`; };
  const lines = [];
  for (let d = from; d <= to; d++) {
    const acts = c.acts.filter(a => a.day === d);
    let txt;
    if (acts.length) txt = acts.map(a => a.kind === 'FLT'
      ? `${fr ? 'rotation' : 'rotation'} ${a.flt}${a.dh ? (fr ? ' (mise en place)' : ' (positioning)') : ''} ${a.route.join('-')} ${hhmm(a.start)}-${a.end ? hhmm(a.end) : '…'} UTC${a.end && new Date(a.end).getUTCDate() !== new Date(a.start).getUTCDate() ? ' (+1)' : ''}`
      : a.kind === 'SBY' ? `${fr ? 'réserve' : 'standby'} ${hhmm(a.start)}-${hhmm(a.end)} UTC` : `${a.kind} ${hhmm(a.start)}-${hhmm(a.end)} UTC`).join(' + ');
    else {
      const k = (c.codes[d] || '').split(' ')[0];
      if (k === '>' || k === '/') txt = fr ? 'suite de la rotation de la veille' : 'end of previous day rotation';
      else txt = k ? ((fr ? CODE_FR : CODE_EN)[k] || k) : (fr ? 'aucune activité' : 'no activity');
    }
    lines.push(`${dd(d)} : ${txt}`);
  }
  return lines;
}

export function datesText(R, from, to, fr) {
  const t0 = Date.parse(R.period.from + 'T00:00:00Z');
  const D = d => new Date(t0 + d * 864e5);
  const one = d => { const x = D(d); return fr ? `${x.getUTCDate() === 1 ? '1er' : x.getUTCDate()} ${MOIS[x.getUTCMonth()]} ${x.getUTCFullYear()}` : `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };
  if (from === to) return fr ? `le ${one(from)}` : `on ${one(from)}`;
  return fr ? `du ${one(from)} au ${one(to)}` : `from ${one(from)} to ${one(to)}`;
}

/* Request to the Programming Department */
export function swapMessage({ R, before, after, a, b, from, to, newViolations, added, blocked, reason, sender, fr }) {
  const A = before.crews.find(x => x.id === a), B = before.crews.find(x => x.id === b);
  const A2 = after.crews.find(x => x.id === a), B2 = after.crews.find(x => x.id === b);
  const who = c => `${title(c, fr)} ${pilotName(c)} (${fr ? 'matricule' : 'staff ID'} ${c.id})`;
  const block = (c, c2) => fr
    ? [`- ${who(c)}`, `  Programme actuel :`, ...programme(R, c, from, to, true).map(l => `    ${l}`), `  Après permutation :`, ...programme(R, c2, from, to, true).map(l => `    ${l}`)].join('\n')
    : [`- ${who(c)}`, `  Current programme:`, ...programme(R, c, from, to, false).map(l => `    ${l}`), `  After the swap:`, ...programme(R, c2, from, to, false).map(l => `    ${l}`)].join('\n');
  const flights = [...new Set([A, B].flatMap(c => c.acts.filter(x => x.day >= from && x.day <= to && x.kind === 'FLT').map(x => x.flt)))];
  const rot = flights.length ? flights.join(' / ') : (fr ? 'programme' : 'roster');
  const dates = datesText(R, from, to, fr);
  const S = sender || 'Chef Secteur Q400';
  if (fr) {
    const ctl = newViolations
      ? `Attention : cette permutation génère ${newViolations} nouvelle(s) infraction(s) ou indisponibilité(s) (${[...added.filter(x => x.sev === 'VIOLATION').map(x => x.rule), ...(blocked || []).map(() => 'activité personnelle ou poste incompatible')].join(', ')}). Une dérogation est nécessaire.`
      : `Contrôle effectué : la permutation ne génère aucune nouvelle infraction aux limitations de temps de vol, de service et de repos.`;
    return [
      `Objet : Demande de permutation - ${rot} - ${dates}`,
      ``,
      `À l'attention du Département Programmation,`,
      ``,
      `Après vérification du programme et confirmation de la faisabilité de la permutation, je vous prie de bien vouloir procéder à la permutation suivante, ${dates} :`,
      ``,
      block(A, A2),
      ``,
      block(B, B2),
      ``,
      ctl,
      reason ? `Motif : ${reason}` : null,
      ``,
      `Je vous remercie par avance et reste à votre disposition pour tout complément d'information.`,
      ``,
      `Cordialement,`,
      `Le Chef Secteur Q400`,
      S.toLowerCase() === 'chef secteur q400' ? null : S
    ].filter(x => x !== null).join('\n');
  }
  const ctl = newViolations
    ? `Note: this swap creates ${newViolations} new breach(es) or unavailability (${[...added.filter(x => x.sev === 'VIOLATION').map(x => x.rule), ...(blocked || []).map(() => 'personal activity or station mismatch')].join(', ')}). A waiver is required.`
    : `Check done: the swap creates no new breach of flight time, duty or rest limitations.`;
  return [
    `Subject: Crew swap request - ${rot} - ${dates}`,
    ``,
    `To the Programming Department,`,
    ``,
    `After checking the programme and confirming that the swap is possible, I kindly ask you to proceed with the following swap ${dates}:`,
    ``,
    block(A, A2),
    ``,
    block(B, B2),
    ``,
    ctl,
    reason ? `Reason: ${reason}` : null,
    ``,
    `Thank you in advance. I remain available for any further information.`,
    ``,
    `Best regards,`,
    `Chef Secteur Q400`,
    S.toLowerCase() === 'chef secteur q400' ? null : S
  ].filter(x => x !== null).join('\n');
}
