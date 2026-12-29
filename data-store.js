import {emptyState} from './domain.js';
import {migrateState, originalDocument, SCHEMA, snapshotBeforeWrite, snapshotKeys, ensureOriginal, validSnapshot} from './storage-migration.js';
const unreadable='Gemte data kunne ikke indlæses. Download de oprindelige data, og importér en gyldig sikkerhedskopi, før du gemmer ændringer.';
export function createDataStore(storage,key='arbejde.data.v1',{deferMigration=false}={}){
  let observed,rawRecovery=null,readBlocked=false,error='',legacy=false;
  const snapshots=snapshotKeys(key);
  const noBarePhotos=key+'.legacy-photos.untrusted';
  let verifiedSnapshot;
  function trusted(raw){
    if(raw===null)return false;
    if(raw!==verifiedSnapshot){
      if(!validSnapshot(raw))return false;
      verifiedSnapshot=raw;
    }
    return true;
  }
  function photoOrigin(){
    try{
      if(!isCurrent()||rawRecovery!==null||storage.getItem(noBarePhotos)!==null)return null;
      const before=storage.getItem(snapshots.migration);
      if(before!==null)return trusted(before)?before:null;
      // Since 3.5.6 an existing v1 document can be read before any write.
      // Never use the editable form state or a replacement as provenance.
      return legacy&&storage.getItem(snapshots.restore)===null?observed:null;
    }catch{return null;}
  }
  const conflict='Nyere data er gemt i en anden fane. Gem en kopi af dine ændringer, og genindlæs appen før du fortsætter.';
  function isCurrent(){try{return !readBlocked&&storage.getItem(key)===observed;}catch{return false;}}
  function snapshot(kind){
    if(!Object.hasOwn(snapshots,kind))return null;
    try{return storage.getItem(snapshots[kind]);}catch{return null;}
  }
  function accept(raw){
    observed=raw;readBlocked=false;rawRecovery=null;error='';legacy=false;
    if(raw===null)return {ok:true,state:{...emptyState(),schemaVersion:SCHEMA}};
    try{
      const source=JSON.parse(raw);
      const result=deferMigration?originalDocument(source,source):migrateState(source);
      if(!result.ok)throw Error('invalid');
      legacy=deferMigration?!Object.hasOwn(source,'schemaVersion'):result.changed;
      return {ok:true,state:result.state};
    }
    catch{rawRecovery=raw;error=unreadable;return {ok:false,state:null,error};}
  }
  return {
    load(){
      try{
        const result=accept(storage.getItem(key));
        if(legacy&&!deferMigration){
          // Persist only after the original bytes have been saved and verified.
          const saved=this.save(result.state);
          if(!saved.ok){readBlocked=true;rawRecovery=observed;error=saved.error;}
        }
        return result.state||emptyState();
      }catch{readBlocked=true;error='Browseren kunne ikke læse dine data. Genindlæs appen, og kontrollér browserens lager, før du gemmer.';return emptyState();}
    },
    accept,isCurrent,snapshot,photoOrigin,key,deferMigration,
    preserveCloud(raw){
      if(!isCurrent())throw Error('Arbejde: '+conflict);
      if(!migrateState(JSON.parse(raw)).ok)throw Error('Arbejde: Kontoens data kunne ikke valideres.');
      storage.setItem(snapshots.conflict,raw);
      if(storage.getItem(snapshots.conflict)!==raw)throw Error('Arbejde: Kontoens sikkerhedskopi kunne ikke gemmes.');
    },
    get migrationStatus(){
      if(rawRecovery!==null||readBlocked)return 'Standset · '+error;
      const original=snapshot('migration');
      if(original!==null&&!trusted(original))return trusted(snapshot('fallback'))?'Beskadiget før-kopi · separat sikkerhedskopi gemt':'Beskadiget før-kopi · kontrollér sikkerhedskopien';
      if(legacy)return deferMigration?'Tidligere data · oprindeligt format bevaret':'Tidligere data · konverteres ved gemning';
      return observed===null?'Nyt arbejdsrum · 3.5.3':snapshot('migration')!==null?'3.5.3 · før-kopi gemt':'3.5.3 · valideret';
    },
    get needsRecovery(){return rawRecovery!==null;},
    get readBlocked(){return readBlocked;},
    get rawRecovery(){return rawRecovery;},
    get error(){return error;},
    save(state,{restoreBackup=false,replaceWorkspace=false}={}){
      if(readBlocked)return {ok:false,error};
      if(rawRecovery!==null&&!restoreBackup)return {ok:false,error:unreadable};
      try{
        if(!isCurrent())return {ok:false,error:conflict};
        const existing=deferMigration&&observed!==null&&rawRecovery===null?JSON.parse(observed):null;
        const checked=deferMigration?originalDocument(state,restoreBackup||replaceWorkspace?null:existing):migrateState(state);
        if(!checked.ok)return {ok:false,error:'Ændringerne kunne ikke gemmes: '+checked.errors.slice(0,2).join(' ')};
        const next=JSON.stringify(checked.state);
        if(next!==observed&&(!existing||next!==JSON.stringify(existing))){
          const before=storage.getItem(snapshots.migration);
          // A legacy payload restored into an empty or modern workspace
          // must never become proof of ownership of a device-wide bare ID,
          // even after a later edit and reload. Keep this out of JSON/sync.
          if(deferMigration&&before===null&&
              ((!legacy&&!Object.hasOwn(checked.state,'schemaVersion'))||
              (legacy&&storage.getItem(snapshots.restore)!==null))){
            storage.setItem(noBarePhotos,'1');
            if(storage.getItem(noBarePhotos)!=='1')throw Error('Billedkilden kunne ikke sikres.');
          }
          if(legacy&&deferMigration&&!trusted(before))ensureOriginal(storage,key,observed);
          if(legacy&&!deferMigration)snapshotBeforeWrite(storage,key,observed,true);
          if(restoreBackup||replaceWorkspace)snapshotBeforeWrite(storage,key,observed,false);
          if(!isCurrent())return {ok:false,error:conflict};
          storage.setItem(key,next);
          if(storage.getItem(key)!==next)return {ok:false,error:conflict};
          observed=next;
        }
        legacy=deferMigration&&!Object.hasOwn(checked.state,'schemaVersion');rawRecovery=null;error='';
        return {ok:true,state:checked.state};
      }catch{return {ok:false,error:legacy?'Opdateringen blev standset. Kontrollér lagerpladsen, hent en sikkerhedskopi og genindlæs appen.':'Ændringerne kunne ikke bekræftes. Browserens lager er fuldt eller blokeret. Download en backup nu.'};}
    }
  };
}
