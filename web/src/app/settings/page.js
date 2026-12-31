'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/components/AppContext';
import { Card, download } from '@/components/ui';
import Store from '@/lib/store';
import FTL from '@/lib/rules';

export default function Settings() {
  const { R, S, toast, ask, refresh, lock } = useApp();
  const router = useRouter();
  const [v, setV] = useState(() => ({ ...S, offCodes: S.offCodes.join(', '), neutralCodes: S.neutralCodes.join(', '), simCodes: S.simCodes.join(', '), trainingCodes: S.trainingCodes.join(', '), medicalCodes: S.medicalCodes.join(', '), otherIgnore: S.otherIgnore.join(', '), noCallCodes: (S.noCallCodes || ['ROFF']).join(', ') }));
  const set = k => e => setV(x => ({ ...x, [k]: e.target.value }));
  const num = (k, l, h) => <label key={k} className="f">{l}<input className="inp mono" type="number" step="any" value={v[k]} onChange={set(k)} />{h && <span className="help">{h}</span>}</label>;
  const list = (k, l, h, span = 2) => <label key={k} className="f" style={{ gridColumn: `span ${span}` }}>{l}<input className="inp mono" value={v[k]} onChange={set(k)} />{h && <span className="help">{h}</span>}</label>;
  const LISTS = ['offCodes', 'neutralCodes', 'simCodes', 'trainingCodes', 'medicalCodes', 'otherIgnore', 'noCallCodes'];
  const NUMS = ['tzOffsetH', 'reportMin', 'postMin', 'dhPostMin', 'restBaseH', 'restAwayH', 'warnMarginMin', 'maxConsecDutyDays', 'restAfterExtended', 'lineSafetySectors', 'minFridaysOff', 'fdpBaseH', 'fdpPerSectorMin', 'fdpFreeSectors', 'fdpMinH', 'duty7MaxH', 'duty28MaxH', 'block28MaxH'];
  const save = () => {
    const o = { ...Store.settings(), ...v };
    LISTS.forEach(k => { o[k] = String(v[k]).split(',').map(x => x.trim().toUpperCase()).filter(Boolean); });
    NUMS.forEach(k => { o[k] = Number(v[k]); });
    o.sbyIsDuty = v.sbyIsDuty === true || v.sbyIsDuty === 'true';
    Store.saveSettings(o); refresh(); toast('Settings saved — alerts recalculated');
  };
  const toggleInstr = id => setV(x => ({ ...x, instructorIds: x.instructorIds.includes(id) ? x.instructorIds.filter(i => i !== id) : [...x.instructorIds, id] }));
  return (<>
    <Card title="Access"><div className="row" style={{ alignItems: 'center', gap: 12, flexWrap: 'wrap' }}><span className="help" style={{ margin: 0, flex: 1, minWidth: 200 }}>This device stays unlocked: the password is asked once. Lock it to be asked again at the next visit.</span><button className="btn" id="lockdev" onClick={async () => { if (await ask('Lock this device? The password will be asked at the next visit. Your roster and audits stay on the device.', 'Lock')) lock(); }}>Lock this device</button></div></Card>
    <Card title="Duty definition"><div className="formgrid">
      <label className="f">Home base<input className="inp mono" value={v.base} onChange={set('base')} /></label>
      {num('tzOffsetH', 'Local time offset (h)', 'ALG = +1')}{num('reportMin', 'Report before STD (min)')}{num('postMin', 'Release after STA (min)')}{num('dhPostMin', 'Release after positioning (min)')}
      <label className="f">Standby<select className="inp" value={String(v.sbyIsDuty)} onChange={set('sbyIsDuty')}><option value="true">counts as duty</option><option value="false">does not count</option></select></label>
    </div></Card>
    <Card title="Limits" style={{ marginTop: 14 }}><div className="formgrid">
      {num('restBaseH', 'Min rest at base (h)')}{num('restAwayH', 'Min rest away from base (h)')}{num('warnMarginMin', 'Warning margin (min)')}
      {num('maxConsecDutyDays', 'Consecutive duty days before 1 RLH')}{num('restAfterExtended', 'RLH needed after one extra day')}{num('lineSafetySectors', 'Line training: sectors before safety-pilot decision')}{num('minFridaysOff', 'Min Fridays off per roster')}
      {num('fdpBaseH', 'FDP base (h)')}{num('fdpPerSectorMin', 'FDP reduction per sector (min)')}{num('fdpFreeSectors', 'Sectors before reduction')}{num('fdpMinH', 'FDP minimum (h)')}
      {num('duty7MaxH', 'Max duty / 7 days (h)')}{num('duty28MaxH', 'Max duty / 28 days (h)')}{num('block28MaxH', 'Max block / 28 days (h)')}
    </div></Card>
    <Card title="Roster codes" style={{ marginTop: 14 }}><div className="formgrid">
      {list('offCodes', 'Day-off codes', 'Count as days off (and for the Friday rule). TEMP = awaiting licence after qualification.')}
      {list('noCallCodes', 'Never called', 'Captains and First Officers on these days are never proposed in Find crew or Planning.')}
      {list('neutralCodes', 'Neutral codes', 'Neither duty nor day off. Every other code counts as a duty day.')}
    </div></Card>
    <Card title="Instructors & training" style={{ marginTop: 14 }}>
      <div className="formgrid">
        <label className="f">Instructor title<input className="inp mono" value={v.instructorRole} onChange={set('instructorRole')} /></label>
        {list('simCodes', 'Simulator codes', 'A code ending in I (SIMI) = instructor seat.')}
        {list('trainingCodes', 'Ground training codes', undefined, 4)}
        {list('medicalCodes', 'Medical codes', undefined)}{list('otherIgnore', 'Codes left out of training', undefined)}
      </div>
      <div className="help" style={{ margin: '14px 0 8px' }}>Pilots holding the {v.instructorRole} qualification</div>
      <div className="chips">{R && R.crews.filter(c => c.rank === 'CP').map(c => <label key={c.id} className={`chip ${v.instructorIds.includes(c.id) ? 'on' : ''}`} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={v.instructorIds.includes(c.id)} onChange={() => toggleInstr(c.id)} style={{ margin: 0 }} />{c.name}</label>)}</div>
    </Card>
    <div className="row" style={{ marginTop: 14 }}>
      <button className="btn pri" onClick={save}>Save &amp; recalculate</button>
      <button className="btn" onClick={() => { Store.saveSettings({ memo: S.memo }); refresh(); router.refresh(); setV(x => ({ ...x, ...FTL.DEFAULTS, offCodes: FTL.DEFAULTS.offCodes.join(', '), neutralCodes: FTL.DEFAULTS.neutralCodes.join(', '), simCodes: FTL.DEFAULTS.simCodes.join(', '), trainingCodes: FTL.DEFAULTS.trainingCodes.join(', '), medicalCodes: FTL.DEFAULTS.medicalCodes.join(', '), otherIgnore: FTL.DEFAULTS.otherIgnore.join(', ') })); toast('Defaults restored'); }}>Restore defaults</button>
      <span style={{ flex: 1 }} />
      <button className="btn" onClick={() => download('q400-crew-backup.json', 'application/json', JSON.stringify(Store.exportAll()))}>Export backup (JSON)</button>
      <label className="btn">Import backup<input type="file" accept="application/json" hidden onChange={async e => { try { Store.importAll(JSON.parse(await e.target.files[0].text())); refresh(); toast('Backup imported'); } catch { toast('Invalid backup file'); } }} /></label>
      <button className="btn bad" onClick={async () => { if (await ask('Delete the stored roster, history, swaps and settings? The sample roster will be loaded again.', 'Delete all')) { Store.reset(); refresh(); router.push('/'); } }}>Reset all data</button>
    </div>
  </>);
}
