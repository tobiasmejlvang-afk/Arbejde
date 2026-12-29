import {createCloudSync} from './cloud-sync.js';
import {readPhoto} from './photos.js';

export const CLOUD_URL = 'https://puywakntfvdnysvjynjt.supabase.co';
const PUBLISHABLE_KEY = 'sb_publishable_6gn7ozPfx1iWwgHZ1dmPdg_-Bt0uM1O';
const APP_URL = 'https://tobiasmejlvang-afk.github.io/Arbejde/';
const TABLE = 'arbejde_workspaces';
const BUCKET = 'arbejde-photos';
const PROJECT = new URL(CLOUD_URL).hostname.split('.')[0];

export function connectionMode(url) {
  const page = new URL(url);
  if (page.protocol === 'file:' || page.searchParams.get('offlineTest') === '1') return 'offline';
  return new URL('./', page).href === APP_URL ? 'normal' : 'opt-in';
}

function failure(error) {
  if (['PGRST205', '42P01'].includes(error?.code)) return 'Projektet mangler appens datalager. Kør setup.sql i Supabase og prøv igen.';
  if (error?.code === 'invalid_credentials') return 'E-mail eller adgangskode blev ikke genkendt.';
  if (error?.code === 'email_not_confirmed') return 'Bekræft først din e-mail via linket i din indbakke.';
  if (error?.code === 'weak_password') return 'Vælg en stærkere adgangskode på mindst 8 tegn.';
  if (error?.code === '42501') return 'Kontoen har ikke adgang til appens datalager i Supabase.';
  if (error?.status === 429) return 'Der er sendt for mange forsøg. Vent et øjeblik og prøv igen.';
  if (error?.message?.startsWith('Arbejde: ')) return error.message.slice(9);
  return 'Forbindelsen kunne ikke gennemføres. Kontrollér internetforbindelsen og prøv igen.';
}

export function createCloudAccount({switchWorkspace, canSwitch=()=>true, readState, applyState, canApply, hasLocal, copyLocal, onSession, confirm, escape, storage, getStore}) {
  let client, engine, user, started = false, recovery = false, busy = false, notice = '', status = {state: 'idle'};
  let mode = connectionMode(location.href);
  let uploaded = new Set();
  let receivedAuthChange = false;
  const stateText = () => ({
    idle: 'Klargør synkronisering', syncing: 'Synkroniserer …', synced: 'Synkroniseret',
    blocked: ({
      'revision-lost':'En tidligere kendt revision mangler på kontoen. Ingen data er overskrevet. Hent en sikkerhedskopi, og kontrollér kontoen.',
      'local-write-failed':'Kontrollér den lokale lagerplads og andre faner. Data kunne ikke gemmes.',
      'state-changing':'Data ændres stadig. Synkronisér igen, når ændringerne er gemt.'
    })[status.reason] || 'Synkroniseringen fortsætter, når formularen er lukket og timeren er gemt.',
    conflict: status.reason==='schema-downgrade'
      ? 'Arbejdsrummene har forskellige ændringer og dataformater. Tag en sikkerhedskopi før valget. Kun '+(status.newerFormat==='cloud'?'kontoens':'enhedens')+' version kan bruges uden at nedgradere data.'
      : 'Der er forskellige ændringer på denne enhed og på kontoen. Vælg hvilken version du vil beholde.',
    error: status.error?.message || 'Synkronisering afventer forbindelse.'
  })[status.state] || 'Klargør synkronisering';
  function conflictActions(){
    if(status.state!=='conflict')return '';
    const account='<button class="button secondary" type="button" data-cloud="use-cloud">Brug kontoens version</button>';
    const device='<button class="button secondary" type="button" data-cloud="use-device">Brug enhedens version</button>';
    return status.newerFormat==='cloud'?account:status.newerFormat==='device'?device:account+device;
  }
  const panel = () => `<p role="status" class="settings-copy muted" data-cloud-status>${escape(user && !recovery ? stateText() : notice)}</p>${user && !recovery ? `${notice ? `<p role="alert" class="settings-copy">${escape(notice)}</p>` : ''}<div class="backup-actions"><button class="button secondary" type="button" data-cloud="sync">Synkronisér nu</button>${conflictActions()}</div>` : ''}`;
  function refresh() {
    const target = document.querySelector('[data-cloud-status-panel]');
    if (target) target.innerHTML = panel();
  }
  function showMessage(message) { notice = message; refresh(); }
  function setStatus(next) {
    status = next.state === 'error' ? {...next, error: {message: failure(next.error)}} : next;
    refresh();
  }
  function pathFor(accountId, photoId) { return `${accountId}/${photoId}`; }
  function remoteFor(accountId, known) {
    return {
      async read() {
        const {data, error} = await client.from(TABLE).select('document,revision').eq('user_id', accountId).maybeSingle();
        if (error) throw error;
        if (Array.isArray(data?.document?.entries)) {
          for (const entry of data.document.entries) {
            if (Array.isArray(entry?.photos)) for (const photo of entry.photos) if (photo?.id) known.add(photo.id);
          }
        }
        return data;
      },
      async write(document, expectedRevision) {
        const row = {document, revision: (expectedRevision ?? 0) + 1, updated_at: new Date().toISOString()};
        const query = expectedRevision === null
          ? client.from(TABLE).insert({...row, user_id: accountId})
          : client.from(TABLE).update(row).eq('user_id', accountId).eq('revision', expectedRevision);
        const {data, error} = await query.select('document,revision').maybeSingle();
        if (error?.code === '23505' && expectedRevision === null) return null;
        if (error) throw error;
        return data;
      }
    };
  }
  async function uploadPhotos(accountId, document, known, workspace) {
    for (const meta of document.entries.flatMap(entry => entry.photos || [])) {
      const {id} = meta;
      if (known.has(id)) continue;
      if (user?.id !== accountId) throw Error('Arbejde: Kontoen blev ændret under synkronisering.');
      const blob = await readPhoto(meta, workspace.key, () => workspace.photoOrigin());
      if (!blob) throw Error('Arbejde: En registrering henviser til et billede, som mangler på enheden. Åbn registreringen og tilføj billedet igen.');
      if (user?.id !== accountId) throw Error('Arbejde: Kontoen blev ændret under synkronisering.');
      const {error} = await client.storage.from(BUCKET).upload(pathFor(accountId, id), blob, {contentType: blob.type, upsert: false});
      if (error && ![409, '409'].includes(error.statusCode) && error.error !== 'Duplicate') throw error;
      known.add(id);
    }
  }
  function activate(session, event) {
    const next = session?.user;
    if (event === 'PASSWORD_RECOVERY') { recovery = true; notice = ''; }
    if (next?.id === user?.id) { if (recovery && event === 'PASSWORD_RECOVERY') onSession({recovery}); return; }
    engine?.dispose(); engine = null; user = next; status = {state: 'idle'}; uploaded = new Set();
    notice = '';
    if (!user) recovery = false;
    const accountId = user?.id;
    switchWorkspace(accountId ? `${PROJECT}.${accountId}` : null);
    if (accountId) {
      const known = uploaded, workspace = getStore();
      engine = createCloudSync({remote: remoteFor(accountId, known), storage, metaKey: `arbejde.sync.${PROJECT}.${accountId}`,
        readState, applyState, canApply, hasLocal, onStatus: setStatus,deferMigration:workspace.deferMigration,
        preserveCloud: raw => workspace.preserveCloud(raw),
        uploadPhotos: document => uploadPhotos(accountId, document, known, workspace)});
      if (!recovery) engine.sync();
    }
    onSession({recovery});
  }
  async function submit(event) {
    const form = event.target.closest?.('[data-cloud-form]');
    if (!form) return;
    event.preventDefault();
    if (busy) return;
    if (!client) return showMessage('Login kunne ikke indlæses. Genindlæs appen og prøv igen.');
    const fields = new FormData(form);
    const action = event.submitter?.value || (recovery ? 'update' : 'login');
    if(['login','signup'].includes(action)&&!canSwitch())return;
    const email = String(fields.get('email') || '').trim();
    const password = String(fields.get('password') || '');
    if (action !== 'update' && (!email || !form.elements.email.checkValidity())) return showMessage('Indtast din e-mailadresse.');
    if (['signup', 'update'].includes(action) && password.length < 8) return showMessage('Adgangskoden skal have mindst 8 tegn.');
    if (action === 'login' && !password) return showMessage('Indtast din adgangskode.');
    busy = true;
    for (const button of form.querySelectorAll('button')) button.disabled = true;
    showMessage('Forbinder …');
    try {
      let result;
      if (action === 'signup') result = await client.auth.signUp({email, password, options: {emailRedirectTo: APP_URL}});
      else if (action === 'reset') result = await client.auth.resetPasswordForEmail(email, {redirectTo: APP_URL});
      else if (action === 'update') result = await client.auth.updateUser({password});
      else result = await client.auth.signInWithPassword({email, password});
      if (result.error) throw result.error;
      if (form.elements.password) form.elements.password.value = '';
      if (action === 'reset') showMessage('Hvis e-mailen har en konto, sender Supabase et link til at vælge ny adgangskode.');
      else if (action === 'signup' && !result.data?.session) showMessage('Tjek din indbakke og bekræft e-mailen, før du logger ind.');
      else if (action === 'update') { recovery = false; notice = ''; onSession({recovery}); engine?.sync(); }
      else showMessage('');
    } catch (error) { showMessage(failure(error)); }
    finally { busy = false; for (const button of form.querySelectorAll('button')) button.disabled = false; }
  }
  async function click(event) {
    const action = event.target.closest?.('[data-cloud]')?.dataset.cloud;
    if (action === 'enable-local' && mode === 'opt-in') {
      return confirm('Forbind til din rigtige konto?', 'Dette er en lokal kopi. Ved aktivering kan login og synkronisering læse og skrive dine rigtige kontodata. Aktivér aldrig under en test.', () => {
        mode = 'normal'; connect(); onSession({recovery});
      });
    }
    if (!action || !client) return;
    if (action === 'sync') return engine?.sync();
    if (action === 'logout') {
      if(!canSwitch())return;
      showMessage('');
      try {
        const {error} = await client.auth.signOut({scope: 'local'});
        if (error) showMessage(failure(error));
      } catch (error) { showMessage(failure(error)); }
      return;
    }
    if (action === 'copy-local') return confirm('Kopiér lokale data til kontoen?', 'Den lokale kopi erstatter kontoens nuværende registreringer, planer og indstillinger. Ændringen synkroniseres til dine andre enheder.', () => copyLocal());
    const selected = action === 'use-cloud' ? 'cloud' : 'device';
    if (['use-cloud', 'use-device'].includes(action)) {
      const applyReviewed = engine?.prepareResolution(selected);
      confirm('Vælg version', selected === 'cloud' ? 'Kontoens version erstatter de lokale data i dette arbejdsrum.' : 'Denne enheds version erstatter kontoens data og synkroniseres til andre enheder.', () => {
        setTimeout(() => applyReviewed?.(), 0);
      });
    }
  }
  function connect() {
      if (mode !== 'normal' || client) return;
      if (!globalThis.supabase?.createClient) return;
      try { client = globalThis.supabase.createClient(CLOUD_URL, PUBLISHABLE_KEY, {auth: {storageKey: `arbejde.auth.${PROJECT}`}}); }
      catch { showMessage('Login kunne ikke indlæses i denne browser.'); return; }
      client.auth.onAuthStateChange((event, session) => {
        if (event === 'INITIAL_SESSION' && receivedAuthChange) return;
        if (event !== 'INITIAL_SESSION') receivedAuthChange = true;
        setTimeout(() => activate(session, event), 0);
      });
      window.addEventListener('online', () => { if (!recovery) engine?.sync(); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden && !recovery) engine?.sync(); });
      setInterval(() => { if (!document.hidden && !recovery) engine?.sync(); }, 20000);
  }
  return {
    get user() { return user; },
    get status() { return !client || !user ? 'Kun på enheden' : stateText(); },
    get busy() { return busy || recovery || ['syncing','conflict'].includes(status.state); },
    start(root) {
      if (started) return;
      started = true;
      root.addEventListener('submit', submit); root.addEventListener('click', click);
      connect();
    },
    schedule() { if (!recovery) engine?.schedule(); },
    sync() { if (!recovery) return engine?.sync(); },
    async readPhoto(meta) {
      const accountId = user?.id;
      if (!accountId || !client) return null;
      const {data, error} = await client.storage.from(BUCKET).download(pathFor(accountId, meta.id));
      if (user?.id !== accountId) return null;
      if (error) throw error;
      return data;
    },
    render() {
      if (mode !== 'normal') return `<section class="card settings-section cloud-card"><h2>Lokalt arbejdsrum</h2><p class="settings-copy muted">Login og synkronisering er slået fra i denne kopi.</p>${mode === 'opt-in' ? '<button class="button secondary" type="button" data-cloud="enable-local">Aktivér kontoforbindelse</button>' : ''}</section>`;
      const controls = recovery
        ? '<form class="form-grid cloud-form" data-cloud-form><label class="field">Ny adgangskode<input name="password" type="password" autocomplete="new-password" required minlength="8"></label><button class="button primary" type="submit" value="update">Gem ny adgangskode</button></form>'
        : user
          ? `<p class="settings-copy">Logget ind som <strong>${escape(user.email || 'din konto')}</strong></p><div class="backup-actions"><button class="button secondary" type="button" data-cloud="copy-local">Kopiér lokale data til kontoen</button><button class="button secondary" type="button" data-cloud="logout">Log ud</button></div>`
          : `<form class="form-grid cloud-form" data-cloud-form><label class="field">E-mail<input name="email" type="email" autocomplete="username" required maxlength="254"></label><label class="field">Adgangskode<input name="password" type="password" autocomplete="current-password" required maxlength="256"></label><div class="backup-actions full"><button class="button primary" type="submit" value="login">Log ind</button><button class="button secondary" type="submit" value="signup">Opret konto</button><button class="button secondary" type="submit" value="reset" formnovalidate>Glemt adgangskode</button></div></form>`;
      return `<section class="card settings-section cloud-card"><span class="surface-label">DIN KONTO</span><h2>Login og synkronisering</h2><p class="settings-copy muted">Brug samme konto på dine enheder. Gemte registreringer, billeder, arbejdsplaner og indstillinger synkroniseres automatisk.</p>${controls}<div data-cloud-status-panel>${panel()}</div></section>`;
    }
  };
}
