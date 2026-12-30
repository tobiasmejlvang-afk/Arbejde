// Only called from the user's route lookup. No background requests or persistent cache.
export const ROUTE_DISCLOSURE = 'Når du beregner ruten, sendes vejnavn, husnummer og postnummer til Photon (komoot). FOSSGIS modtager koordinaterne og logger ruteopslaget. Du kan også indtaste kilometerne manuelt uden at dele adresser.';
export const ROUTE_CREDITS = [
  {name:'© OpenStreetMap-bidragydere',url:'https://www.openstreetmap.org/copyright'},
  {name:'Ret kortet',url:'https://www.openstreetmap.org/fixthemap'},
  {name:'Photon',url:'https://github.com/komoot/photon'},
  {name:'OSRM hos FOSSGIS',url:'https://routing.openstreetmap.de/about.html'}
];

const nextLookup = new WeakMap();
const maxSnap = 100; // metres between a house and the nearest routable road
const routeError = 'Der blev ikke fundet en sikker bilrute begge veje. Kontrollér adresserne, eller indtast kilometerne manuelt.';

function address(value, field) {
  const text = typeof value === 'string' ? value.normalize('NFC').trim()
    .replace(/[\u200B-\u200F\uFEFF]/g,'').replace(/\s+/g,' ')
    .replace(/^[-–—•]\s*/,'').replace(/\s*,\s*/g,', ').replace(/[.,]$/,'') : '';
  const parts = text.length <= 160 && text.match(/^([\p{L}\d.'’ -]+?) ([1-9]\d{0,3} ?[A-Z]?)(?:, ?| )(?:DK-)?([1-9]\d{3})(?: ([\p{L}.'’ -]+))?$/iu);
  if (!parts || !/\p{L}/u.test(parts[1])) {
    throw new Error(field + ' skal indeholde vejnavn, husnummer og postnummer. Udelad etage og dør, eller indtast kilometerne manuelt.');
  }
  const [,street,number,postcode,city] = parts;
  return {field,street,housenumber:number.replace(' ','').toUpperCase(),postcode,city};
}

// Support a single pasted "from ... to ..." line, never split a street named "Vej til ...".
export function splitRoute(line) {
  const parts = line.trim().replace(/^[-–—•]\s*/,'').replace(/^fra\s+/i,'')
    .split(/\s+(?:til|→|->|–|—|-)\s+/i);
  if (parts.length !== 2) return null;
  try {
    address(parts[0], 'Hjemmeadressen');
    address(parts[1], 'Arbejdsadressen');
    return parts;
  } catch { return null; }
}

function key(text) {
  return typeof text === 'string' ? text.normalize('NFC').toLowerCase().replace(/aa/g,'å').replace(/[.\s]/g,'') : '';
}

function danishPoint(coords) {
  return Array.isArray(coords) && coords.length === 2 && coords.every(Number.isFinite)
    && coords[0] >= 8 && coords[0] <= 15.3 && coords[1] >= 54.5 && coords[1] <= 57.8;
}

function candidates(data, {street, housenumber, postcode, city}) {
  const matches = new Map();
  for (const feature of Array.isArray(data?.features) ? data.features : []) {
    const p = feature?.properties;
    // Photon also returns fuzzy matches, nearby postcodes and other house numbers.
    if (p?.countrycode !== 'DK' || p.type !== 'house' || p.postcode !== postcode
        || key(p.street) !== key(street) || key(p.housenumber) !== key(housenumber)
        || (city && key(city) !== key(p.city))) continue;
    const point = feature.geometry?.coordinates;
    if (feature.geometry?.type !== 'Point' || !danishPoint(point)) throw new Error(routeError);
    const town = typeof p.city === 'string' && /^[\p{L}.'’ -]{1,60}$/u.test(p.city) ? ' ' + p.city : '';
    matches.set(point.join(','), {point, label:street + ' ' + housenumber + ', ' + postcode + town});
  }
  return matches;
}

async function locate(input, request, retry, progress) {
  const {field, street, housenumber, postcode} = input;
  const query = new URLSearchParams({countrycode:'dk',postcode,street,housenumber,layer:'house',limit:'10'});
  progress('Søger efter '+field.toLowerCase()+' …');
  const data = await request('https://photon.komoot.io/structured?' + query);
  let matches = candidates(data, input);
  // A free-text search can index a house missed by the structured endpoint.
  // Never weaken the address checks or override conflicting exact coordinates.
  if (!matches.size && retry && Array.isArray(data?.features)) {
    progress('Prøver en anden søgning efter '+field.toLowerCase()+' …');
    const alt = new URLSearchParams({q:street+' '+housenumber+', '+postcode,countrycode:'dk',layer:'house',limit:'10'});
    matches = candidates(await request('https://photon.komoot.io/api?' + alt), input);
  }
  if (matches.size !== 1) {
    throw new Error(field + ' kunne ikke findes entydigt. Kontrollér vejnavn, husnummer med evt. bogstav, postnummer og by, eller indtast kilometerne manuelt.');
  }
  return matches.values().next().value;
}

function readRoute(data, [x1,y1], [x2,y2]) {
  const route = data?.routes?.[0], snaps = data?.waypoints;
  if (data?.code !== 'Ok' || !Array.isArray(route?.legs) || route.legs.length !== 2
      || !Array.isArray(snaps) || snaps.length !== 3
      || !snaps.every(p => Number.isFinite(p?.distance) && p.distance >= 0 && p.distance <= maxSnap)) {
    throw new Error(routeError);
  }
  // Straight-line distance is a sanity check only, never a substitute for driving distance.
  const aerial = 111000 * Math.hypot(y2-y1, (x2-x1)*Math.cos((y1+y2)*Math.PI/360));
  const distances = route.legs.map(leg => leg?.distance);
  if (!distances.every((d,i) => Number.isFinite(d) && d >= 1 && d <= 1500000
      && d + snaps[i].distance + snaps[i+1].distance + 2 >= aerial * 0.99)
      || !Number.isFinite(route.distance) || Math.abs(route.distance - distances[0] - distances[1]) > 1) {
    throw new Error(routeError);
  }
  return {outMeters:Math.round(distances[0]),backMeters:Math.round(distances[1])};
}

export async function findCommute(home, work, {signal,fetchImpl=fetch,retry=false,progress=()=>{}}={}) {
  const from = address(home, 'Hjemmeadressen'), to = address(work, 'Arbejdsadressen');
  if (from.postcode === to.postcode && from.housenumber === to.housenumber && key(from.street) === key(to.street)) {
    throw new Error('Adresserne er ens. Kontrollér dem, eller indtast kilometerne manuelt.');
  }
  // One explicit lookup per second at most, including double clicks.
  signal?.throwIfAborted();
  const now = performance.now();
  if (nextLookup.get(fetchImpl) > now) throw new Error('Vent et øjeblik, og prøv igen.');
  nextLookup.set(fetchImpl,now + 1000);
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort',abort,{once:true});
  // One time budget for both addresses, any retries and the route.
  const timeout = setTimeout(abort,35000);
  let routeSlot;
  async function waitBeforeRetry() {
    await new Promise((resolve,reject)=>{
      function stop() {
        clearTimeout(timer);
        reject(controller.signal.reason);
      }
      const timer = setTimeout(()=>{
        controller.signal.removeEventListener('abort',stop);
        resolve();
      },1100);
      controller.signal.addEventListener('abort',stop,{once:true});
    });
  }
  async function request(url) {
    const road = url.startsWith('https://routing.openstreetmap.de/');
    const service = road ? 'Rutetjenesten' : 'Adressetjenesten';
    for (let attempt=0; ; attempt++) {
      controller.signal.throwIfAborted();
      const last = !retry || attempt === 1;
      const limit = !last && AbortSignal.any && AbortSignal.timeout
        ? AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]) : controller.signal;
      let response, body;
      try {
        response = await fetchImpl(url,{signal:limit,cache:'no-store',credentials:'omit',
          referrerPolicy:'origin',redirect:'error'});
        if (response.ok) body = await response.json();
        limit.throwIfAborted();
      } catch {
        signal?.throwIfAborted();
        if (controller.signal.aborted) throw Error('Opslaget tog for lang tid. Prøv igen, eller indtast kilometerne manuelt.');
        if (last) throw Error(service+' svarer ikke. Kontrollér forbindelsen, og prøv igen, eller indtast kilometerne manuelt.');
        response = null;
      }
      if (response?.ok) return body;
      if (response?.status === 429) throw Error(service+' har travlt. Prøv senere, eller indtast kilometerne manuelt.');
      if (last || (response && response.status < 500 && response.status !== 408)) {
        throw Error(road ? routeError : service+' kunne ikke behandle opslaget. Prøv igen, eller indtast kilometerne manuelt.');
      }
      progress(service+' svarer langsomt. Prøver én gang til …');
      try { await waitBeforeRetry(); }
      catch { signal?.throwIfAborted(); throw Error('Opslaget tog for lang tid. Prøv igen, eller indtast kilometerne manuelt.'); }
      if (road) {
        if (nextLookup.get(fetchImpl) !== routeSlot) throw Error('Et nyt opslag er startet. Prøv igen om lidt.');
        nextLookup.set(fetchImpl,performance.now()+1000);
      }
    }
  }
  try {
    const a = await locate(from,request,retry,progress), b = await locate(to,request,retry,progress);
    if (a.point.join(',') === b.point.join(',')) throw new Error(routeError);
    // One OSRM request with two independent legs, including permission to turn at work.
    const start = performance.now();
    if (nextLookup.get(fetchImpl) > now + 1000) throw new Error('Et nyt opslag er startet. Prøv igen om lidt.');
    routeSlot = start + 1000;
    nextLookup.set(fetchImpl,routeSlot);
    const path = [a.point,b.point,a.point].join(';');
    const query = new URLSearchParams({overview:'false',steps:'false',continue_straight:'false',
      radiuses:[maxSnap,maxSnap,maxSnap].join(';')});
    progress('Beregner bilruten ud og hjem …');
    const data = await request('https://routing.openstreetmap.de/routed-car/route/v1/driving/' + path + '?' + query);
    return {...readRoute(data,a.point,b.point),homeLabel:a.label,workLabel:b.label};
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort',abort);
  }
}
