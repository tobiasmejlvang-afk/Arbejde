import {emptyState,defaultJob,calculateAll,validateState,addDays} from './domain.js';
export function example(){
 const s=emptyState();s.schemaVersion=353;
 const j=defaultJob({id:'j',name:'Test · daghold',scheme:'4',hourlyRate:180,overtimeRule:'atlFixed',overtimeRateType:'supplement',overtimeRate:40,overtimeRate2:100,restDayOvertimeRule:'review',choicePercent:16.75,holidayPercent:12.5,pensionEmployee:2,pensionEmployer:11});
 s.jobs=[j];Object.assign(s.settings,{name:'Test',defaultJobId:j.id});
 const row=(date,opts={})=>({id:'t'+date,date,jobId:'j',type:'work',scheme:'4',start:'05:30',end:'11:45',vehicle:'70',route:'68',breakMinutes:0,crew:'Alene',empties:0,waste:[],extras:[],overtimeBasis:'actualStart',overtimeMode:'auto',restMode:'auto',...opts});
 const extra=d=>({extras:[{id:'ext'+d,kind:'task',task:'Ekstratur',minutes:75,paidOvertime:true}]});
 const legacy={overtimeBasis:undefined,normalStart:'',normalEnd:''};
 s.entries=[row('2026-11-18',extra(18)),row('2026-11-09',{scheme:'5',start:'04:12',end:'14:42',vehicle:'52',route:'52',restDay:true,restMode:'rest'}),row('2026-11-04',{...legacy,...extra(4)}),row('2026-11-02',legacy),row('2026-11-19',{end:'14:40',route:'73'}),...Array.from({length:12},(_,i)=>row(addDays('2026-10-28',-7*i),extra(50+i)))];
 return JSON.parse(JSON.stringify(s));
}
