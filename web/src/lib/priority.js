/* One ranking for every "who can take this duty" list (Find crew, Planning, Swaps):
   1 EOS · 2 Available (AVLB or a day with nothing) · 3 Standby · 4 Rest day (RLH…) · 5 already working that day,
   and inside each group the pilot with the lowest flight time this month first. ROFF and leave are never proposed. */
export const GROUPS = { 1: 'EOS', 2: 'Available', 3: 'Standby (SBY)', 4: 'Rest day', 5: 'Already working that day' };

// flight time this month: AIMS monthly total when printed (also in the daily update), else the sum of the duties read
export function flightMin(c) {
  const [h, m] = String(c.aimsBlock || '0:00').split(':').map(Number);
  const aims = (h || 0) * 60 + (m || 0);
  return aims > 0 ? aims : c.acts.reduce((s, a) => s + (a.kind === 'FLT' && !a.dh ? a.block || 0 : 0), 0);
}
export const fmtFlight = m => `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')}`;

// the pilot's situation on a roster day (index), for the group order above
export function dayGroup(c, day, S) {
  const code = ((c.codes[day] || '').split(' ')[0]);
  const acts = c.acts.filter(a => (a.spanDays || [a.day]).includes(day));
  if (code === 'EOS') return 1;
  if (acts.some(a => a.kind === 'SBY') || code === 'SBY') return 3;
  if (acts.some(a => a.kind !== 'SBY')) return 5;
  if (code === 'AVLB' || code === '' || code === '/') return 2;
  if (S.offCodes.includes(code)) return 4;
  return 5;   // training, ground duty, other codes
}

// a pilot who has not flown at all this month (training, leave) may not be released for the line: never first
export const noFlight = c => !c.acts.some(a => a.kind === 'FLT' && !a.dh);

// sort: legal first, pilots who flew this month before those who did not, then group, lowest flight time, non-instructors
export const byPriority = (a, b) => Number(b.legal) - Number(a.legal) || Number(!!a.noFlight) - Number(!!b.noFlight) || a.group - b.group || a.flight - b.flight || Number(a.instr) - Number(b.instr);
