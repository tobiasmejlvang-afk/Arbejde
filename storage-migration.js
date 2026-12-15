import {validateState} from './domain.js';

// Keep the portable v1 format. This marker only identifies its optional extensions.
export const SCHEMA = 353;

export function migrateState(input) {
  const checked = validateState(input);
  if (!checked.ok || checked.state.schemaVersion === SCHEMA) return {...checked, changed: false};
  if (Object.hasOwn(checked.state, 'schemaVersion')) {
    return {ok:false, changed:false, state:null, errors:['Uunderstøttet dataversion.']};
  }
  // validateState returned a detached copy. Never infer intent from a zero.
  const data = checked.state;
  for (const entry of data.entries) {
    if (entry.type !== 'work') continue;
    if (!Object.hasOwn(entry, 'overtimeMode') && Object.hasOwn(entry, 'overtimeTier2Minutes')) entry.overtimeMode = 'manual';
    if (!Object.hasOwn(entry, 'restMode') && entry.restDay === true) entry.restMode = 'rest';
  }
  data.schemaVersion = SCHEMA;
  const result = validateState(data);
  return {...result, changed:result.ok};
}

// The migration snapshot is immutable. The restore snapshot covers the most
// recent explicit replacement, including an unreadable workspace if necessary.
export const snapshotKeys = key => ({
  migration: key + '.before-3.5.3',
  restore: key + '.before-restore',
  conflict: key + '.before-cloud-replacement'
});

export function snapshotBeforeWrite(storage, key, raw, migration) {
  if (raw === null) return;
  const slot = snapshotKeys(key)[migration ? 'migration' : 'restore'];
  const old = storage.getItem(slot);
  if (old === raw) return;
  if (migration && old !== null) {
    // A previous attempt may have completed only the backup step. An older
    // tab might also have changed the workspace since that attempt.
    if (!validateState(JSON.parse(old)).ok) throw Error('Den tidligere før-kopi kunne ikke kontrolleres.');
    return snapshotBeforeWrite(storage, key, raw, false);
  }
  storage.setItem(slot, raw);
  if (storage.getItem(slot) !== raw) throw Error('Sikkerhedskopien kunne ikke bekræftes.');
}
