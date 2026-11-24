/* PWA-Anbindung: Service Worker registrieren (Offline-Betrieb) und auf neue
   Versionen hinweisen. Eine neue Version wird erst nach Tippen auf
   "Jetzt neu laden" aktiv – so wird keine laufende Lernsitzung unterbrochen. */

import { $ } from './ui/dom.js';

export function isStandalone(){
  return matchMedia('(display-mode: standalone)').matches
      || matchMedia('(display-mode: fullscreen)').matches
      || navigator.standalone === true;
}

export async function registerServiceWorker(){
  if (!('serviceWorker' in navigator)) return null;
  let reg;
  try {
    reg = await navigator.serviceWorker.register('service-worker.js');
  } catch (err) {
    console.warn('[pwa] Service Worker nicht registriert:', err);
    return null;
  }

  let updateRequested = false;
  const showUpdate = worker => {
    $('updateBanner').hidden = false;
    $('btnUpdate').onclick = () => { updateRequested = true; worker.postMessage({ type: 'SKIP_WAITING' }); };
  };

  if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    if (!w) return;
    w.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdate(w);
    });
  });

  // Nur neu laden, wenn der Nutzer das Update angefordert hat – nicht bei der
  // allerersten Installation (da übernimmt der Service Worker die Seite ebenfalls).
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !updateRequested) return;
    reloading = true;
    location.reload();
  });

  // beim Zurückkehren in die App nach Updates schauen
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') reg.update().catch(() => {});
  });
  return reg;
}

/* Fragt die Version beim aktiven Service Worker ab (für die Anzeige). */
export function getSwVersion(){
  return new Promise(resolve => {
    const ctrl = navigator.serviceWorker && navigator.serviceWorker.controller;
    if (!ctrl) { resolve(null); return; }
    const ch = new MessageChannel();
    ch.port1.onmessage = e => resolve(e.data && e.data.version);
    ctrl.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
    setTimeout(() => resolve(null), 1000);
  });
}
