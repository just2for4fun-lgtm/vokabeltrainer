/* Zentraler App-Zustand: alle Decks + Fortschritt + Einstellungen,
   plus die abgeleiteten Abfragen (fällig / neu / gelernt, aktive Kategorien).
   Kein DOM-Zugriff – die Ansichten lesen nur von hier. */

import { Algo, startOfNextLocalDay } from './algorithm.js';
import { categoriesOf } from '../data/deck-model.js';
import * as storage from '../data/storage.js';
import { History } from '../data/history.js';
import { spreadDue, dayKey, MIN_INTERVAL_DAYS } from './load-balance.js';

export function catKey(group, cat){ return group + ':' + cat; }

/* startOfNextLocalDay liegt seit 2.2.0 in algorithm.js (wird dort für die
   Regel „frühestens morgen“ gebraucht) und wird hier weitergereicht. */
export { startOfNextLocalDay };

/* Fällig = der Fälligkeitszeitpunkt liegt spätestens am heutigen lokalen
   Kalendertag (Entscheidung Frank 26.11.2026: den ganzen Tag ab 0:00 Uhr,
   nicht erst zur Minute). Einzige Stelle für diese Regel. */
export function isDueAt(due, now = Date.now()){
  return due < startOfNextLocalDay(now);
}

export class Catalog {
  constructor(){
    this.decks = [];          // in Anzeige-Reihenfolge: mitgelieferte zuerst, dann eigene
    this.cards = [];
    this.byId = new Map();
    this.deckById = new Map();
    this.catsByDeck = new Map();
    this.progress = storage.loadProgress();
    this.settings = storage.loadSettings();
    this.history = new History();
  }

  /* Stand neu aus dem Speicher lesen (z. B. wenn ein anderer Tab/ein anderes
     App-Fenster gespeichert hat – sonst würde dessen Stand beim nächsten
     Speichern hier mit dem veralteten Stand überschrieben). */
  reloadFromStorage(){
    this.progress = storage.loadProgress();
    this.settings = storage.loadSettings();
    this.history.reload();
    this.activateUnknownCategories();
    this.rebalanceOnce();
  }

  setDecks(decks){
    this.decks = decks;
    this.cards = decks.flatMap(d => d.cards);
    this.byId = new Map(this.cards.map(c => [c.id, c]));
    this.deckById = new Map(decks.map(d => [d.id, d]));
    this.catsByDeck = new Map(decks.map(d => [d.id, categoriesOf(d)]));
    this.activateUnknownCategories();
    this.rebalanceOnce();
  }

  /* ---------- Verteilung der Fälligkeiten (2.5.0) ---------- */
  /* Anzahl geplanter (nicht neuer) Karten je Kalendertag, ohne `exceptId`. */
  dueLoad(exceptId){
    const load = new Map();
    for (const [id, st] of Object.entries(this.progress)){
      if (id === exceptId || !st || (st.state === 'new' && st.totalReviews === 0)) continue;
      const k = dayKey(st.due);
      load.set(k, (load.get(k) || 0) + 1);
    }
    return load;
  }
  /* Termin einer Karte auf den am wenigsten belegten Tag im Fenster legen
     (nur due ändert sich). */
  spread(cardId, now = Date.now()){
    const st = this.progress[cardId];
    if (!st) return;
    const load = this.dueLoad(cardId);
    st.due = spreadDue(st.due, st.interval, k => load.get(k) || 0, startOfNextLocalDay(now));
  }
  /* Einmalige Umverteilung der schon geplanten Karten beim Update auf 2.5.0
     (Entscheidung Frank 27.11.2026). Nur Termine ab morgen, nur Intervalle ≥ 3 T. */
  rebalanceOnce(now = Date.now()){
    if (this.settings.spreadVersion >= 1) return;
    const tomorrow = startOfNextLocalDay(now);
    const movable = [], load = new Map();
    for (const [id, st] of Object.entries(this.progress)){
      if (!st || (st.state === 'new' && st.totalReviews === 0)) continue;
      if (st.due >= tomorrow && st.interval >= MIN_INTERVAL_DAYS) movable.push([id, st]);
      else { const k = dayKey(st.due); load.set(k, (load.get(k) || 0) + 1); }
    }
    movable.sort((a, b) => a[1].due - b[1].due || (a[0] < b[0] ? -1 : 1));
    for (const [, st] of movable){
      st.due = spreadDue(st.due, st.interval, k => load.get(k) || 0, tomorrow);
      const k = dayKey(st.due);
      load.set(k, (load.get(k) || 0) + 1);
    }
    if (movable.length) this.saveProgress();
    this.settings.spreadVersion = 1;
    this.saveSettings();
  }

  /* Kategorien, für die noch nie eine Einstellung gespeichert wurde (allererster
     Start, neues Deck, neue Lektion in einer CSV), werden automatisch aktiviert.
     Bewusst abgeschaltete Kategorien (false) bleiben aus. */
  activateUnknownCategories(){
    let changed = false;
    for (const d of this.decks){
      for (const cat of this.catsByDeck.get(d.id)){
        const k = catKey(d.id, cat);
        if (!(k in this.settings.activeCats)){ this.settings.activeCats[k] = true; changed = true; }
      }
    }
    if (changed) this.saveSettings();
  }

  /* ---------- Einstellungen ---------- */
  saveSettings(){ return storage.saveSettings(this.settings); }
  saveProgress(){ return storage.saveProgress(this.progress); }

  isActive(group, cat){ return !!this.settings.activeCats[catKey(group, cat)]; }
  toggleCat(group, cat){
    this.settings.activeCats[catKey(group, cat)] = !this.isActive(group, cat);
    this.saveSettings();
  }
  setDeckActive(deckId, on){
    for (const cat of this.catsByDeck.get(deckId) || []) this.settings.activeCats[catKey(deckId, cat)] = on;
    this.saveSettings();
  }
  setMode(mode){ this.settings.mode = mode; this.saveSettings(); }
  setDirection(dir){ this.settings.direction = dir; this.saveSettings(); }

  /* ---------- Fortschritt ---------- */
  getState(id){
    if (!this.progress[id]) this.progress[id] = Algo.freshState();
    return this.progress[id];
  }
  /* Jede Einstufung/Antwort wird SOFORT gespeichert. Rückgabe: true = gespeichert. */
  assess(cardId, rating){
    Algo.seedFromAssessment(this.getState(cardId), rating);
    this.spread(cardId);
    const ok = this.saveProgress();
    this.history.add(cardId, { type: 'assess', rating });
    return ok;
  }
  /* Einstufung korrigieren (Zurückwischen): Zustand von vor der ersten Einstufung
     wiederherstellen und neu einstufen. Die Historie behält beide Einträge. */
  reassess(cardId, before, rating){
    this.progress[cardId] = JSON.parse(JSON.stringify(before));
    return this.assess(cardId, rating);
  }
  /* Erste Antwort einer Karte in der Lernrunde – zählt für den Algorithmus. */
  answer(cardId, correct, ctx = {}){
    Algo.applyAnswer(this.getState(cardId), correct);
    this.spread(cardId);
    const ok = this.saveProgress();
    this.history.add(cardId, { type: 'answer', correct, mode: ctx.mode || this.settings.mode, direction: ctx.direction || this.settings.direction });
    return ok;
  }
  /* Wiederholung einer falsch beantworteten Karte in derselben Runde:
     nur Historie, Intervall/Fälligkeit bleiben unverändert. */
  recordRepeat(cardId, correct, ctx = {}){
    return this.history.add(cardId, { type: 'repeat', correct, mode: ctx.mode || this.settings.mode, direction: ctx.direction || this.settings.direction });
  }
  /* Entfernt Fortschritt aller Karten eines Decks (beim Löschen des Decks). */
  forgetDeckProgress(deckId){
    const prefix = deckId + ':';
    for (const id of Object.keys(this.progress)) if (id.startsWith(prefix)) delete this.progress[id];
    for (const k of Object.keys(this.settings.activeCats)) if (k.startsWith(prefix)) delete this.settings.activeCats[k];
    this.saveProgress(); this.saveSettings();
    this.history.forgetPrefix(prefix);
  }

  /* ---------- Abfragen ---------- */
  isNew(card){
    const st = this.progress[card.id];
    return !st || st.totalReviews === 0 && st.state === 'new';
  }
  isDue(card, now = Date.now()){
    const st = this.progress[card.id];
    return !!st && !this.isNew(card) && isDueAt(st.due, now);
  }
  isLearned(card, now = Date.now()){
    const st = this.progress[card.id];
    return !!st && !this.isNew(card) && !isDueAt(st.due, now);
  }

  activeCards(){ return this.cards.filter(c => this.isActive(c.group, c.cat)); }
  cardsOf(deckId, cat){ return this.cards.filter(c => c.group === deckId && (cat == null || c.cat === cat)); }

  counts(cards, now = Date.now()){
    let due = 0, fresh = 0, learned = 0;
    for (const c of cards){
      if (this.isNew(c)) fresh++;
      else if (isDueAt(this.progress[c.id].due, now)) due++;
      else learned++;
    }
    return { total: cards.length, due, new: fresh, learned };
  }
}
