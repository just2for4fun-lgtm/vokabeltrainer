/* Automatische Sicherung in Google Drive (ab 2.3.0, Entscheidung Frank 26.11.2026).

   Ablauf
   - Einmal „Mit Google Drive verbinden“ tippen → Google-Fenster → Zugriff erlauben.
     Berechtigung nur "drive.file": die App sieht ausschließlich Dateien, die sie
     selbst angelegt hat – nicht den Rest von Franks Drive.
   - Danach wird nach jeder Lernrunde (und beim Verlassen der App) die Datei
     vokabeltrainer-sicherung.json in Drive überschrieben (gleiches Format wie
     "Sicherung speichern"). Drive hebt ältere Versionen selbst eine Zeit lang auf.
   - Ein Google-Zugangsschlüssel gilt ca. 1 Stunde. Ohne eigenen Server lässt er sich
     nur nach einem Tippen erneuern: Beim Tippen auf „Lernen“/„Einstufen“/„Zurück“
     holt die App still einen neuen (kurzes Google-Fenster, schließt sich selbst).
   - Schutz vor Datenverlust: Ein leerer Lernstand wird NIE hochgeladen. Liegt beim
     Verbinden schon eine Sicherung in Drive, wird nichts überschrieben, bis Frank
     entscheidet (leeres Gerät → „Aus Drive laden“ wird angeboten).

   Die Drive-Aufrufe und die Steuerung sind ohne DOM testbar (fetch, Speicher und
   Google-Bibliothek werden hineingereicht). */

export const DRIVE_CLIENT_ID = '321368784582-qsmch4olv0lfer8d28drl7fud9dbb5hv.apps.googleusercontent.com';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const DRIVE_FILE_NAME = 'vokabeltrainer-sicherung.json';
export const LS_DRIVE = 'vokabeltrainer_drive_v1';
export const GIS_URL = 'https://accounts.google.com/gsi/client';

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const TOKEN_MARGIN_MS = 2 * 60 * 1000;      // Schlüssel 2 Min. vor Ablauf als abgelaufen behandeln
const SILENT_RETRY_MS = 60 * 1000;          // stilles Erneuern höchstens einmal pro Minute
const POPUP_TIMEOUT_MS = 120 * 1000;

export class DriveError extends Error {
  constructor(message, status){ super(message); this.status = status; }
}

/* ---------- Drive-REST-Aufrufe ---------- */

async function call(fetchFn, token, url, opts = {}){
  let res;
  try {
    res = await fetchFn(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: 'Bearer ' + token } });
  } catch (e) {
    throw new DriveError('Keine Verbindung zu Google Drive (offline?)', 0);
  }
  if (!res.ok){
    let detail = '';
    try { const j = await res.json(); detail = (j && j.error && j.error.message) || ''; } catch (e) { /* egal */ }
    throw new DriveError('Drive-Fehler ' + res.status + (detail ? ': ' + detail : ''), res.status);
  }
  return res;
}

export async function findBackupFile(fetchFn, token){
  const q = encodeURIComponent("name='" + DRIVE_FILE_NAME + "' and trashed=false");
  const url = API + '?q=' + q + '&spaces=drive&orderBy=modifiedTime%20desc&pageSize=1&fields=files(id,modifiedTime,size)';
  const data = await (await call(fetchFn, token, url)).json();
  return (data && Array.isArray(data.files) && data.files[0]) || null;
}

export async function uploadBackup(fetchFn, token, text, fileId){
  if (fileId){
    const url = UPLOAD + '/' + encodeURIComponent(fileId) + '?uploadType=media&fields=id,modifiedTime';
    return (await call(fetchFn, token, url, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: text })).json();
  }
  const boundary = 'vt' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  const meta = JSON.stringify({ name: DRIVE_FILE_NAME, mimeType: 'application/json' });
  const body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta +
               '\r\n--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + text +
               '\r\n--' + boundary + '--';
  const url = UPLOAD + '?uploadType=multipart&fields=id,modifiedTime';
  return (await call(fetchFn, token, url, { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body })).json();
}

export async function downloadBackup(fetchFn, token, fileId){
  return (await call(fetchFn, token, API + '/' + encodeURIComponent(fileId) + '?alt=media')).text();
}

/* ---------- Hilfen ---------- */

/* Hat dieses Gerät echten Lernstand? (Nur angelegte, nie beantwortete Karten zählen nicht.) */
export function hasLearningData(progress, history){
  if (history && Object.keys(history).length > 0) return true;
  for (const st of Object.values(progress || {})){
    if (st && (st.state !== 'new' || st.totalReviews > 0 || st.interval > 0)) return true;
  }
  return false;
}

export function textHash(s){
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ':' + s.length;
}

export function loadGisScript(){
  return new Promise((resolve, reject) => {
    const g = globalThis.google;
    if (g && g.accounts && g.accounts.oauth2) return resolve(g);
    const s = document.createElement('script');
    s.src = GIS_URL; s.async = true;
    s.onload = () => (globalThis.google && globalThis.google.accounts) ? resolve(globalThis.google) : reject(new Error('Google-Anmeldung nicht geladen'));
    s.onerror = () => { s.remove(); reject(new Error('Google-Anmeldung nicht erreichbar (offline?)')); };
    document.head.append(s);
  });
}

/* ---------- Steuerung ---------- */

export function createDriveSync({
  fetchFn = (...a) => fetch(...a),
  storage = globalThis.localStorage,
  getBackupText,            // async () => JSON-Text der Sicherung
  hasLocalData,             // () => boolean
  loadGis = loadGisScript,
  now = () => Date.now(),
  onChange = () => {}
}){
  const st = Object.assign(
    { linked: false, fileId: null, lastBackupAt: 0, lastHash: '', token: '', tokenExp: 0 },
    read()
  );
  let tokenClient = null, gisPromise = null;
  let busy = false, rerun = false, pending = false;
  let waitingPopup = false, popupTimer = null, lastSilent = 0;
  let remote = null;          // in Drive gefundene Datei, über die noch entschieden werden muss
  let decision = null;        // null | 'restore' (Gerät leer) | 'choose' (beide Seiten haben Daten)
  let lastError = '';

  function read(){
    try { const v = JSON.parse(storage.getItem(LS_DRIVE) || 'null'); return v && typeof v === 'object' ? v : {}; }
    catch (e) { return {}; }
  }
  function persist(){
    try { storage.setItem(LS_DRIVE, JSON.stringify(st)); } catch (e) { /* nicht kritisch */ }
  }
  function changed(){ persist(); onChange(status()); }
  const tokenValid = () => !!st.token && now() < st.tokenExp - TOKEN_MARGIN_MS;

  function status(){
    return {
      linked: st.linked, lastBackupAt: st.lastBackupAt, hasFile: !!st.fileId,
      tokenValid: tokenValid(), waitingPopup, busy, pending, decision, remote, lastError
    };
  }

  function ensureGis(){
    if (tokenClient) return Promise.resolve(tokenClient);
    if (!gisPromise){
      gisPromise = loadGis().then(google => {
        tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: DRIVE_CLIENT_ID,
          scope: DRIVE_SCOPE,
          callback: resp => { handleToken(resp); },
          error_callback: err => {
            stopWaiting();
            const t = err && err.type;
            lastError = t === 'popup_closed' ? 'Google-Fenster wurde geschlossen.'
                      : t === 'popup_failed_to_open' ? 'Google-Fenster konnte nicht geöffnet werden (Pop-up blockiert?).'
                      : 'Google-Anmeldung fehlgeschlagen.';
            changed();
          }
        });
        return tokenClient;
      }).catch(err => { gisPromise = null; throw err; });
    }
    return gisPromise;
  }

  function stopWaiting(){ waitingPopup = false; clearTimeout(popupTimer); }

  function requestToken(prompt){
    if (!tokenClient) return false;
    waitingPopup = true; lastError = '';
    clearTimeout(popupTimer);
    popupTimer = setTimeout(() => {
      if (!waitingPopup) return;
      waitingPopup = false;
      lastError = 'Keine Antwort vom Google-Fenster. Bitte nochmal versuchen.';
      changed();
    }, POPUP_TIMEOUT_MS);
    tokenClient.requestAccessToken({ prompt });
    changed();
    return true;
  }

  async function handleToken(resp){
    stopWaiting();
    if (!resp || resp.error || !resp.access_token){
      lastError = 'Google hat den Zugriff nicht erlaubt' + (resp && resp.error ? ' (' + resp.error + ')' : '') + '.';
      changed();
      return;
    }
    st.token = resp.access_token;
    st.tokenExp = now() + (Number(resp.expires_in) || 3600) * 1000;
    st.linked = true;
    lastError = '';
    changed();
    try {
      if (!st.fileId){
        const found = await findBackupFile(fetchFn, st.token);
        if (found){
          remote = found;
          decision = hasLocalData() ? 'choose' : 'restore';
          changed();
          return;                       // nichts überschreiben, Frank entscheidet
        }
      }
      await backupNow({ force: !st.fileId });
    } catch (err) { fail(err); }
  }

  function fail(err){
    if (err && err.status === 401){ st.token = ''; st.tokenExp = 0; pending = true; }
    lastError = (err && err.message) || String(err);
    changed();
  }

  /* Sichert, wenn möglich. Gibt true zurück, wenn hochgeladen wurde. */
  async function backupNow({ force = false } = {}){
    if (!st.linked || decision) return false;
    if (!tokenValid()){ pending = true; changed(); return false; }
    if (!hasLocalData()) return false;                 // nie einen leeren Stand hochladen
    if (busy){ rerun = true; return false; }
    busy = true; changed();
    let uploaded = false;
    try {
      const text = await getBackupText();
      const hash = textHash(text);
      if (force || hash !== st.lastHash || !st.fileId){
        let res;
        try {
          res = await uploadBackup(fetchFn, st.token, text, st.fileId);
        } catch (err) {
          if (err.status === 404 && st.fileId){          // Datei in Drive gelöscht → neu anlegen
            st.fileId = null;
            res = await uploadBackup(fetchFn, st.token, text, null);
          } else throw err;
        }
        st.fileId = res.id || st.fileId;
        st.lastHash = hash;
        st.lastBackupAt = now();
        uploaded = true;
      }
      pending = false; lastError = '';
    } catch (err) {
      pending = true;
      fail(err);
    } finally {
      busy = false;
      changed();
    }
    if (rerun){ rerun = false; return (await backupNow()) || uploaded; }
    return uploaded;
  }

  return {
    status,
    /* Beim Start: Google-Bibliothek vorladen, damit ein späteres Tippen sofort ein Fenster öffnen kann. */
    async init(){
      if (!st.linked) return;
      try { await ensureGis(); } catch (e) { /* offline: später erneut */ }
      changed();
    },
    /* Muss direkt aus einem Tippen heraus aufgerufen werden (sonst blockiert der Browser das Fenster). */
    connect(){
      if (tokenClient) return requestToken(st.linked ? '' : 'consent');
      lastError = '';
      ensureGis().then(() => { lastError = 'Bereit – bitte noch einmal auf „Verbinden“ tippen.'; changed(); })
                 .catch(err => { lastError = err.message; changed(); });
      changed();
      return false;
    },
    /* Bei normalen Tipps (Lernen/Einstufen/Zurück) aufrufen: holt bei Bedarf still einen neuen Schlüssel. */
    refreshFromGesture(){
      if (!st.linked || tokenValid() || waitingPopup || !tokenClient) return false;
      if (now() - lastSilent < SILENT_RETRY_MS) return false;
      lastSilent = now();
      return requestToken('');
    },
    backupNow,
    /* Entscheidung bei vorhandener Drive-Sicherung */
    async restoreFromDrive(applyText){
      if (!remote || !tokenValid()) throw new Error('Bitte zuerst neu mit Google Drive verbinden.');
      const text = await downloadBackup(fetchFn, st.token, remote.id);
      await applyText(text);                            // wirft bei ungültiger Datei → nichts geändert
      st.fileId = remote.id;
      st.lastHash = textHash(await getBackupText());
      st.lastBackupAt = now();
      remote = null; decision = null; lastError = '';
      changed();
    },
    async keepLocal(){
      if (!remote) return false;
      st.fileId = remote.id;
      remote = null; decision = null;
      changed();
      return backupNow({ force: true });
    },
    disconnect(){
      const g = globalThis.google;
      if (st.token && g && g.accounts && g.accounts.oauth2) { try { g.accounts.oauth2.revoke(st.token, () => {}); } catch (e) { /* egal */ } }
      st.linked = false; st.token = ''; st.tokenExp = 0; st.fileId = null; st.lastHash = '';
      remote = null; decision = null; pending = false; lastError = '';
      changed();
    },
    // für Tests
    _handleToken: handleToken
  };
}
