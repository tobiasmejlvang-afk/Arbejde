import test from 'node:test';
import assert from 'node:assert/strict';
import {splitRoute,findCommute,ROUTE_CREDITS,ROUTE_DISCLOSURE} from './commute-route.js';

const home = 'Prøvevej 12 a, 1234 Testby';
const work = 'Eksempel Allé 6 5678 Demoby';
function house(street='Prøvevej',housenumber='12A',postcode='1234',city='Testby',coordinates=[9.4,56.2]) {
  return {properties:{type:'house',countrycode:'DK',street,housenumber,postcode,city},
    geometry:{type:'Point',coordinates}};
}
const office = () => house('Eksempel Allé','6','5678','Demoby',[9.5,56.3]);
function route() {
  return {code:'Ok',waypoints:[{distance:6},{distance:21},{distance:6}],
    routes:[{distance:32690,legs:[{distance:16300.4},{distance:16389.6}]}]};
}
function fixture(from=[house()],to=[office()],result=route()) {
  const calls = [], responses = [{features:from},{features:to},result];
  const fetchImpl = async (url,options) => {
    calls.push({url:new URL(url),options});
    return {ok:true,json:async()=>responses.shift()};
  };
  return {calls,fetchImpl};
}

test('Bilruten bevarer forskellige afstande ud og hjem i hele meter', async()=>{
  const mock = fixture([house('Prøvevej','12B'),house(),house()]);
  assert.deepEqual(await findCommute(home,work,mock),{
    homeLabel:'Prøvevej 12A, 1234 Testby',workLabel:'Eksempel Allé 6, 5678 Demoby',
    outMeters:16300,backMeters:16390
  });
  assert.equal(mock.calls.length,3);
  const [a,b,r] = mock.calls.map(call=>call.url);
  assert.equal(a.origin,'https://photon.komoot.io');
  assert.equal(b.origin,a.origin);
  assert.equal(a.pathname,'/structured');
  assert.deepEqual(Object.fromEntries(a.searchParams),{
    countrycode:'dk',postcode:'1234',street:'Prøvevej',housenumber:'12A',layer:'house',limit:'10'
  });
  assert.equal(b.searchParams.get('street'),'Eksempel Allé');
  assert.equal(r.origin,'https://routing.openstreetmap.de');
  assert.equal(r.pathname,'/routed-car/route/v1/driving/9.4,56.2;9.5,56.3;9.4,56.2');
  assert.equal(r.searchParams.get('continue_straight'),'false');
  assert.equal(r.searchParams.get('radiuses'),'100;100;100');
  assert.doesNotMatch(decodeURIComponent(r.href),/Prøvevej|Eksempel/);
  for (const {options} of mock.calls) {
    assert.equal(options.cache,'no-store');
    assert.equal(options.credentials,'omit');
    assert.equal(options.redirect,'error');
    assert.equal(options.referrerPolicy,'origin');
  }
});

test('Valgfrit bynavn, DK-postnummer og normaliseret dansk tekst',async()=>{
  const result = await findCommute(' Prøvevej  12A, DK-1234 ',work.normalize('NFD'),fixture());
  assert.equal(result.homeLabel,'Prøvevej 12A, 1234 Testby');
  assert.equal(result.workLabel,'Eksempel Allé 6, 5678 Demoby');
});

test('Ufuldstændig adresse, etage, dør og ens adresser stoppes før begge opslag',async()=>{
  const mock = fixture();
  for (const address of ['',null,'Prøvevej 1234','Prøvevej 2','Prøvevej 1, 2. tv., 1234 Testby',
    'Prøvevej 2, 12345 Testby','Prøvevej 2, 1234 Testby &token=test','prøvevej 12A 1234']) {
    await assert.rejects(findCommute(home,address,mock),/manuelt/);
  }
  assert.equal(mock.calls.length,0);
});

test('Et forkert husnummer, en anden by eller et upræcist forslag giver ingen rute',async()=>{
  for (const mismatch of [{housenumber:'12'},{housenumber:'12B'},{street:'Prøvevænget'},
    {city:'Naboby'},{postcode:'1235'},{countrycode:'SE'},{type:'street'},{housenumber:null}]) {
    const wrong = house();
    Object.assign(wrong.properties,mismatch);
    const mock = fixture([wrong]);
    await assert.rejects(findCommute(home,work,mock),/Hjemmeadressen.*entydigt.*manuelt/);
    assert.equal(mock.calls.length,1);
  }
});

test('Manglende eller tvetydig arbejdsadresse sender ikke koordinater til rutetjenesten',async()=>{
  const duplicate = office();
  duplicate.geometry.coordinates[0] = 9.6;
  for (const matches of [[],[null],null,[office(),duplicate]]) {
    const mock = fixture([house()],matches);
    await assert.rejects(findCommute(home,work,mock),/Arbejdsadressen.*entydigt/);
    assert.equal(mock.calls.length,2);
  }
});

test('Ugyldige, udenlandske og sammenfaldende koordinater afvises',async()=>{
  for (const coords of [null,[null,56.3],[9.4,'56.3'],[9,NaN],[9.5],[56.3,9.5],[50,56.3],[9.4,56.2]]) {
    const bad = office();
    bad.geometry.coordinates = coords;
    const mock = fixture([house()],[bad]);
    await assert.rejects(findCommute(home,work,mock),/bilrute.*manuelt/);
    assert.equal(mock.calls.length,2);
  }
});

test('Ingen bilrute, manglende hjemtur eller usikker afstand til vej afvises',async()=>{
  for (const result of [null,{}, {code:'NoRoute'}, {...route(),routes:[]},
    {...route(),routes:[{legs:[{distance:16300}]}]}, {...route(),waypoints:[]},
    {...route(),waypoints:[{distance:0},{distance:101},{distance:0}]}]) {
    await assert.rejects(findCommute(home,work,fixture([house()],[office()],result)),/bilrute.*manuelt/);
  }
});

test('Defekte metertal og umuligt korte ruter må ikke give et fradrag',async()=>{
  for (const distance of [null,undefined,'16300.4',0,-2,NaN,Infinity,16300000,400]) {
    const result = route();
    result.routes[0].legs[0].distance = distance;
    result.routes[0].distance = Number(distance)+16389.6;
    await assert.rejects(findCommute(home,work,fixture([house()],[office()],result)),/bilrute.*manuelt/);
  }
  const mismatch = route();
  mismatch.routes[0].distance = 1;
  await assert.rejects(findCommute(home,work,fixture([house()],[office()],mismatch)),/bilrute.*manuelt/);
});

test('Netfejl, uventet JSON og travle tjenester viser en dansk fejl uden følsomme oplysninger',async()=>{
  for (const fetchImpl of [async()=>{throw new Error(home);},async()=>({ok:false,status:503}),
    async()=>({ok:false,status:429}),async()=>({ok:true,json:async()=>{throw new Error(home);}})]) {
    await assert.rejects(findCommute(home,work,{fetchImpl}),error=>{
      assert.match(error.message,/manuelt/);
      assert.doesNotMatch(error.message,/Prøvevej/);
      return true;
    });
  }
});

test('Annullering før og under opslag forhindrer efterfølgende kald',async()=>{
  const abort = new AbortController(), mock = fixture();
  abort.abort();
  await assert.rejects(findCommute(home,work,{...mock,signal:abort.signal}),{name:'AbortError'});
  assert.equal(mock.calls.length,0);
  const current = new AbortController();
  const lookup = findCommute(home,work,{...mock,signal:current.signal});
  current.abort();
  await assert.rejects(lookup,{name:'AbortError'});
  assert.equal(mock.calls.length,1);
  assert.equal(mock.calls[0].options.signal.aborted,true);
});

test('Tidsgrænsen afbryder også en hængende netværksanmodning',async t=>{
  let expire;
  t.mock.method(globalThis,'setTimeout',(fn,delay)=>{assert.equal(delay,35000);expire=fn;});
  const fetchImpl = (_, {signal})=>new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(signal.reason));
  });
  const lookup = findCommute(home,work,{fetchImpl});
  expire();
  await assert.rejects(lookup,/tog for lang tid.*manuelt/);
});

test('Dobbeltklik udløser kun ét ruteopslag',async()=>{
  const mock = fixture();
  await findCommute(home,work,mock);
  await assert.rejects(findCommute(home,work,mock),/Vent/);
  assert.equal(mock.calls.length,3);
});

test('Opslaget oplyser om begge tjenester, rutelogning, kortkilde og fejlrettelse',()=>{
  assert.match(ROUTE_DISCLOSURE,/Photon.*FOSSGIS.*logger.*manuelt/);
  const links = ROUTE_CREDITS.map(c=>c.url);
  assert.ok(links.includes('https://www.openstreetmap.org/copyright'));
  assert.ok(links.includes('https://www.openstreetmap.org/fixthemap'));
  assert.ok(links.includes('https://routing.openstreetmap.de/about.html'));
});

test('Kopieret rute med begge adresser, skilletegn og usynlige mellemrum', async()=>{
  for (const join of [' til ', ' → ', ' - ']) {
    const pair = splitRoute('- '+home+join+work);
    assert.deepEqual(pair,[home,work]);
    const mock = fixture();
    const res = await findCommute('• Prøve\u200Bvej 12\u00a0a ,  1234 Testby.',work,mock);
    assert.equal(res.outMeters,16300);
    assert.equal(mock.calls[0].url.searchParams.get('street'),'Prøvevej');
  }
  assert.equal(splitRoute('Vej til skoven 3, 1234 Testby'),null);
  assert.equal(splitRoute(home+' til 1234'),null);
});

test('Alternativ Photon-søgning finder samme adresse uden at dele by eller vedtage nabohus',async()=>{
  const results=[{features:[]},{features:[house('Prøvevej','14'),house()]},{features:[office()]},route()];
  const calls=[];
  const result=await findCommute(home,work,{retry:true,fetchImpl:async url=>{
    calls.push(new URL(url));
    return {ok:true,json:async()=>results.shift()};
  }});
  assert.equal(result.backMeters,16390);
  assert.equal(calls.length,4);
  assert.equal(calls[1].origin,'https://photon.komoot.io');
  assert.equal(calls[1].pathname,'/api');
  assert.equal(calls[1].searchParams.get('q'),'Prøvevej 12A, 1234');
});

test('Ingen alternativ søgning ved to præcise, modstridende fund',async()=>{
  const mock=fixture([house(),house(undefined,undefined,undefined,undefined,[9.41,56.2])]);
  await assert.rejects(findCommute(home,work,{...mock,retry:true}),/entydigt/);
  assert.equal(mock.calls.length,1);
});

test('Prøver igen ved kortvarig netfejl på første adresse og får alle rutetal',async()=>{
  const mock=fixture();
  let n=0;
  const r=await findCommute(home,work,{retry:true,fetchImpl:async (...args)=>{
    if (!n++) throw Error('offline');
    return mock.fetchImpl(...args);
  }});
  assert.equal(n,4);
  assert.equal(r.backMeters,16390);
});

test('Gentager kun ruten efter HTTP 503 og kun en gang',async()=>{
  const mock=fixture();
  let n=0;
  const r=await findCommute(home,work,{retry:true,fetchImpl:async (...args)=>{
    if (++n===3) return {ok:false,status:503};
    return mock.fetchImpl(...args);
  }});
  assert.equal(n,4);
  assert.equal(r.outMeters,16300);
});

test('Afbrydelse under genforsøg stopper straks, og 429 gentages ikke',async()=>{
  for(const status of [429,503]){
    const ctrl=new AbortController();
    let n=0;
    const run=findCommute(home,work,{retry:true,signal:ctrl.signal,fetchImpl:async()=>{
      n++;
      return {ok:false,status};
    },progress:message=>{if(message.includes('én gang'))queueMicrotask(()=>ctrl.abort());}});
    await assert.rejects(run,status===429?/travlt/:{name:'AbortError'});
    assert.equal(n,1);
  }
});
