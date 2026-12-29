import {payPeriod} from './domain.js';
import {classifyDay} from './calendar.js';

export const active = i => i.status==='open'||i.status==='seen'||i.severity==='critical';
export function registrationGroups(issues){
  const rank={approved:1,deferred:2,pending:3,critical:4};
  const groups=new Map();
  for(const i of issues){
    const group=active(i)?(i.severity==='critical'?'critical':'pending'):i.status;
    if(!groups.has(i.entryId)||rank[group]>rank[groups.get(i.entryId)])groups.set(i.entryId,group);
  }
  return groups;
}
export function totals(issues, entryCount) {
  const groups=registrationGroups(issues);
  let warnings=0,errors=0,info=0;
  for(const i of issues){
    if(active(i)){
      if(i.severity==='critical')errors++;
      else if(i.severity==='info')info++;
      else warnings++;
    }
  }
  let pending=0,critical=0,deferred=0,approved=0;
  for(const states of groups.values()){
    if(states==='critical')critical++;
    else if(states==='pending')pending++;
    else if(states==='deferred')deferred++;
    else if(states==='approved')approved++;
  }
  return {pending,critical,approved,deferred,warnings,errors,info,open:pending+critical,clean:entryCount-groups.size};
}

export const initialFilters=()=>({q:'',date:'',week:'',month:'',year:'',period:'',job:'',type:'',problem:'',severity:'',status:'active',sort:'desc'});
export function filterReview(items,filters,entries,jobs,history=false){
  const f=filters, periods=new Map(), term=f.q?.trim().toLocaleLowerCase('da-DK');
  const list=items.filter(i=>{
    const e=entries.get(i.entryId)?.entry,job=jobs.get(i.jobId);
    const date=i.date, status=history?i.to:i.status;
    if(f.status==='active'?!(history?['open','seen'].includes(status):active(i)):f.status&&status!==f.status)return false;
    if(f.job&&i.jobId!==f.job||f.type&&(history?i.type:i.type||e?.type)!==f.type||f.problem&&i.issueCode!==f.problem||f.severity&&i.severity!==f.severity)return false;
    if(f.date&&date!==f.date||f.month&&!date.startsWith(f.month)||f.year&&!date.startsWith(f.year))return false;
    if(f.week){
      const day=classifyDay(date);
      if(f.week!==day.weekYear+'-W'+String(day.week).padStart(2,'0'))return false;
    }
    if(f.period){
      if(!job)return false;
      if(!periods.has(job.id))periods.set(job.id,payPeriod(job,f.period));
      const range=periods.get(job.id);
      if(date<range.start||date>range.end)return false;
    }
    if(term&&![i.title,i.issueCode,i.reason,i.note,i.date,job?.name,e?.vehicle,e?.route].join(' ').toLocaleLowerCase('da-DK').includes(term))return false;
    return true;
  });
  const severity={critical:0,warning:1,info:2};
  return list.sort((a,b)=>{
    if(f.sort==='severity'&&a.severity!==b.severity)return severity[a.severity]-severity[b.severity];
    const x=history?a.at:a.date,y=history?b.at:b.date;
    return (x===y?0:x>y?1:-1)*(f.sort==='asc'?1:-1);
  });
}
