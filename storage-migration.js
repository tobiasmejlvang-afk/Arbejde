import {validateState,isEntryField} from './domain.js';

// Keep the portable v1 format. This marker only identifies its optional extensions.
export const SCHEMA = 353;

// For an existing local workspace only. The strict backup validator remains
// the gate for all known fields. Its normalized copy is deliberately unused.
// The only extension allowed to round-trip is an unchanged opaque value from
// the same stored registration. Never learn new keys from an incoming backup.
function unsafeTree(root) {
  const pending=[root], seen=new Set();
  while(pending.length){
    const item=pending.pop();
    if(!item||typeof item!=='object'||seen.has(item))continue;
    seen.add(item);
    if(Object.getPrototypeOf(item)!==(Array.isArray(item)?Array.prototype:Object.prototype))return true;
    for(const key of Object.keys(item)){
      if(key==='constructor'||key==='prototype'||key==='__proto__')return true;
      if(item[key]&&typeof item[key]==='object')pending.push(item[key]);
    }
  }
  return false;
}

export function originalDocument(input,stored=null) {
  const blocked={ok:false,state:null,errors:['Ukendte eller usikre felter kan ikke ændres. De oprindelige data er bevaret.']};
  if(unsafeTree(input))return blocked;
  if(!Array.isArray(input?.entries)||input.entries.length>50000)return validateState(input);
  const previous=new Map((stored?.entries||[]).map(e=>[e.id,e]));
  const entries=[], validation=[];
  for(const entry of input.entries){
    if(!entry||typeof entry!=='object'||Array.isArray(entry))return blocked;
    const prior=previous.get(entry.id);
    const opaque=prior?Object.keys(prior).filter(k=>!isEntryField(k)):[];
    if(!opaque.length){
      entries.push(entry);
      validation.push(entry);
      continue;
    }
    const known={...entry}, preserved={...entry};
    for(const key of opaque){
      if(Object.hasOwn(entry,key)&&JSON.stringify(entry[key])!==JSON.stringify(prior[key]))return blocked;
      preserved[key]=prior[key];
      delete known[key];
    }
    entries.push(preserved);
    validation.push(known);
  }
  const checked=validateState({...input,entries:validation});
  return checked.ok?{...checked,state:{...input,entries}}:checked;
}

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
  fallback: key + '.before-3.5.3.recovery',
  restore: key + '.before-restore',
  conflict: key + '.before-cloud-replacement'
});

// Do not authorize unscoped legacy blobs on the strength of a parseable,
// but incomplete or malformed, snapshot. Locally preserved opaque entry
// fields are admissible under exactly the same rules as on first load.
export function validSnapshot(raw) {
  if(typeof raw!=='string')return false;
  try{
    const data=JSON.parse(raw);
    return originalDocument(data,data).ok;
  }catch{return false;}
}

function storeSnapshot(storage,slot,raw) {
  storage.setItem(slot,raw);
  if(storage.getItem(slot)!==raw)throw Error('Sikkerhedskopien kunne ikke bekræftes.');
}

// An invalid original is kept for diagnosis. Require a second immutable
// safety copy before editing anything, even for deferred v1 workspaces.
export function ensureOriginal(storage,key,raw){
  if(raw===null)return;
  const slots=snapshotKeys(key);
  const primary=storage.getItem(slots.migration);
  if(primary===null)return storeSnapshot(storage,slots.migration,raw);
  if(primary===raw||validSnapshot(primary))return;
  const alternate=storage.getItem(slots.fallback);
  if(alternate===null)return storeSnapshot(storage,slots.fallback,raw);
  if(alternate!==raw&&!validSnapshot(alternate))throw Error('Begge før-kopier er ulæselige.');
}

export function snapshotBeforeWrite(storage, key, raw, migration) {
  if (raw === null) return;
  const slot = snapshotKeys(key)[migration ? 'migration' : 'restore'];
  const old = storage.getItem(slot);
  if (old === raw) return;
  if (migration && old !== null) {
    // A previous attempt may have completed only the backup step. An older
    // tab might also have changed the workspace since that attempt.
    if (!validSnapshot(old)) {
      ensureOriginal(storage,key,raw);
      if(storage.getItem(snapshotKeys(key).fallback)===raw)return;
    }
    return snapshotBeforeWrite(storage, key, raw, false);
  }
  storeSnapshot(storage,slot,raw);
}
