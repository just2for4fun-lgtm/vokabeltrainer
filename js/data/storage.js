/* Persistenz von Fortschritt, Einstellungen und Antwort-Historie in localStorage
   (Schlüssel und Format des Fortschritts wie in der bisherigen App, Spezifikation 1.5).

   PROGRESS: { [kartenId]: { interval, peak, streak, recovering, due, state, totalReviews, totalCorrect } }
   SETTINGS: { mode: 'flip'|'input', direction: 'l2d'|'d2l', activeCats: { 'lektion:1': true, ... } }
   HISTORY:  eigener Schlüssel, siehe history.js – der Algorithmus-Zustand hängt nie davon ab.

   Zuverlässigkeit (2.1.0):
   - Jede Antwort/Einstufung wird sofort synchron geschrieben (localStorage.setItem
     ist atomar: entweder steht danach der neue Stand oder der alte bleibt).
   - Schreibfehler (Speicher voll, Privatmodus …) werden nicht mehr verschluckt,
     sondern an onStorageProblem()-Beobachter gemeldet (Warnung in der App).
     Bei vollem Speicher wird zuerst die Historie gekürzt und dann erneut versucht –
     der Lernfortschritt hat Vorrang.
   - Beschädigtes JSON wird nicht stillschweigend durch einen leeren Stand
     überschrieben: Der Originaltext wird unter "<schlüssel>_defekt_<zeit>"
     gesichert und es wird gewarnt.
   - Einzelne kaputte Felder in einem Eintrag werden repariert statt den
     ganzen Fortschritt zu verwerfen. */

export const LS_PROGRESS = 'vokabeltrainer_progress_v1';
export const LS_SETTINGS = 'vokabeltrainer_settings_v1';
export const LS_HISTORY  = 'vokabeltrainer_history_v1';

export const DEFAULT_SETTINGS = Object.freeze({ mode: 'flip', direction: 'l2d', activeCats: {} });

/* ---------- Problem-Meldungen ---------- */
const listeners = new Set();
const past = [];   // Probleme vor der Anmeldung eines Beobachters (z. B. beim Laden) nachreichen
export function onStorageProblem(fn){
  listeners.add(fn);
  for (const p of past.splice(0)){ try { fn(p); } catch (e) { /* egal */ } }
  return () => listeners.delete(fn);
}
function report(kind, key, error){
  if (listeners.size === 0) past.push({ kind, key, error });
  for (const fn of listeners){ try { fn({ kind, key, error }); } catch (e) { /* Beobachter darf nie stören */ } }
  if (typeof console !== 'undefined') console.error('[storage]', kind, key, error);
}

export function isQuotaError(e){
  return !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);
}

/* Wird bei vollem Speicher aufgerufen, um Platz zu schaffen (history.js meldet sich hier an). */
let spaceFreer = null;
export function setSpaceFreer(fn){ spaceFreer = fn; }

/* ---------- Grundfunktionen ---------- */
function readRaw(key){
  try { return localStorage.getItem(key); }
  catch (e) { report('read', key, e); return null; }
}

/* Liefert das geparste Objekt, null wenn nicht vorhanden; bei Beschädigung
   wird das Original gesichert, gemeldet und null geliefert. */
export function readJson(key){
  const raw = readRaw(key);
  if (raw == null || raw === '') return null;
  try {
    const v = JSON.parse(raw);
    if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Error('kein Objekt');
    return v;
  } catch (e) {
    try { localStorage.setItem(key + '_defekt_' + Date.now(), raw); } catch (e2) { /* egal, Meldung folgt */ }
    report('corrupt', key, e);
    return null;
  }
}

/* Schreibt; true bei Erfolg. Bei vollem Speicher: Platz schaffen und einmal neu versuchen. */
export function writeJson(key, val){
  let text;
  try { text = JSON.stringify(val); } catch (e) { report('write', key, e); return false; }
  for (let attempt = 0; attempt < 2; attempt++){
    try { localStorage.setItem(key, text); return true; }
    catch (e) {
      if (isQuotaError(e) && attempt === 0 && spaceFreer && key !== LS_HISTORY){
        try { if (spaceFreer()) continue; } catch (e2) { /* weiter zur Meldung */ }
      }
      report(isQuotaError(e) ? 'quota' : 'write', key, e);
      return false;
    }
  }
  return false;
}

/* ---------- Fortschritt ---------- */
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function sanitizeState(st){
  if (!st || typeof st !== 'object') return null;
  const interval = Math.max(0, num(st.interval, 0));
  return {
    ...st,
    interval,
    peak: Math.max(interval, num(st.peak, interval)),
    streak: Math.max(0, Math.floor(num(st.streak, 0))),
    recovering: st.recovering === true,
    due: num(st.due, Date.now()),
    state: st.state === 'new' ? 'new' : 'review',
    totalReviews: Math.max(0, Math.floor(num(st.totalReviews, 0))),
    totalCorrect: Math.max(0, Math.floor(num(st.totalCorrect, 0)))
  };
}

export function loadProgress(){
  const raw = readJson(LS_PROGRESS) || {};
  const out = {};
  for (const [id, st] of Object.entries(raw)){
    const s = sanitizeState(st);
    if (s) out[id] = s;
  }
  return out;
}
export function saveProgress(progress){ return writeJson(LS_PROGRESS, progress); }

/* ---------- Einstellungen ---------- */
export function loadSettings(){
  const s = Object.assign({}, DEFAULT_SETTINGS, readJson(LS_SETTINGS) || {});
  s.activeCats = Object.assign({}, s.activeCats || {});
  if (s.mode !== 'flip' && s.mode !== 'input') s.mode = 'flip';
  if (s.direction !== 'l2d' && s.direction !== 'd2l') s.direction = 'l2d';
  return s;
}
export function saveSettings(settings){ return writeJson(LS_SETTINGS, settings); }

/* Bittet den Browser, die Daten nicht automatisch zu löschen
   (wichtig auf Handys mit wenig Speicher). */
export async function requestPersistentStorage(){
  try {
    if (navigator.storage && navigator.storage.persist){
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch (e) { /* egal */ }
  return false;
}
