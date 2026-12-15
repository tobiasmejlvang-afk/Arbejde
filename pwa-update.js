// Only the tab that explicitly requested activation can reload.
export let cacheVersion = 'Ingen aktiv offlineversion';

export function updateBlocker({timer, editor, unsaved, busy, dirty}) {
  if (timer) return 'Gem den afsluttede arbejdsdag, før du opdaterer.';
  if (editor || dirty) return 'Gem eller luk formularen, før du opdaterer.';
  if (unsaved) return 'Kontrollér dine lokale data, før du opdaterer.';
  if (busy) return 'Afvent synkroniseringen eller afslut demovisning først.';
  return '';
}

function request(worker, type) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => { channel.port1.close(); reject(Error('Intet svar')); }, 8000);
    channel.port1.onmessage = event => {
      clearTimeout(timeout);
      channel.port1.close();
      resolve(event.data);
    };
    worker.postMessage({type}, [channel.port2]);
  });
}

export async function registerUpdates(getState) {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const sw = navigator.serviceWorker;
  const edits = new Set();
  document.addEventListener('input', event => {
    for (const old of edits) if (!old.isConnected) edits.delete(old);
    if (event.target.matches?.('input,textarea,select,[contenteditable]')) edits.add(event.target);
  }, true);
  function blocked() {
    return updateBlocker({...getState(), dirty:[...edits].some(item => item.isConnected)});
  }
  function identify() {
    if (sw.controller) request(sw.controller, 'CACHE_VERSION').then(version => {cacheVersion=version;}).catch(() => {});
  }

  let banner, pending = false, activated = false;
  function reload() {
    if (!pending) return;
    activated = true;
    const reason = blocked();
    if (!reason) return location.reload();
    pending = false;
    banner.querySelector('p').textContent = reason;
    banner.querySelector('button').disabled = false;
  }
  sw.addEventListener('controllerchange', () => {identify(); reload();});
  identify();
  const registration = await sw.register('./sw.js', {updateViaCache:'none'});
  function announce() {
    if (banner || !registration.waiting || !sw.controller) return;
    banner = document.createElement('aside');
    banner.className='card';
    banner.setAttribute('aria-label', 'Opdatering af Arbejde');
    banner.style.cssText='position:fixed;bottom:calc(6rem + env(safe-area-inset-bottom));right:1rem;width:min(26rem,100% - 2rem);padding:1rem;z-index:90;max-height:65dvh;overflow:auto;background:var(--panel)';
    banner.innerHTML='<strong>En opdatering er klar</strong><p role="status">Gem dine ændringer, og luk andre faner med Arbejde.</p><div class="backup-actions"><button type="button" class="button primary">Opdatér og genindlæs</button><button type="button" class="button secondary">Senere</button></div>';
    const [apply, later] = banner.querySelectorAll('button');
    const notice = banner.querySelector('p');
    later.onclick = () => {if (!pending) banner.remove();};
    apply.onclick = async () => {
      const reason = blocked();
      if (reason) {notice.textContent=reason;return;}
      if (activated) return location.reload();
      if (!registration.waiting) {notice.textContent='Opdateringen er ikke længere tilgængelig.';return;}
      pending = true;
      apply.disabled = true;
      notice.textContent = 'Kontrollerer åbne faner …';
      try {
        const reply = await request(registration.waiting, 'APPLY_UPDATE');
        if (reply === 'activating') {
          setTimeout(() => {
            if (!pending) return;
            pending=false;
            apply.disabled=false;
            notice.textContent='Luk alle appens faner efter gemning, og åbn appen igen.';
          }, 8000);
          return;
        }
        notice.textContent='Luk også de andre faner og appvinduer med Arbejde. Prøv derefter igen.';
      } catch {
        notice.textContent='Gem alt, luk alle faner med Arbejde og åbn appen igen.';
      }
      pending = false;
      apply.disabled = false;
    };
    document.body.append(banner);
  }
  function watch() {
    const next = registration.installing;
    next?.addEventListener('statechange', () => {if (next.state==='installed') announce();});
  }
  announce();
  watch();
  registration.addEventListener('updatefound', watch);
  window.addEventListener('online', () => {registration.update().catch(() => {});});
  await registration.update();
}
