// Compare identical synthetic inputs with a separate 3.5.2 source checkout.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import * as next from './domain.js';

if(!process.argv[2]) throw Error('Angiv mappen med kildekoden til version 3.5.2.');
const url=pathToFileURL(resolve(process.argv[2],'domain.js'));
if(url.href===new URL('./domain.js',import.meta.url).href)throw Error('Brug en separat kopi af version 3.5.2.');
const old=await import(url);
const job=old.defaultJob({id:'j',name:'Benchmark',scheme:'5',hourlyRate:101.09,overtimeRule:'atlFixed',overtimeRateType:'supplement',overtimeRate:25.89,overtimeRate2:52.77,restDayOvertimeRule:'first3',pensionEmployee:2,pensionEmployer:10.4,holidayPercent:12.5});
const entries=Array.from({length:5000},(_,i)=>({id:'v'+i,date:old.addDays('2010-01-01',i),type:'work',jobId:'j',start:'06:00',end:i%2?'15:00':'16:05',breakMinutes:30,overtimeBasis:'actualStart',crew:'Alene',empties:12,extras:[],waste:[],scheme:'5'}));
const state={...old.emptyState(),jobs:[job],entries,plans:entries.map((e,i)=>({id:'p'+i,jobId:'j',date:e.date,kind:i%13?'work':'off',restDay:i%13===0,title:'Måling'}))};
const run=(engine,name)=>{
  const start=performance.now(),rows=engine.calculateAll(state);
  console.log(name,Math.round(performance.now()-start),engine.summarize(rows).grossPay);
  return rows;
};
for(let z=0;z<3;z++){
  const a=run(old,'3.5.2'),b=run(next,'3.5.3');
  const diff=a.flatMap((r,i)=>['grossPay','overtimePay','choice','holidayAccrual','pensionEmployer','pensionEmployee','actualHours','paidHours','dayIndex'].filter(k=>r[k]!==b[i][k]).map(k=>[i,k,r[k],b[i][k]]));
  console.log('differences',diff.length,diff.slice(0,8));
  if(diff.length||a.length!==b.length)process.exitCode=1;
}
