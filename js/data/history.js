/* Antwort-Historie ("Chain") je Karte – nur zur Information/Auswertung.
   Der Algorithmus-Zustand (storage.js, PROGRESS) hängt NIE davon ab: Die Historie
   liegt unter eigenem Schlüssel und wird bei Platzmangel als Erstes gekürzt.

   Format (kompakt):
     { [kartenId]: { e: [[minute, code], …], o?: { n, c, t } } }
   minute = Unix-Zeit in Minuten (Math.round(ms / 60000))
   code   = Ereignis + Modus + Richtung:
     Ereignis  R/F = erste Antwort der Runde richtig/falsch (zählt für den Algorithmus)
               r/f = Wiederholung in derselben Runde richtig/falsch (zählt NICHT)
               S/U/N = Einstufung sicher / unsicher / noch nicht bekannt
     Modus     k = Karteikarte, e = Eingabe       (nur bei Antworten)
     Richtung  l = Latein→Deutsch, d = Deutsch→Latein
   Beispiel: [29880123, "Fel"] = Eingabe, Latein→Deutsch, falsch.
   o = Zusammenfassung abgeschnittener älterer Einträge: n Anzahl Antworten,
       c davon richtig (nur R/F), t Minute des ältesten Eintrags.
   Pro Karte werden höchstens MAX_EVENTS Einträge einzeln gehalten (≈ 1187 Karten ×
   60 × ~16 Zeichen ≈ 1,1 MB im ungünstigsten Fall, real deutlich weniger). */

import { LS_HISTORY, readJson, writeJson, setSpaceFreer } from './storage.js';

export const MAX_EVENTS = 60;
export const TRIM_TO_ON_QUOTA = 15;

const RATING_CODE = { sure: 'S', unsure: 'U', unknown: 'N' };

export function eventCode({ type, correct, rating, mode, direction }){
  if (type === 'assess') return RATING_CODE[rating] || 'N';
  const ev = type === 'repeat' ? (correct ? 'r' : 'f') : (correct ? 'R' : 'F');
  return ev + (mode === 'input' ? 'e' : 'k') + (direction === 'd2l' ? 'd' : 'l');
}

export function decodeEvent([minute, code]){
  const c = String(code || '');
  const kinds = { R: 'answer', F: 'answer', r: 'repeat', f: 'repeat', S: 'assess', U: 'assess', N: 'assess' };
  const type = kinds[c[0]] || 'unknown';
  if (type === 'assess') return { time: minute * 60000, type, rating: { S: 'sure', U: 'unsure', N: 'unknown' }[c[0]] };
  return { time: minute * 60000, type, correct: c[0] === 'R' || c[0] === 'r',
           mode: c[1] === 'e' ? 'input' : 'flip', direction: c[2] === 'd' ? 'd2l' : 'l2d' };
}

function trimEntry(entry, keep){
  if (!entry || !Array.isArray(entry.e) || entry.e.length <= keep) return false;
  const cut = entry.e.splice(0, entry.e.length - keep);
  const o = entry.o || { n: 0, c: 0, t: cut[0][0] };
  for (const [m, code] of cut){
    if (code[0] === 'R' || code[0] === 'F'){ o.n++; if (code[0] === 'R') o.c++; }
    if (m < o.t) o.t = m;
  }
  entry.o = o;
  return true;
}

export function sanitizeHistory(h){
  const out = {};
  if (!h || typeof h !== 'object') return out;
  for (const [id, entry] of Object.entries(h)){
    if (!entry || !Array.isArray(entry.e)) continue;
    const e = entry.e.filter(x => Array.isArray(x) && Number.isFinite(x[0]) && typeof x[1] === 'string');
    out[id] = entry.o && Number.isFinite(entry.o.n) ? { e, o: entry.o } : { e };
  }
  return out;
}

export class History {
  constructor(){
    this.data = sanitizeHistory(readJson(LS_HISTORY));
    // Bei vollem Speicher (z. B. beim Speichern des Fortschritts) zuerst hier Platz schaffen
    setSpaceFreer(() => this.shrink(TRIM_TO_ON_QUOTA) || this.shrink(3));
  }
  reload(){ this.data = sanitizeHistory(readJson(LS_HISTORY)); }

  add(cardId, info, now = Date.now()){
    const entry = this.data[cardId] || (this.data[cardId] = { e: [] });
    entry.e.push([Math.round(now / 60000), eventCode(info)]);
    trimEntry(entry, MAX_EVENTS);
    return this.save();
  }
  of(cardId){
    const entry = this.data[cardId];
    return entry ? { events: entry.e.map(decodeEvent), older: entry.o || null } : { events: [], older: null };
  }
  forgetPrefix(prefix){
    for (const id of Object.keys(this.data)) if (id.startsWith(prefix)) delete this.data[id];
    return this.save();
  }
  replaceAll(h){ this.data = sanitizeHistory(h); return this.save(); }

  /* Kürzt alle Karten auf `keep` Einträge (ältere → Zusammenfassung) und speichert. */
  shrink(keep){
    let changed = false;
    for (const entry of Object.values(this.data)) changed = trimEntry(entry, keep) || changed;
    if (!changed) return false;
    return this.save();
  }
  save(){
    if (writeJson(LS_HISTORY, this.data)) return true;
    // kein Platz: einmal kräftig kürzen und erneut versuchen (Fortschritt ist davon unberührt)
    let changed = false;
    for (const entry of Object.values(this.data)) changed = trimEntry(entry, TRIM_TO_ON_QUOTA) || changed;
    return changed ? writeJson(LS_HISTORY, this.data) : false;
  }
}
