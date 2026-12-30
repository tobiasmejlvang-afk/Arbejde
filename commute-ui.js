import {todayISO} from './domain.js';
import {workspaceHeading} from './experience.js';
import {SKAT, AREAS, years, calculateCommute, readOptions, defaults, metres, targetDays} from './commute.js';
import {findCommute, splitRoute, ROUTE_DISCLOSURE, ROUTE_CREDITS} from './commute-route.js';

const names = 'Januar Februar Marts April Maj Juni Juli August September Oktober November December'.split(' ');
const price = new Intl.NumberFormat('da-DK',{minimumFractionDigits:2,maximumFractionDigits:2});
const km = m => (m / 1000).toLocaleString('da-DK',{maximumFractionDigits:3});
const distance = m => String(m / 1000).replace('.',',');
const money = a => price.format(a / 100000) + ' kr.';
const link = (url, name) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${name}</a>`;
const message = 'Brug et positivt kilometertal med højst fire cifre før kommaet og tre efter.';
const field = (id, label, value, placeholder, type='text') => `<label class="field">${label}
  <input id="commute-${id}" inputmode="${type}" autocomplete="off" spellcheck="false"
    maxlength="${type==='text'?160:8}" value="${value}" placeholder="${placeholder}"></label>`;

function routePanel(o, escape, addr) {
  return `<section class="card cm-route">
    <h2>Din vej til arbejde</h2>
    <p>Udfyld begge adresser, eller indsæt hele ruten som “adresse til adresse” i det første felt. Brug den normale vej uden private omveje.</p>
    <div class="cm-address">
      ${field('home','Hjemmeadresse',escape(addr.home),'Vejnavn 12, 1234 By')}
      ${field('work','Arbejdspladsens adresse',escape(addr.work),'Vejnavn 34, 1234 By')}
    </div>
    <p class="cm-fine">${ROUTE_DISCLOSURE}</p>
    <div class="cm-actions">
      <button class="button secondary" id="commute-route">Beregn afstand</button>
      <button class="text-button" id="commute-manual">Brug manuel afstand</button>
    </div>
    <p id="commute-result" role="status"></p>
    <p class="cm-credits">${ROUTE_CREDITS.map(c=>link(c.url,c.name)).join(' · ')}</p>
    <div class="cm-legs">
      ${field('out','Til arbejde (km)',escape(o.out),'Fx 30','decimal')}
      ${field('back','Hjem igen (km)',escape(o.back),'Samme som ud','decimal')}
    </div>
    <p class="cm-fine">Lad hjemturen stå tom, hvis turen er lige lang begge veje. Begge afstande gælder hele året, undtagen dage du selv retter.</p>
    <label class="field">Sats efter din bopæl
      <select id="commute-area">
        <option value="normal">Almindelig sats</option>
        <option value="area" ${o.special?'selected':''}>Yderkommune eller omfattet småø</option>
      </select>
    </label>
    <p class="cm-fine">Bor du fx i Struer Kommune? Tjek, om din bopæl står på ${link(AREAS,'SKATs liste over særlige områder')}.</p>
    <div id="commute-breakdown"></div>
  </section>`;
}

function monthly(m, forecast, o, ctx, expanded) {
  const name = names[m.month-1], esc = ctx.escape;
  const rows = m.days.map(d=>{
    const stamp = d.date.slice(8)+'.'+d.date.slice(5,7);
    const jobs = [...new Set(d.shifts.map(s=>ctx.state.jobs.find(j=>j.id===s.jobId)?.name||'Job'))];
    return `<div class="cm-day" data-commute-date="${d.date}">
      <label><input type="checkbox" data-include="${d.date}" ${d.skip?'':'checked'}>
        <span>${stamp}<small>${esc(jobs.join(' · '))}${d.shifts.length>1?' · '+d.shifts.length+' vagter':''}</small></span></label>
      <input class="cm-km" inputmode="decimal" maxlength="8" data-km="${d.date}"
        aria-label="Samlet km ${stamp}" value="${esc(d.km)}" ${d.skip?'disabled':''}>
      <span data-day-price></span>
    </div>`;
  }).join('');
  return `<div class="cm-month" data-month="${m.month}">
    <div class="cm-row">
      <button aria-controls="cm-days-${m.month}" aria-expanded="${expanded}" data-expand="${m.month}" ${rows?'':'disabled'}>
        <span aria-hidden="true">${rows?'›':'·'}</span>${name}</button>
      <span data-trips></span>
      ${forecast?`<input inputmode="numeric" data-target="${m.month}" aria-label="Forventede kørselsdage i ${name.toLowerCase()} i alt" maxlength="2" value="${esc(o.targets[m.month]||'')}">`:''}
      <strong data-price></strong>
    </div>
    <small data-adjust hidden></small>
    <div class="cm-dates" id="cm-days-${m.month}" ${expanded?'':'hidden'}>
      <div class="cm-day cm-head"><span>Kørt</span><span>Km i alt</span><span>Fradrag</span></div>
      ${rows}
    </div>
  </div>`;
}

function breakdown({bands, base}) {
  if (!bands) return '<p>Der er ingen bekræftede satser for året. Beløb og kopiering er slået fra.</p>';
  const line = (label, m, rate) => `<div><span>${label}</span>
    <span>${base?km(m)+' × ':''}${price.format(rate/100)} kr.${base?'':' / km'}</span></div>`;
  return `<div class="cm-math">
    <h3>Fradrag pr. kørselsdag</h3>
    <div><span>Tur og retur</span><strong>${base?km(base.total)+' km':'—'}</strong></div>
    <div><span>Første 24 km i alt</span><span>0,00 kr.</span></div>
    ${line('Over 24 til 120 km',base?.middle,bands[0])}
    ${line('Over 120 km',base?.high,bands[1])}
    <div><strong>Pr. dag</strong><strong>${base?money(base.amount):'—'}</strong></div>
    ${base && base.total<=24000?'<p>Den daglige tur er højst 24 km og giver derfor 0 kr. i kilometerfradrag.</p>':''}
  </div>`;
}

function summary(ctx, result, forecast, valid) {
  const {work, trips, extra, distance, amount, ready, copy, year} = result;
  const visible = ready && valid;
  const count = (title, value, attr='')=>`<div><span>${title}</span><b ${attr}>${value}</b></div>`;
  return `<div class="cm-total">
    <span class="section-label">${forecast?'FORVENTET FRADRAG':'KØRSELSFRADRAG'} · ${year}</span>
    <strong data-total>${visible?money(amount):'—'}</strong>
    <span>${forecast?'Forskudsopgørelse · felt 417':'Årsopgørelse · rubrik 51'}</span>
  </div>
  <div class="cm-counts">
    ${count('Arbejdsdage',work,'data-work-count')}
    ${count('Kørselsdage',trips,'data-trip-count')}
    ${forecast?count('Forventet i alt',trips+extra,'data-expected'):''}
    ${count('Km i alt',visible?km(distance):'—')}
  </div>
  <div class="cm-copy">
    <button class="button primary" id="commute-copy" ${visible&&copy?'':'disabled'}>${ctx.icon('wallet',18)} Kopiér beløb</button>
    <span>${visible&&copy?'Kopierer '+copy+' kr. uden øre':'Ingen sum klar endnu'}</span>
  </div>`;
}

// This private sidecar is independent of the payroll document, cloud and backup.
export function createCommute(storage, workspace) {
  let key, owner, year, forecast, options, raw, problem, pending, pageNode, refresh;
  let changedAddress, addr, status, invalid, expanded, asOf, midnight;
  const demo = new Map();
  const read = () => owner==='demo' ? demo.get(key)??null : storage.getItem(key);

  function checkDate() {
    if (!pageNode || asOf === todayISO()) return;
    if (year === +asOf.slice(0,4) && year !== +todayISO().slice(0,4) && !changedAddress && !invalid && !problem && !pending) {
      load(+todayISO().slice(0,4));
    }
    refresh();
  }

  function cancel() {
    pending?.abort();
    pending = null;
  }
  function load(y) {
    cancel();
    year = y;
    key = 'arbejde.commute.v1.'+owner+'.'+year;
    addr = {home:'',work:''};
    expanded = new Set();
    changedAddress = false;
    invalid = false;
    problem = status = '';
    try {
      raw = read();
      options = readOptions(raw, year);
    } catch {
      options = defaults();
      problem = 'Kørselsindstillingerne kan ikke læses. De gemte data bevares. Kopiering er blokeret.';
    }
  }

  function persist() {
    if (problem || invalid) return;
    try {
      const next = JSON.stringify(options);
      readOptions(next, year);
      if (read() !== raw) {
        problem = 'En anden fane har ændret kørslen. Genindlæs dens indstillinger, før du fortsætter.';
        return;
      }
      if (owner==='demo') demo.set(key,next);
      else storage.setItem(key,next);
      raw = next;
    } catch {
      problem = 'Kunne ikke gemme på enheden. Notér dine rettelser, før du forlader siden.';
    }
  }

  function page(ctx) {
    const current = +todayISO().slice(0,4);
    if (owner !== workspace()) {
      owner = workspace();
      forecast = false;
      load(current);
    }
    asOf = todayISO();
    const model = calculateCommute(ctx.state.entries, year, asOf, options, forecast);
    const available = [...new Set([...years,current])].sort((a,b)=>a-b);
    const heading = workspaceHeading(ctx,'Befordringsfradrag','Fra registrerede arbejdsdage til kørselsfradrag hos SKAT.','vehicle');
    return `<div id="commute" class="${forecast?'cm-forecast':''}">${heading}
      <div class="cm-controls">
        <div role="group" aria-label="Vælg opgørelse">
          <button data-mode="actual" aria-pressed="${!forecast}">Årsopgørelse</button>
          <button data-mode="forecast" aria-pressed="${forecast}">Forskudsopgørelse</button>
        </div>
        <label>Indkomstår <select id="commute-year">
          ${available.map(v=>`<option ${v===year?'selected':''}>${v}</option>`).join('')}
        </select></label>
      </div>
      <div class="card cm-summary" aria-live="polite"></div>
      <p class="cm-error" id="commute-warning" role="alert"></p>
      <div class="cm-error" id="commute-storage" hidden><span></span>
        <button class="button secondary">Hent gemte indstillinger igen</button></div>
      <div id="commute-clipboard" hidden><label class="field">Markér og kopiér beløbet manuelt
        <input readonly></label></div>
      <div class="cm-grid">
        ${routePanel(options,ctx.escape,addr)}
        <section class="card cm-calendar">
          <h2>${forecast?'Forventede kørselsdage':'Kørsel måned for måned'}</h2>
          <p>${forecast?'Angiv månedens samlede antal kørselsdage i feltet Skøn. Et tomt felt følger dine registreringer.':'Hver registreret arbejdsdato til og med i dag tæller én gang. Åbn en måned for at fravælge dage eller rette dagens samlede kilometer.'}</p>
          <p id="commute-multiple" class="cm-alert"></p>
          <div class="cm-row cm-head"><span>Måned</span><span>Kørt</span>${forecast?'<span>Skøn</span>':''}<span>Fradrag</span></div>
          ${model.months.map(m=>monthly(m, forecast, options, ctx, expanded.has(m.month))).join('')}
          <p class="cm-fine">${forecast?'Kun dage ud over de registrerede tilføjes i skønnet. De ændrer aldrig årsopgørelsen.':'Nattevagter tæller på startdatoen. En tom afstand på en dato følger din normale tur og retur.'}</p>
        </section>
      </div>
      <div class="card cm-notes">
        <h2>Inden du bruger beløbet</h2>
        <p>Medtag kun dage med transport for egen regning. Fjern fx hjemmearbejde, fri bil og arbejdsgiverbetalt kørsel. Ved flere arbejdssteder eller ture skal du rette den samlede afstand på dagen. De første 24 km trækkes kun fra én gang.</p>
        <p>Beløbet er dit kilometerfradrag. Skattebesparelsen er lavere. Brug ${link(SKAT,'Skattestyrelsens vejledning')} og kontrollér afstand og månedstal i TastSelv. Du kan blive bedt om at indtaste ruten og dagene. Bro, færge og eventuelle ekstra fradrag er ikke medregnet.</p>
        <p>Adresser gemmes ikke af appen. Kilometer, satsvalg, skøn og undtagelser gemmes kun på denne enhed pr. arbejdsrum og indkomstår. De indgår hverken i synkronisering eller i sikkerhedskopien af dine arbejdstider.</p>
      </div>
    </div>`;
  }

  function bind(ctx) {
    cancel();
    clearTimeout(midnight);
    pageNode = document.getElementById('commute');
    refresh = ctx.render;
    if (!pageNode) {
      owner = undefined;
      addr = null;
      status = '';
      return;
    }
    const nextDay = new Date();
    nextDay.setHours(24,0,0,100);
    midnight = setTimeout(checkDate, Math.max(100, nextDay.getTime() - Date.now()));
    const root = pageNode;
    const find = id => root.querySelector('#commute-'+id);
    const get = selector => root.querySelector(selector);
    const active = () => root.isConnected && workspace()===owner;
    const out = find('out'), back = find('back'), lookup = find('route');
    const selectMode = () => forecast?'forecast':'actual';

    function draw(save=false) {
      const result = calculateCommute(ctx.state.entries, year, asOf, options, forecast);
      let error = '';
      const check = (el, bad, text) => {
        el.setAttribute('aria-invalid',String(!!bad));
        if (bad && !error) error = text;
      };
      check(out,options.out && !metres(options.out),message);
      check(back,options.back && !metres(options.back),message);
      for (const m of result.months) {
        const node = get(`[data-month="${m.month}"]`);
        node.querySelector('[data-trips]').textContent = String(m.trips);
        const target = node.querySelector('[data-target]');
        if (target) {
          target.placeholder = String(m.trips);
          check(target,target.value && targetDays(target.value,year,m.month)===null,
            names[m.month-1]+' skal være et helt antal dage fra 0 til '+m.length+'.');
        }
        const note = node.querySelector('[data-adjust]');
        note.hidden = !m.adjusted;
        if (m.adjusted) note.textContent = 'Tilpasset til '+(m.trips+m.extra)+' dage ud fra kørte og fravalgte dage.';
        for (const d of m.days) {
          const row = node.querySelector(`[data-commute-date="${d.date}"]`);
          const input = row.querySelector('[data-km]');
          input.disabled = d.skip;
          input.placeholder = result.base ? distance(result.base.total) : 'Km';
          check(input,d.km && !metres(d.km),message);
          row.querySelector('[data-day-price]').textContent = d.skip?'Fravalgt':d.trip?money(d.trip.amount):'—';
        }
      }
      invalid = Boolean(error);
      if (save && !invalid) persist();
      const available = !invalid && !changedAddress && !pending && !ctx.needsRecovery && !problem;
      if (!error && ctx.needsRecovery) error = 'Gendan dine arbejdsregistreringer, før du bruger fradraget.';
      if (!error && changedAddress && !pending) error = 'Beregn ruten for adresserne, eller vælg manuel afstand.';
      if (!error && !result.bands) error = 'Satserne for '+year+' er endnu ikke tilgængelige.';
      if (!error && !result.ready && !pending) error = 'Indtast afstanden til arbejde for at se dit fradrag.';
      if (!error && !pending && !result.trips && !result.extra) error = forecast
        ? 'Indtast forventede kørselsdage pr. måned for at beregne dit skøn.'
        : 'Ingen kørselsdage i året. Brug Forskudsopgørelse til at regne på fremtidige ture.';
      const multi = result.multiple;
      const severalJobs = new Set(ctx.state.entries.filter(e=>e.type==='work' && e.date.startsWith(year+'-') && e.date<=asOf).map(e=>e.jobId)).size>1;
      find('multiple').textContent = [
        severalJobs ? 'Der indgår flere job. Ret afstande for andre arbejdssteder.' : '',
        multi ? 'Flere vagter på '+(multi===1?'én dato':multi+' datoer')+'. Kontrollér, om du har kørt mere end én tur.' : ''
      ].filter(Boolean).join(' ');
      for (const m of result.months) {
        const cell = get(`[data-month="${m.month}"] [data-price]`);
        cell.textContent = result.ready && available && m.trips+m.extra ? money(m.amount) : '—';
      }
      find('warning').textContent = error;
      find('result').textContent = pending?'Finder ruten begge veje. Det kan tage op til 35 sekunder. Vælg manuel afstand for at afbryde.':status;
      lookup.textContent = pending?'Beregner …':changedAddress && status?'Prøv igen':'Beregn afstand';
      find('storage').hidden = !problem;
      find('storage').querySelector('span').textContent = problem;
      find('clipboard').hidden = true;
      find('breakdown').innerHTML = breakdown(result);
      lookup.disabled = Boolean(pending);
      const hero = get('.cm-summary');
      hero.innerHTML = summary(ctx,result,forecast,available);
      const copyButton = find('copy');
      copyButton.onclick = async () => {
        if (!active() || !available || !result.copy) return;
        if (asOf !== todayISO()) { checkDate(); return; }
        try {
          await navigator.clipboard.writeText(result.copy);
          if (active()) ctx.toast(result.copy+' kr. kopieret');
        } catch {
          if (!active() || !copyButton.isConnected || copyButton.disabled) return;
          const holder = find('clipboard');
          holder.hidden = false;
          const box = holder.querySelector('input');
          box.value = result.copy;
          box.focus();
          box.select();
        }
      };
    }

    function resetLookup() {
      cancel();
      status = '';
      changedAddress = false;
    }
    find('storage').querySelector('button').onclick = () => { load(year); ctx.render(); };
    find('year').onchange = e => {
      if (invalid || (problem && !window.confirm('Forlad året uden at gemme ændringerne?'))) {
        e.target.value = year;
        return;
      }
      load(+e.target.value);
      forecast = year > +todayISO().slice(0,4);
      ctx.render();
      document.getElementById('commute-year')?.focus({preventScroll:true});
    };
    root.querySelectorAll('[data-mode]').forEach(button => button.onclick = () => {
      if (invalid || button.dataset.mode===selectMode()) return;
      forecast = !forecast;
      ctx.render();
      pageNode?.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    });
    function readAddresses(split) {
      addr.home = find('home').value;
      addr.work = find('work').value;
      const pair = split && !addr.work.trim() && splitRoute(addr.home);
      if (pair) {
        find('home').value = addr.home = pair[0];
        find('work').value = addr.work = pair[1];
      }
    }
    for (const id of ['home','work']) find(id).oninput = e => {
      resetLookup();
      readAddresses(id==='home' && (e.inputType==='insertFromPaste' || e.data?.length > 1));
      changedAddress = Boolean(addr.home.trim() || addr.work.trim());
      draw();
    };
    find('manual').onclick = () => {
      resetLookup();
      find('home').value = addr.home = '';
      find('work').value = addr.work = '';
      out.focus();
      draw();
    };
    lookup.onclick = async () => {
      if (pending || !active()) return;
      // Browser autofill can update visible fields without dispatching input.
      readAddresses(true);
      const task = new AbortController();
      pending = task;
      changedAddress = true;
      draw();
      try {
        const trip = await findCommute(addr.home, addr.work, {
          signal:task.signal, retry:true,
          progress:text=>{
            if (active() && pending===task) find('result').textContent = text+' Du kan afbryde ved at vælge manuel afstand.';
          }
        });
        if (!active() || pending!==task) return;
        out.value = options.out = distance(trip.outMeters);
        back.value = options.back = distance(trip.backMeters);
        status = km(trip.outMeters)+' km ud og '+km(trip.backMeters)+' km hjem. I alt '+
          km(trip.outMeters+trip.backMeters)+' km pr. dag. Kontrollér afstandene nedenfor.';
        changedAddress = false;
      } catch (e) {
        if (pending!==task || !active()) return;
        status = e.message;
      } finally {
        if (active() && pending===task) {
          pending = null;
          draw(!changedAddress);
        }
      }
    };
    for (const id of ['out','back']) find(id).oninput = e => {
      resetLookup();
      if (addr.home || addr.work) status = 'Manuel afstand. Kontrollér begge retninger.';
      options[id] = e.target.value.trim();
      draw(true);
    };
    find('area').onchange = e => { options.special = e.target.value==='area'; draw(true); };
    root.querySelectorAll('[data-expand]').forEach(btn => btn.onclick = () => {
      const m = Number(btn.dataset.expand);
      if (expanded.has(m)) expanded.delete(m);
      else expanded.add(m);
      btn.setAttribute('aria-expanded',String(expanded.has(m)));
      get('#cm-days-'+m).hidden = !expanded.has(m);
    });
    root.querySelectorAll('[data-target]').forEach(input => input.oninput = () => {
      if (input.value) options.targets[input.dataset.target] = input.value;
      else delete options.targets[input.dataset.target];
      draw(true);
    });
    root.querySelectorAll('[data-commute-date]').forEach(row => {
      const input = row.querySelector('[data-km]');
      const include = row.querySelector('[data-include]');
      const date = row.dataset.commuteDate;
      input.oninput = include.onchange = () => {
        if (!include.checked && !metres(input.value)) input.value = '';
        const km = input.value.trim();
        if (include.checked && !km) delete options.exceptions[date];
        else options.exceptions[date] = {skip:!include.checked,km};
        draw(true);
      };
    });
    draw();
  }

  return {page, bind, checkDate,
    unsaved:()=>Boolean(pageNode && (pending || invalid || changedAddress || problem)),
    changed(event) {
      if (!pageNode || (event.key!==key && event.key!==null)) return;
      if (event.key===key && event.newValue===raw) return;
      if (pending || changedAddress || invalid || problem) {
        problem = 'Kørselsindstillingerne er ændret i en anden fane. Kontrollér dem, før du fortsætter.';
      } else load(year);
      refresh();
    }
  };
}
