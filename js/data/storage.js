/* Persistenz von Fortschritt und Einstellungen in localStorage
   (Schlüssel und Format wie in der bisherigen App, Spezifikation 1.5).

   PROGRESS: { [kartenId]: { interval, peak, streak, recovering, due, state, totalReviews, totalCorrect } }
   SETTINGS: { mode: 'flip'|'input', direction: 'l2d'|'d2l', activeCats: { 'lektion:1': true, ... } } */

export const LS_PROGRESS = 'vokabeltrainer_progress_v1';
export const LS_SETTINGS = 'vokabeltrainer_settings_v1';

export const DEFAULT_SETTINGS = Object.freeze({ mode: 'flip', direction: 'l2d', activeCats: {} });

function safeGet(key){
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; }
  catch (e) { return null; }
}
function safeSet(key, val){
  try { localStorage.setItem(key, JSON.stringify(val)); return true; }
  catch (e) { console.error('[storage] Speichern fehlgeschlagen:', key, e); return false; }
}

export function loadProgress(){ return safeGet(LS_PROGRESS) || {}; }
export function saveProgress(progress){ return safeSet(LS_PROGRESS, progress); }

export function loadSettings(){
  const s = Object.assign({}, DEFAULT_SETTINGS, safeGet(LS_SETTINGS) || {});
  s.activeCats = Object.assign({}, s.activeCats || {});
  return s;
}
export function saveSettings(settings){ return safeSet(LS_SETTINGS, settings); }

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
