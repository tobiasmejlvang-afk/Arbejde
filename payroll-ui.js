import {needsPayrollReview} from './review-issues.js';
import {focusIssue,compareDraft,showComparison} from './review-editor.js';
import {classifyDay} from './calendar.js';
import {uid,todayISO,addDays,paydaysBetween,payPeriod,validateState,summarize,calculateAll,hours,durationText,money,dateLabel,defaultJob} from './domain.js';
import {ENGINE,amounts,accounts,checkFields,conditions,formats,bases,payCalendar,atl2027,suggestedSavings,effectiveJob} from './payroll.js';
import {retroAudit,reconcileHistory,readSlip,simulate,planForecast,savingsLedger,advice,selfTest} from './payroll-review.js';
import {periodToolbar,workspaceHeading,renderWageWorkspace} from './experience.js';
import {extractPdf,pdfText} from './pdf-reader.js';
import {editPayslip} from './panels.js';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(code,label,style='secondary')=>`<button type="button" class="button ${style}" data-pay="${esc(code)}">${esc(label)}</button>`;
const input=(name,label,value='',type='text',extra='')=>`<label class="field"><span>${esc(label)}</span><input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const num=(n,l,v='',min=0,max=100000,step='0.01',required='')=>input(n,l,v,'number',`min="${min}" max="${max}" step="${step}" ${required}`);
const select=(name,label,values,current)=>`<label class="field"><span>${label}</span><select name="${name}">${Object.entries(values).map(([v,l])=>`<option value="${esc(v)}" ${v===String(current)?'selected':''}>${esc(l)}</option>`).join('')}</select></label>`;
const check=(n,l,checked=false)=>`<label class="check-field full"><input name="${n}" type="checkbox" ${checked?'checked':''}><span>${l}</span></label>`;
const pair=(label,value)=>`<div class="pay-pair"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
const section=(title,body,actions='',note='')=>`<section class="card pay-card"><div class="pay-head"><h2>${esc(title)}</h2><div class="pay-actions">${actions}</div></div>${note?`<p class="muted">${esc(note)}</p>`:''}${body}</section>`;
const message=t=>`<p class="pay-message">${esc(t)}</p>`;
const status={unknown:'Ikke bekræftet',verified:'Kilde verificeret',user:'Brugerdefineret'};
const scopes={personal:'Individuel',atl:'Overenskomst',local:'Lokalaftale'};
const automation={ask:'Spørg mig',auto:'Automatisk',manual:'Manuel'};
const tabs={overview:'Lønoverblik',control:'Lønkontrol',explain:'Beregning',rules:'Lønregler & Aftaler',calendar:'Lønkalender',sim:'Lønsimulator',assistant:'Lønassistent'};
const descriptions={control:'Sammenhold lønsedlen med registreringerne i dens optjeningsperiode.',explain:'Følg dagens timer, tillæg og beregningsgrundlag.',rules:'Vælg aftale og gyldighed for det enkelte job.',calendar:'Se virkningen af dine godkendte og foreslåede ændringer.',sim:'Sammenlign scenarier uden at oprette registreringer.',assistant:'Gennemgå afvigelser mellem arbejdsplan, timer og betaling.'};
let page='overview';

const tf=v=>v?'Ja':'Nej';
const labelDate=d=>dateLabel(d,{weekday:'short',year:'numeric'});
const timeText=n=>hours(n)+' t.';
const showProfile=j=>j.applied?.map(x=>x.name).join(' + ')||'Kontraktens grundvilkår';
const jobRows=ctx=>ctx.rows.filter(r=>r.entry.jobId===ctx.job.id);
const slipsFor=ctx=>reconcileHistory(ctx.calcs,ctx.state.payslips||[],ctx.job);
const settings={restDayOvertimeRule:'Fridagsberegning',overtimeRule:'Overtid',weekDays:'Normaldage',dayHours:'Dagsnorm',guaranteed:'Garanti',shIncluded:'SH samlet med frivalg',choiceBase:'Grundlag for frivalg',holidayBase:'Grundlag for ferie',employeeBase:'Egen pension',employerBase:'Arbejdsgiverpension',shBase:'SH-grundlag',otherBase:'Øvrigt grundlag'};
const describe=c=>`${amounts[c.field]||settings[c.field]||c.field} ${c.op==='add'?'+':''}${bases[c.value]??(typeof c.value==='boolean'?tf(c.value):c.value)}${c.op==='percent'?' %':''}`;
function historyRows(items,key){
  return [...items].sort((a,b)=>(b.from||b.date).localeCompare(a.from||a.date)).map(r=>`<details class="pay-detail">
    <summary><span>${esc(r.name)}<small>${esc(r.from||r.date)}${r.to?' – '+esc(r.to):''}</small></span><b>${r.approved?'Godkendt':'Afventer'}</b></summary>
    <p>${esc(r.changes?.map(describe).join(' · ')|| (key==='rules'?`${conditions[r.when]} · ${formats[r.type]} ${r.value} · ${r.start? r.start+'–'+r.end:'Hele dagen'} · ${r.combine} · Prioritet ${r.priority}`:r.kind==='agreement'?'Aftalefri':'Mærkedag'))}</p>
    <p class="muted">${esc([status[r.status],scopes[r.scope],r.source,r.approvedOn?'Godkendt '+r.approvedOn:'',r.retro?'Tilbagevirkende':''].filter(Boolean).join(' · '))}</p>
    ${r.approved&&r.retro&&r.from<r.approvedOn?button('audit:'+key+':'+r.id,'Se efterbetaling'):''}
    ${key==='days'?button('toggle:days:'+r.id,r.approved?'Deaktivér':'Genaktivér'):r.approved?(r.from&&!r.to?button('end:'+key+':'+r.id,'Angiv sidste gyldige dag'):''):button('approve:'+key+':'+r.id,'Gennemgå og godkend','primary')}
    </details>`).join('');
}
function rulePage(ctx){
  const job=ctx.job,p=job.payroll||{},now=effectiveJob(job,todayISO()),savings=savingsLedger(ctx.calcs,job,ctx.range.end);
  return section('Aktiv profil · '+job.name,`<p class="pay-title">${esc(showProfile(now))}</p><div class="pay-grid">${Object.entries(amounts).map(([key,l])=>pair(l,key.toLowerCase().includes('rate')?money(now[key]):hours(now[key])+' %')).join('')}</div>
    <p class="muted">${now.overtimeRule==='atlFixed'?'ATL · kompatibilitet':'Manuel overtid'} · ${now.overtimeRateType==='supplement'?'Tillæg oven i grundløn':'Fulde satser inkl. grundløn'} · ${now.weekDays?now.weekDays+' dage à '+now.dayHours+' t.':now.scheme+'-dagesordning'}</p>`,
    button('add:event','Ny regulering','primary')+button('add:profile','Aftale og grundlag'))+
    section('Søn- og helligdagsbetaling',historyRows(p.rules||[],'rules')+historyRows(p.days||[],'days'),button('add:rule','Tilføj lønregel')+button('add:day','Tilføj mærkedag'),
      'ATL bruger automatisk sats 2 på søn- og helligdage og fra normal start jule- og nytårsaftensdag. Manuel fordeling på jobbet kræver særskilt kontrol. Vælg Erstat ved en særskilt aftale, der træder i stedet for overtidstillægget.')+
    section('Reguleringer og aftalehistorik',historyRows(p.events||[],'events')+
      (p.history||[]).map(h=>pair('Kontraktændring '+h.from,Object.keys(h.values).map(k=>amounts[k]||settings[k]||k).join(', '))).join(''),
      button('atl','Se ATL 2027')+button('savings','Foreslået opsparingsprofil'))+
    section('Opsparing og reguleringer',`<div class="pay-grid">${savings.map(s=>`<div>${pair(s.name,money(s.balance))}<small>Optjent ${money(s.earned)} · Udbetalt ${money(s.paid)} · Regulering ${money(s.adjusted)}</small></div>`).join('')}</div>
    ${(p.ledger||[]).map(r=>pair(r.date+' · '+r.name+' · '+(accounts[r.account]||'Brutto')+' · '+r.source,money(r.kind==='payout'?-r.amount:r.amount))).join('')}`,button('add:ledger','Bogfør ændring'),
    'Beregnet bevægelse fra første registrering til '+ctx.range.end+'. Pension viser bidrag før afkast og omkostninger. En bruttokorrektion medregnes kun i Lønkontrol.');
}
function payoutCalendar(ctx){
  const job=ctx.job, from=ctx.range.start;
  const upcoming=paydaysBetween(job,from,addDays(ctx.range.end,42));
  const rows=upcoming.map(period=>{
    const d=classifyDay(period.payday);
    return '<div class="pay-event" data-transfer="'+period.payday+'">'+
      pair(labelDate(period.payday),'Uge '+d.week+' · '+(d.week%2?'ulige':'lige'))+
      '<p>Optjent '+esc(dateLabel(period.start))+' – '+esc(dateLabel(period.end))+'</p>'+
      (period.ordinaryPayday?message(period.paydayNote+' fra '+labelDate(period.ordinaryPayday)):'')+
      button('transfer:'+period.start,'Ret løndag')+'</div>';
  }).join('');
  return section('Lønningsdage · '+job.name,rows,'',job.periodType==='14days'?
    'Efter uge 53 skifter lønnen mellem lige og ulige uger. En flyttet løndag ændrer kun den ene udbetaling.':
    'Her kan du flytte en enkelt forventet udbetaling uden at ændre lønperioden.');
}
function editTransfer(ctx,start){
  const job=ctx.job, period=payPeriod(job,start), from=period.ordinaryPayday||period.payday;
  const info='Optjent '+labelDate(period.start)+' – '+labelDate(period.end)+'. Ordinær løndag '+labelDate(from)+'.';
  const bounds='required min="'+addDays(from,-6)+'" max="'+addDays(from,6)+'"';
  ctx.modal('Ret løndag',message(info)+input('payday','Udbetalingsdato',period.payday,'date',bounds)+
    message('Flyt op til seks dage. Vælg den ordinære dato for at fjerne flytningen. Gemte lønsedler, timer og andre perioder bevares.'),data=>{
      const to=String(data.get('payday'));
      const p=job.payroll||{};
      const paydays=(p.paydays||[]).filter(row=>row.from!==from||row.start!==start);
      paydays.push({start,from,to});
      return saveProfile(ctx,{...p,paydays});
    },{submitLabel:'Gem løndag'});
}
function calendarPage(ctx){
  const job=ctx.job,now=effectiveJob(job,todayISO()),events=payCalendar(job,todayISO());
  return payoutCalendar(ctx)+section('Gældende satser',`<div class="pay-grid">${Object.entries(amounts).map(([k,l])=>pair(l,k.toLowerCase().includes('rate')?money(now[k]):hours(now[k])+' %')).join('')}</div>`,
      button('add:event','Planlæg ændring','primary')+button('atl','Se ATL 2027'))+
    section('Lønstigninger',input('weekly','Betalte timer pr. uge i prognosen',37,'number','id="forecast-hours" min="0" max="168" step="0.01"')+
      `<div id="pay-events">${calendarLines(events)}</div>`,'','Beregning for uændrede timer og grundløn over 52 uger. Brug simulatoren til tillæg, pension og ferie.');
}
function calendarLines(events){
  return events.map(r=>`<div class="pay-event"><span class="surface-label">${r.event.approved?'GODKENDT':'FORSLAG'} · ${esc(r.event.from)}${r.event.to?' – '+esc(r.event.to):''}</span>
    <h3>${esc(r.event.name)} · ${r.days>0?'om '+r.days+' dage':r.days===0?'i dag':r.event.to&&r.event.to<todayISO()?'udløbet':r.event.approved?'trådt i kraft':'ikke aktiv'}</h3>
    ${r.lines.map(l=>pair(amounts[l.field]||settings[l.field]||l.field,l.missingBase?'Grundløn mangler. Angiv den før reguleringen.':typeof l.next==='number'?`${hours(l.old)} → ${hours(l.next)} · ${hours(l.diff)}${l.percent!=null?' ('+hours(l.percent)+' %)':''}`:String(l.next))).join('')}
    ${r.week?`<div class="pay-grid">${['Uge','14 dage','Måned','År'].map((l,i)=>pair(l,money([r.week,r.fortnight,r.month,r.year][i]))).join('')}</div>`:''}
    <small>${esc(r.event.source)} · ${esc(status[r.event.status])}</small></div>`).join('')||message('Ingen reguleringer endnu. Kun godkendte ændringer påvirker beregningen.');
}
function specialWork(r){
  if(!r.sundayHolidayHours)return '';
  return pair('Heraf søn- og helligdage · '+durationText(r.sundayHolidayHours),
    r.rateMissing?'Kontrollér satser':money(r.sundayHolidayPay)+' inkl. '+money(r.sundayHolidaySupplementPay)+' i timetillæg');
}
export function explanation(r,show=false){
  const e=r.entry,j=r.job;
  return `<details class="pay-detail"${show===true?' open':''}><summary><span>${esc(labelDate(e.date))} · ${esc(r.classification.label)}<small>${esc(e.start?e.start+'–'+e.end:e.type)} · ${timeText(r.actualHours)} arbejdet</small></span><b>${money(r.grossPay)}</b></summary>
   <div class="pay-grid">${pair('Normal arbejdsdato',r.normalDate)}${pair('Ordning',(j.weekDays||e.scheme||j.scheme)+' dage') }${pair('Normaldag i ugen',r.extraDay?'Ekstra / fri':r.dayIndex||'—')}
    ${pair('Pause',(e.breakMinutes||0)+' min. '+(e.paidBreak?'betalt':'ubetalt'))}${pair('Garanti ud over arbejdstid',timeText(r.guaranteeHours))}
    ${pair('Minimum ud over arbejdstid',timeText(r.minimumHours))}${pair('Betalt én gang',timeText(r.paidHours))}
    ${pair('Grundløn / sygeløn',money(r.basePay+r.overtimeBasePay))}${pair('Sats 1 · '+timeText(r.overtimeTier1Hours),money(r.overtimeTier1SupplementPay))}
    ${pair('Sats 2 · '+timeText(r.overtimeTier2Hours),money(r.overtimeTier2SupplementPay))}${pair('Øvrige tillæg',money(r.extraPay))}${specialWork(r)}
    ${pair('Grundlag · egen pension',money(r.employeeBaseAmount))}${pair('Grundlag · arbejdsgiverpension',money(r.employerBaseAmount))}${pair('Samlet brutto',money(r.grossPay))}</div>
    <p>${esc(j.name)} · ${esc(showProfile(j))} · ${j.overtimeRule==='atlFixed'?'ATL':'Manuel'} · ${esc(e.workTimeSource||'Registreret tid')}</p>
    <div class="pay-timeline">${r.timeline.map(t=>`<div class="pay-block ${t.kind}"><b>${t.date} · ${esc(classifyDay(t.date).label)} · ${t.start}–${t.end} · ${durationText(t.minutes/60)}</b><span>${({regular:'Normaltid',tier1:'Sats 1',tier2:'Sats 2'})[t.kind]} · ${money(t.base)} + ${money(t.ot)} + ${money(t.extra)} pr. time</span><span>${esc(t.profiles.join(' · '))} ${esc(t.rules.join(' · '))}</span></div>`).join('')}</div>
    ${r.detail.map(x=>pair(x.name+' · '+x.source,money(x.amount))).join('')}
    <div class="pay-grid">${Object.entries(accounts).map(([k,name])=>pair(name,money(r[k]))).join('')}</div>
    ${r.rateMissing?message('Kontrollér manglende satser'):''}${r.overtimeWarnings.map(message).join('')}${!r.rateMissing&&!r.overtimeWarnings.length&&needsPayrollReview(r)?message('Foreløbig beregning. Kontrollér fordelingen af overtid.'):''}
    ${show===true?'':`<button class="button secondary" data-edit="${esc(e.id)}">Ret registrering</button>`}</details>`;
}
function controlPage(ctx){
  const slips=slipsFor(ctx),sum=summarize(jobRows(ctx));
  return section('Forventet i den viste periode',`<div class="pay-grid">${pair('Betalt',timeText(sum.paidHours))}${pair('Estimeret brutto',money(sum.grossPay))}</div>
    ${jobRows(ctx).some(needsPayrollReview)?message('Foreløbig beregning. Se markeringerne i Kontrolcenter.'):''}
    <label class="field">Læs lønseddel lokalt<input type="file" id="slip-pdf" accept="application/pdf,.pdf"></label>
    ${check('ocrAll','Brug OCR på alle sider')}<p class="muted" role="status" id="pdf-status">OCR starter automatisk på sider uden tekst. Kontrollér alle forslag før gemning.</p>`,
    button('slip','Indtast lønseddel','primary')+button('add:ledger','Lønkorrektion'))+
    section('Historik for alle lønsedler',slips.map(r=>`<details class="pay-detail"><summary><span>${r.slip.periodStart} – ${r.slip.periodEnd}
      <small>${r.manual?'Overlappende perioder · afstem manuelt':r.incomplete?'Foreløbig · kontrollér beregningsgrundlaget':(r.delta<0?'Mulig manglende betaling':r.delta>0?'Mulig overbetaling':'Brutto stemmer')}</small></span><b>${r.manual?'—':money(r.delta)}</b></summary>
      ${pair('Udbetalt netto ifølge lønseddel',money(r.netPay))}${r.corrections.map(c=>pair(c.name+' · '+c.source,money(c.amount))).join('')}
      <p class="muted">Forventet → lønseddel · forskel</p>
      ${r.lines.map(l=>{const fmt=l.field.endsWith('Hours')?timeText:money;return pair(l.name,fmt(l.expected)+' → '+fmt(l.actual)+' · '+fmt(l.delta));}).join('')}
      <button class="button secondary" data-panel-action="edit-payslip" data-id="${esc(r.slip.id)}">Ret lønseddel</button></details>`).join('')||message('Tilføj en lønseddel for at sammenligne.'),
      slips.length?button('export','Eksportér dokumentation'):'','Kontrollér at ferieberettiget løn og beregnet brutto dækker de samme lønarter. Netto kan ikke beregnes ud fra arbejdstid alene.');
}

const schemes={'3':'3 dage · akkord','4':'4 dage · akkord','5':'5 dage · timeløn'};
function simulator(ctx){
  const job=ctx.job;
  return section('Nyt scenarie',`<form id="pay-sim"><div class="pay-grid">
    ${input('from','Fra',ctx.periodDate,'date','required')}${input('to','Til · valgfrit','','date')}
    ${select('scheme','Arbejdsordning',schemes,job.scheme)}
    ${select('profile','Regelprofil',{current:'Godkendte regler på datoen',before:'Uden datostyrede reguleringer'},'current')}
    ${input('start','Start','06:00','time','required')}${input('end','Slut','15:15','time','required')}
    ${num('breakMinutes','Pause i minutter',0,0,1439,1)}${num('previous','Tidligere arbejdsdage i ugen',0,0,6,1)}
    ${num('hourlyRate','Alternativ grundsats før reguleringer') }${num('overtimeRate','Alternativ sats 1')}${num('overtimeRate2','Alternativ sats 2')}
    ${num('extra','Ekstra tillæg pr. time')}${num('empties','Tømninger pr. vagt',0,0,100000,1)}
    ${check('restDay','Ugentlig fridag')}${check('callout','Tilkald')}${check('paidBreak','Betalt pause')}
    </div><button class="button primary" type="submit">Beregn og sammenlign</button>
    ${button('years','Sammenlign 2026–2028')}${button('clear','Ryd scenarier')}</form>
    <div id="sim-results" aria-live="polite" class="pay-grid"></div>`,'','Alle kalenderdage i intervallet medtages. Vælg et andet job ovenfor for at skifte aftale. Scenarier holdes kun på denne side.');
}
function runSimulation(ctx,years=false){
  const form=document.querySelector('#pay-sim'),out=document.querySelector('#sim-results');
  if(!form.reportValidity())return;
  const data=new FormData(form),value=k=>data.get(k);
  try{
    const rates={};
    for(const k of ['hourlyRate','overtimeRate','overtimeRate2'])if(value(k)!=='')rates[k]=Number(value(k));
    const job=structuredClone(ctx.job);
    if(Number(value('extra'))>0){
      job.payroll||={};job.payroll.rules=[...(job.payroll.rules||[]),{id:'sim-extra',name:'Simuleret',source:'Fiktiv',approved:true,from:'0001-01-01',when:'all',type:'hour',value:Number(value('extra')),combine:'stack',priority:100}];
    }
    const cards=(years?[2026,2027,2028]:[null]).map(year=>{
      const from=year?year+value('from').slice(4):value('from');
      if(new Date(from).toISOString().slice(0,10)!==from)throw Error('Datoen findes ikke i alle valgte år.');
      const to=addDays(from,(Date.parse(value('to')||value('from'))-Date.parse(value('from')))/86400000);
      const shift={scheme:value('scheme'),empties:Number(value('empties')),start:value('start'),end:value('end'),breakMinutes:Number(value('breakMinutes')),restDay:data.has('restDay'),paidBreak:data.has('paidBreak'),callout:data.has('callout')};
      const {sum:s,value:total,rows}=simulate(job,{from,to,shift,rates,previous:Number(value('previous')),withoutEvents:value('profile')==='before'});
      return `<article class="pay-event"><span class="surface-label">${from}${from!==to?' – '+to:''}</span><h3>${money(s.grossPay)} brutto</h3>
      <p>${esc(showProfile(rows[0].job))} · ${shift.start}–${shift.end} · ${money(rows[0].job.hourlyRate)}/t.</p>
      ${pair('Faktisk / betalt',timeText(s.actualHours)+' / '+timeText(s.paidHours))}
      ${pair('Akkordgaranti ud over arbejdstid',timeText(s.guaranteeHours))}
      ${pair('Sats 1 / 2',timeText(s.overtimeTier1Hours)+' / '+timeText(s.overtimeTier2Hours))}
      ${pair('Tillæg i alt',money(s.overtimeTier1SupplementPay+s.overtimeTier2SupplementPay+s.extraPay))}${specialWork(s)}
      ${Object.entries(accounts).map(([k,l])=>pair(l,money(s[k]))).join('')}
      ${pair('Arbejdsgiverbetalt værdi',total==null?'Satser mangler':money(total))}
      ${rows.some(needsPayrollReview)?message('Foreløbig beregning. Kontrollér satser og fordeling.'):''}</article>`;
    }).join('');
    out.insertAdjacentHTML('afterbegin',cards);
  }catch(error){ctx.toast(error.message);}
}
function assistantPage(ctx){
  const plans=planForecast(ctx.state,ctx.job,ctx.range.start,ctx.range.end);
  const items=advice(jobRows(ctx),ctx.job,plans,slipsFor(ctx),todayISO(),ctx.calcs);
  const mode=ctx.job.payroll?.automation||'ask';
  return section('Kontrolpunkter · '+items.length,items.map(i=>`<div class="pay-pair"><span>${i.date} · ${esc(i.title)}</span>${i.id?`<button class="button secondary" data-edit="${esc(i.id)}">Gennemgå</button>`:''}</div>`).join('')||message('Ingen fund i den valgte periode.'),
    button('mode',automation[mode]),'Påmindelser og forslag ændrer aldrig dine satser eller registreringer.')+
    section('Arbejdsplan og forventet løn',plans.map(p=>`<div class="pay-event"><b>${esc(labelDate(p.date))} · uge ${p.day.week} · ${esc(p.day.label)}</b>
    <p>${esc(p.plan.title)} · ${p.scheme} dage · ${esc(p.plan.start)}–${esc(p.plan.end)}</p>
    ${p.problem?message(p.problem):pair('Planlagt / registreret',(p.plannedMinutes==null?'Uden tider':timeText(p.plannedMinutes/60))+' / '+timeText(p.workedMinutes/60))}
    ${p.estimate?pair('Prognose inkl. tillæg',p.estimate.rateMissing?'Satser mangler':(needsPayrollReview(p.estimate)?'Foreløbig · ':'')+money(p.estimate.grossPay))+pair('Heraf tillæg',money(p.estimate.extraPay+p.estimate.overtimeTier1SupplementPay+p.estimate.overtimeTier2SupplementPay))+specialWork(p.estimate)+
      `<button class="button secondary" data-planned-entry="${esc(p.plan.id)}" data-plan-date="${p.date}">Gennemgå vagt</button>`:''}</div>`).join('')||message('Ingen planlagte vagter i perioden.'),'','Prognosen omfatter kun ikke-registrerede vagter med tider. Uoplyste pauser er sat til nul i prognosen.');
}
export function payAlerts(ctx){
  const today=todayISO();
  const msgs=ctx.state.jobs.flatMap(job=>payCalendar(job,today).filter(e=>e.notify).map(e=>job.name+' · '+e.event.name+' · '+(e.days?'om '+e.days+' dage':'i dag')+(e.event.approved?'':' · kræver godkendelse')));
  if(ctx.reviewReport?.ok&&ctx.view==='loen'&&ctx.job&&ctx.job.payroll?.automation!=='manual'){
    const ids=new Set(jobRows(ctx).map(row=>row.entry.id));
    const issues=ctx.reviewReport.issues.filter(i=>ids.has(i.entryId)&&['open','seen'].includes(i.status));
    const n=new Set(issues.map(i=>i.entryId)).size;
    if(n)msgs.push(n+(n===1?' registrering':' registreringer')+' kræver kontrol i perioden.');
    if(ctx.job.payroll?.automation==='auto')for(const i of issues.slice(0,3))msgs.push(i.date+' · '+i.title);
  }else if(!ctx.reviewReport&&ctx.job&&ctx.job.payroll?.automation!=='manual'){
    const issues=jobRows(ctx).filter(needsPayrollReview);
    if(issues.length)msgs.push(issues.length+' registreringer kræver kontrol af løn eller satser.');
    if(ctx.job.payroll?.automation==='auto')for(const r of issues.slice(0,3))msgs.push(r.entry.date+' · '+(r.rateMissing?'Sats mangler':r.overtimeWarnings[0]||'Kontrollér overarbejdets fordeling.'));
  }
  return msgs.length?`<div class="pay-alert" role="status"><span>${msgs.map(esc).join('<br>')}</span>${button('tab:assistant','Gennemgå')}</div>`:'';
}
export function payrollWorkspace(ctx){
  const nav=`<nav class="pay-tabs" aria-label="Lønværktøjer">${Object.entries(tabs).map(([k,l])=>button('tab:'+k,l).replace('<button',k===page?'<button aria-current="page"':'<button')).join('')}<button class="button secondary" data-nav="befordring">Befordringsfradrag</button></nav>`;
  if(page==='overview'||!ctx.job)return nav+payAlerts(ctx)+renderWageWorkspace(ctx);
  const body={control:controlPage,explain:c=>section('Hvorfor får jeg denne løn?',jobRows(c).map(explanation).join('')||message('Ingen registreringer i denne periode.')),rules:rulePage,calendar:calendarPage,sim:simulator,assistant:assistantPage}[page];
  const toolbar=periodToolbar({...ctx,jobFilter:ctx.job.id}).replace('<option value="">Alle job</option>','');
  return nav+workspaceHeading(ctx,tabs[page],descriptions[page],'pay')+toolbar+body(ctx);
}
function saveProfile(ctx,p){
  const prior=ctx.state.jobs;
  if(!prior.includes(ctx.job))throw Error('Jobbet er ændret. Åbn formularen igen.');
  const jobs=prior.map(j=>j===ctx.job?{...j,payroll:p}:j);
  const result=validateState({...ctx.state,jobs});
  if(!result.ok)throw Error(result.errors[0]);
  ctx.state.jobs=jobs;
  try{if(ctx.save()===false)throw Error('Ændringen kunne ikke gemmes.');}
  catch(error){ctx.state.jobs=prior;(ctx.rollbackDraft||ctx.render)();throw error;}
  ctx.toast('Lønoplysningerne er gemt.');
  return true;
}
const fields=()=>input('from','Gælder fra',todayISO(),'date','required')+input('to','Sidste dag · valgfri','','date')+
  select('scope','Aftalegrundlag',scopes,'personal')+select('status','Kildestatus',status,'user');
const approval=()=>check('approved','Jeg godkender denne regel for jobbet. Uden godkendelse gemmes kun et forslag.')+
  check('retro','Jeg godkender særskilt genberegning af tidligere datoer. Dokumentér efterbetalingen i kilden.');
const baseNames=Object.fromEntries(Object.entries(bases).filter(([k])=>k!=='grossWithAccruals'));
function newItem(ctx,kind,preset={}){
  const job=ctx.job,p=job.payroll||{},now=effectiveJob(job,todayISO());
  const title={profile:'Ny aftaleversion',event:'Satsregulering',rule:'Søn-, helligdags- eller tidsregel',day:'Lokal kalenderdag',ledger:'Udbetaling eller regulering'}[kind];
  const common=input('name','Navn',preset.name||'','text','required maxlength="200"')+input('source','Kilde, bilag eller begrundelse',preset.source||'','text','required maxlength="1000"');
  const profile=select('overtimeRule','Overarbejde',{atlFixed:'ATL · kompatibilitet',manual:'Manuel'},now.overtimeRule)+
    select('restDayOvertimeRule','Ugentlig fridag',{review:'Til kontrol',tier2:'Sats 2',first3:'Første tre timer på sats 1'},now.restDayOvertimeRule||'review')+
    num('weekDays','Individuel ordning · dage pr. uge',now.weekDays,1,7,1)+num('dayHours','Individuel ordning · timer pr. dag',now.dayHours,0.01,24)+
    check('guaranteed','Individuel ordning har akkordgaranti',now.guaranteed)+check('shIncluded','SH er indeholdt i frivalgsprocenten',now.shIncluded)+
    ['choiceBase','holidayBase','employeeBase','employerBase','shBase','otherBase'].map(k=>select(k,settings[k],['choiceBase','holidayBase'].includes(k)?baseNames:bases,now[k]||(['employeeBase','employerBase'].includes(k)?now.pensionBase:'gross'))).join('');
  const event=preset.changes?`<div class="full">${preset.changes.map(c=>pair(amounts[c.field],describe(c))).join('')}</div>`:
    select('field','Lønart',amounts,preset.issue?.field||'hourlyRate')+select('op','Ændring',{set:'Ny sats eller procent',add:'Fast ændring / procentpoint',percent:'Relativ ændring i %'},'set')+num('value','Beløb eller procent','',-100000,100000,0.01,'required');
  const rule=select('when','Gælder ved',conditions,preset.when||'sunday')+select('type','Betalingsform',formats,preset.type||'hour')+
    num('value','Beløb, faktor, procent eller timer',preset.value??0)+select('basis','Grundlag for procent og faktor',{base:'Grundløn',paid:'Løn inkl. overtid'},'base')+
    input('start','Fra kl. · valgfri',preset.start,'time')+input('end','Til kl. · valgfri',preset.end,'time')+
    select('combine','Samspil med andre tillæg',{highest:'Højeste sats',stack:'Kombinér',replace:'Erstat'},preset.combine||'highest')+
    num('priority','Prioritet · 100 er højest',10,0,100,1)+num('freeHours','Timegrundlag ved arbejdsfri SH · kun timesatser','',0.01,24)+
    '<p class="muted full">Erstat fjerner overtidstillæg og lavere prioriterede tillæg i samme tidsrum. Dagsbeløb sammenlignes særskilt. Minimum udfylder kun manglende timer. Brug en registreret fridag ved arbejdsfri SH. Styktillæg er ekstra betaling pr. registreret tømning for hele vagten. Vælg Kombinér og undlad klokkeslæt.</p>';
  const day=select('kind','Klassifikation',{agreement:'Aftalebestemt fridag',mark:'Virksomhedens mærkedag'},'mark');
  const ledger=select('account','Konto',{...accounts,grossPay:'Bruttoløn · kun korrektion'},'choice')+
    select('kind','Handling',{correction:'Regulering med fortegn',payout:'Udbetaling fra saldo'},'correction')+
    num('amount','Beløb i kr.','',-1e8,1e8,0.01,'required');
  const dated=!['day','ledger'].includes(kind);
  const html=common+(dated?fields():input('date','Dato',todayISO(),'date','required'))+
    ({profile,event,rule,day,ledger})[kind]+(dated?approval():check('approved','Jeg godkender posteringen for jobbet.')+check('retro','Jeg godkender ændring af historiske datoer.'));
  ctx.modal(title,`<p>${esc(job.name)} · ${esc(preset.note||'Alle ændringer kræver dit valg.')}</p><div class="form-grid">${html}</div>${preset.issue?'<div data-review-preview aria-live="polite"></div>':''}`,data=>{
    const v=k=>String(data.get(k)??'').trim();
    const r={id:uid(),name:v('name'),source:v('source'),approved:data.has('approved')};
    if(dated){
      Object.assign(r,{scope:v('scope'),status:v('status'),from:v('from'),to:v('to'),retro:data.has('retro')});
      if(r.approved)r.approvedOn=todayISO();
      if(r.approved&&r.from<todayISO()&&!r.retro)throw Error('Godkend tilbagevirkende kraft særskilt.');
      if(r.approved&&r.status==='verified'&&r.source.length<5)throw Error('Angiv en dokumentationshenvisning.');
    }else{
      if(!r.approved)throw Error('Godkend posteringen først.');
      if(v('date')<todayISO()&&!data.has('retro'))throw Error('Godkend ændring af historiske datoer først.');
      Object.assign(r,{date:v('date'),kind:v('kind')});
    }
    if(kind==='event'){
      r.changes=preset.changes||[{field:v('field'),op:v('op'),value:Number(v('value'))}];
      if(preset.ot&&effectiveJob(job,r.from).overtimeRateType!=='supplement')throw Error('Denne sats er et tillæg. Kontrollér kontraktens satsformat.');
    }
    if(kind==='profile'){
      if(Boolean(v('weekDays'))!==Boolean(v('dayHours')))throw Error('Angiv både dage og timer for en individuel ordning.');
      const values={};
      for(const field of Object.keys(settings)){
        if(['weekDays','dayHours'].includes(field)){if(v(field))values[field]=Number(v(field));}
        else if(['shIncluded','guaranteed'].includes(field))values[field]=data.has(field);
        else values[field]=v(field);
      }
      r.changes=Object.entries(values).map(([field,value])=>({field,value,op:'set'}));
    }
    if(kind==='rule'){
      for(const k of ['when','type','basis','start','end','combine'])r[k]=v(k);
      Object.assign(r,{priority:Number(v('priority')),value:Number(v('value'))});
      if(r.type==='piece'&&(r.when==='free'||r.start||r.end||r.combine!=='stack'))throw Error('Styktillæg kræver en arbejdsdag, hele vagten og Kombinér.');
      if(r.when==='free'&&!['day','minimum'].includes(r.type)){
        if(!v('freeHours'))throw Error('Angiv timegrundlaget for betaling på den arbejdsfri helligdag.');
        r.freeHours=Number(v('freeHours'));
      }
      if(r.when==='free'&&(r.start||r.end))throw Error('En arbejdsfri dag har ingen vagttider.');

    }
    if(kind==='ledger')Object.assign(r,{account:v('account'),amount:Number(v('amount'))});
    const key={profile:'events',event:'events',rule:'rules',day:'days',ledger:'ledger'}[kind];
    return saveProfile(ctx,{...p,[key]:[...(p[key]||[]),r]});
  },{submitLabel:'Gem på jobbet'});
  const form=document.querySelector('#modal-form');
  for(const field of ['from','scope','status'])if(preset[field])form.elements[field].value=preset[field];
  if(preset.issue){
    const target=form.querySelector('[data-review-preview]');
    focusIssue(form,{...preset.issue,field:'value'});
    form.addEventListener('input',()=>{
      const data=new FormData(form);
      if(!data.get('value')||!data.get('from')){target.textContent='Angiv dato og værdi for at se konsekvensen ved godkendelse.';return;}
      const draft={id:'review-draft',name:'Forslag',approved:true,from:data.get('from'),to:data.get('to'),
        changes:[{field:data.get('field'),op:data.get('op'),value:Number(data.get('value'))}]};
      const next={...job,payroll:{...p,events:[...(p.events||[]),draft]}};
      try{
        showComparison(form,compareDraft(ctx.state,ctx.calcs,{job:next,entryId:preset.issue.entryId}),esc);
        target.insertAdjacentHTML('afterbegin','<strong>Konsekvens ved godkendelse</strong>');
      }catch{target.textContent='Kontrollér dato og sats. Konsekvensen kunne ikke beregnes.';}
    });
  }
}

function atlModal(ctx){
  const source='ATL/3F 2025–2028, Bog I, ';
  const items=atl2027.map(([field,op,value,paragraph,name])=>({name,source:source+paragraph,ot:field.startsWith('overtime'),changes:[{field,op,value}]}));
  for(const [start,end,value] of [['18:00','23:00',48.57],['23:00','06:00',54.49]])items.push({
    name:'Aftalt forskudt tid '+start+'–'+end,source:source+'§ 4, stk. 5 b',start,end,when:'all',type:'hour',value,combine:'stack'
  });
  const html=`<p>Kontrollér lokalaftalen og din kontrakt. Vælg kun en lønart, hvis den gælder for dig. En generel grundløn på 164,15 kr. erstatter ikke en samlet renovationsløn. Frivalg på 16,75 % kan være sammensat af flere ordninger.</p>
    <div class="pay-actions">${items.map((r,i)=>button('preset:'+i,r.name+' · '+hours(r.value??r.changes[0].value))).join('')}</div>
    <p>Vælg særskilt hver ændring. Ingen ny sats for 2028 er lagt ind. Se ATL-2027-2028.md i udgivelsespakken.</p>`;
  ctx.modal('ATL · 1. marts 2027',html,()=>true,{submitLabel:'Luk'});
  document.querySelectorAll('#editor [data-pay]').forEach(b=>b.onclick=()=>{
    const r=items[Number(b.dataset.pay.split(':')[1])];
    newItem(ctx,r.changes?'event':'rule',{...r,from:'2027-03-01',scope:'atl',status:'verified',note:'Dokumenteret generel sats. Godkend kun efter kontrol af dine lokale vilkår og bestående tillæg.'});
  });
}
function changeItem(ctx,action,key,id){
  const p=ctx.job.payroll,item=p[key].find(r=>r.id===id);
  if(!item)return;
  const approved=action==='approve';
  const review=item.changes?.map(describe).join(' · ')||[conditions[item.when],formats[item.type],item.value,item.combine].join(' · ');
  const info=`<h3>${esc(item.name)}</h3><p>${esc(review)} · ${esc(item.source)}</p><p>Fra ${esc(item.from)}${item.to?' til '+esc(item.to):''}</p>`;
  ctx.modal(approved?'Godkend ændring':'Afslut regel',info+(approved?'':input('to','Sidste gyldige dag',todayISO(),'date','required'))+
    check('retro','Jeg godkender særskilt eventuel genberegning af historiske arbejdsdage.'),data=>{
      const next={...item};
      if(approved)Object.assign(next,{approved:true,approvedOn:todayISO(),retro:data.has('retro')});
      else{
        next.to=data.get('to');
        if(next.to<todayISO()&&!data.has('retro'))throw Error('Godkend ændring af historiske datoer først.');
      }
      if(approved&&next.scope==='atl'&&next.changes?.some(c=>c.field.startsWith('overtimeRate'))&&effectiveJob(ctx.job,next.from).overtimeRateType!=='supplement')throw Error('Kontrollér kontraktens overtidstillæg.');
      return saveProfile(ctx,{...p,[key]:p[key].map(r=>r===item?next:r)});
    },{submitLabel:approved?'Godkend for dette job':'Afslut regel'});
}
function qualityLab(ctx){
  const tests=selfTest(),checked=validateState(ctx.state);
  const mismatch=ctx.calcs.filter(r=>Math.abs(r.basePay+r.overtimePay+r.extraPay-r.grossPay)>0.005);
  ctx.modal('Quality Lab',`<p class="muted">Lokal kontrol med fiktive vagter. Se ændringer og test i CHANGELOG.md.</p>
    ${pair('App / motor','3.5.8 / '+ENGINE)}${pair('Cache',ctx.cacheVersion||'Ingen aktiv version')}
    ${pair('Migrering',ctx.migrationStatus)}${pair('Synkronisering',ctx.syncStatus)}
    ${pair('Validering',checked.ok?'Godkendt':checked.errors.join(' '))}
    ${pair('Afvigelser i bruttoløn',mismatch.length)}${pair('Registreringer til kontrol',ctx.calcs.filter(needsPayrollReview).length)}
    ${ctx.state.jobs.map(j=>pair(j.name,showProfile(effectiveJob(j,todayISO())))).join('')}
    ${pair('Selvtest',tests.filter(t=>t.pass).length+' bestået · '+tests.filter(t=>!t.pass).length+' fejlet')}
    ${tests.map(t=>pair(t.name,money(t.actual)+' / '+money(t.expected))).join('')}
    ${num('labHours','Fiktiv timeløn · 8 timer på en søndag',100)}
    <p aria-live="polite" id="lab-output"></p>`,data=>{
      const result=simulate(defaultJob({hourlyRate:Number(data.get('labHours')),scheme:'5',overtimeRule:'atlFixed',overtimeRateType:'supplement',overtimeRate2:50}),{from:'2026-12-20'});
      document.querySelector('#lab-output').textContent='Med et fiktivt tillæg på 50 kr./t. bliver beløbet '+money(result.sum.grossPay);
      return false;
    },{submitLabel:'Prøv fiktiv vagt'});
}
function exportJson(data,name){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.download=name+'-'+todayISO()+'.json';link.href=url;link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export function openReviewRules(ctx,issue){
  newItem(ctx,'event',{issue,note:'Kontrollér SH-opsparing og frivalg for den berørte dato. Et forslag er inaktivt, indtil du godkender det.'});
}
export function bindPayroll(ctx){
  const go=tab=>{page=tab;if(ctx.view!=='loen')ctx.navigate('loen');else ctx.render();};
  for(const b of document.querySelectorAll('#main [data-pay]'))b.onclick=()=>{
    const [action,arg,...rest]=b.dataset.pay.split(':');
    switch(action){
      case 'tab':return go(arg);
      case 'transfer':return editTransfer(ctx,arg);
      case 'add':return newItem(ctx,arg);
      case 'audit':{
        const result=retroAudit(ctx.state,ctx.job,arg,rest.join(':'));
        const body=message('Skøn med og uden denne regulering frem til '+result.until+'. Andre godkendte ændringer fastholdes. Ingen udbetaling bogføres automatisk.')+
          pair('Ændring i brutto',money(result.grossDifference))+
          Object.entries(accounts).map(([field,label])=>pair(label,money(result.after[field]-result.before[field]))).join('')+
          result.lines.map(l=>pair(l.date,money(l.before)+' → '+money(l.after))).join('');
        ctx.modal('Efterbetaling',body,()=>exportJson(result,'efterbetaling'),{submitLabel:'Eksportér dokumentation'});
        break;
      }
      case 'toggle':{
        const p=ctx.job.payroll,item=p.days.find(r=>r.id===rest.join(':'));
        if(!item)return;
        return ctx.showConfirm('Ændr lokal kalenderdag?',item.date+' · '+item.name+'. Det kan genberegne tidligere vagter og hele ugens fordeling.',()=>saveProfile(ctx,{...p,days:p.days.map(r=>r===item?{...r,approved:!r.approved}:r)}));
      }
      case 'approve':case 'end':return changeItem(ctx,action,arg,rest.join(':'));
      case 'lab':return qualityLab(ctx);
      case 'slip':return editPayslip(ctx);
      case 'atl':return atlModal(ctx);
      case 'savings':return newItem(ctx,'event',{name:'Individuel opsparingsprofil',source:'Brugeroplyste procenter · kontrollér aftale',
        changes:Object.entries(suggestedSavings).map(([field,value])=>({field,value,op:'set'}))});
      case 'years':return runSimulation(ctx,true);
      case 'clear':document.querySelector('#sim-results').replaceChildren();break;
      case 'mode':return ctx.modal('Lønassistent',select('mode','Automatisering',automation,ctx.job.payroll?.automation||'ask')+
        '<p>Automatisk viser de første tre kontrolpunkter i overblikket. Spørg mig viser antallet og lader dig åbne listen. Manuel holder forslag i Lønassistent. Satsvarsler vises i alle tilstande.</p>',
        d=>saveProfile(ctx,{...ctx.job.payroll,automation:d.get('mode')}));
      case 'export':{
        const data={job:ctx.job.name,engine:ENGINE,slips:slipsFor(ctx)};
        exportJson(data,'loenkontrol');break;
      }
    }
  };
  document.querySelector('#pay-sim')?.addEventListener('submit',e=>{e.preventDefault();runSimulation(ctx);});
  document.querySelector('#forecast-hours')?.addEventListener('input',e=>{
    if(e.target.validity.valid)document.querySelector('#pay-events').innerHTML=calendarLines(payCalendar(ctx.job,todayISO(),Number(e.target.value)));
  });
  document.querySelector('#slip-pdf')?.addEventListener('change',async e=>{
    const input=e.target,file=input.files[0],node=document.querySelector('#pdf-status'),state=ctx.state;
    if(!file)return;
    input.disabled=true;node.textContent='Læser lokalt …';
    try{
      const doc=await extractPdf(file,{ocr:document.querySelector('[name="ocrAll"]').checked?'all':'auto'});
      if(!input.isConnected||ctx.state!==state||document.querySelector('dialog[open]'))return;
      const result=readSlip(pdfText(doc));
      editPayslip(ctx,null,{...result,warnings:doc.warnings});
      node.textContent='Forslag klar. Filen gemmes ikke.';
    }catch(error){node.textContent=error.message;}finally{input.value='';input.disabled=false;}
  });
}
