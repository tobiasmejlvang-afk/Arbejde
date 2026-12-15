import {emptyState} from './domain.js';
import {migrateState, SCHEMA, snapshotBeforeWrite, snapshotKeys} from './storage-migration.js';
const unreadable='Gemte data kunne ikke indlæses. Download de oprindelige data, og importér en gyldig sikkerhedskopi, før du gemmer ændringer.';
export function createDataStore(storage,key='arbejde.data.v1'){
  let observed,rawRecovery=null,readBlocked=false,error='',legacy=false;
  const snapshots=snapshotKeys(key);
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
      const result=migrateState(JSON.parse(raw));
      if(!result.ok)throw Error('invalid');
      legacy=result.changed;
      return {ok:true,state:result.state};
    }
    catch{rawRecovery=raw;error=unreadable;return {ok:false,state:null,error};}
  }
  return {
    load(){
      try{
        const result=accept(storage.getItem(key));
        if(legacy){
          // Persist only after the original bytes have been saved and verified.
          const saved=this.save(result.state);
          if(!saved.ok){readBlocked=true;rawRecovery=observed;error=saved.error;}
        }
        return result.state||emptyState();
      }catch{readBlocked=true;error='Browseren kunne ikke læse dine data. Genindlæs appen, og kontrollér browserens lager, før du gemmer.';return emptyState();}
    },
    accept,isCurrent,snapshot,key,
    preserveCloud(raw){
      if(!isCurrent())throw Error('Arbejde: '+conflict);
      if(!migrateState(JSON.parse(raw)).ok)throw Error('Arbejde: Kontoens data kunne ikke valideres.');
      storage.setItem(snapshots.conflict,raw);
      if(storage.getItem(snapshots.conflict)!==raw)throw Error('Arbejde: Kontoens sikkerhedskopi kunne ikke gemmes.');
    },
    get migrationStatus(){
      if(rawRecovery!==null||readBlocked)return 'Standset · '+error;
      if(legacy)return 'Tidligere data · konverteres ved gemning';
      return observed===null?'Nyt arbejdsrum · 3.5.3':snapshot('migration')!==null?'3.5.3 · før-kopi gemt':'3.5.3 · valideret';
    },
    get needsRecovery(){return rawRecovery!==null;},
    get readBlocked(){return readBlocked;},
    get rawRecovery(){return rawRecovery;},
    get error(){return error;},
    save(state,{restoreBackup=false,replaceWorkspace=false}={}){
      if(readBlocked)return {ok:false,error};
      if(rawRecovery!==null&&!restoreBackup)return {ok:false,error:unreadable};
      const checked=migrateState(state);
      if(!checked.ok)return {ok:false,error:'Ændringerne kunne ikke gemmes: '+checked.errors.slice(0,2).join(' ')};
      try{
        if(!isCurrent())return {ok:false,error:conflict};
        const next=JSON.stringify(checked.state);
        if(next!==observed){
          if(legacy||restoreBackup||replaceWorkspace)snapshotBeforeWrite(storage,key,observed,legacy);
          if(!isCurrent())return {ok:false,error:conflict};
          storage.setItem(key,next);
          if(storage.getItem(key)!==next)return {ok:false,error:conflict};
          observed=next;
        }
        legacy=false;rawRecovery=null;error='';
        return {ok:true,state:checked.state};
      }catch{return {ok:false,error:legacy?'Opdateringen blev standset. Kontrollér lagerpladsen, hent en sikkerhedskopi og genindlæs appen.':'Ændringerne kunne ikke bekræftes. Browserens lager er fuldt eller blokeret. Download en backup nu.'};}
    }
  };
}
