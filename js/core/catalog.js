/* Zentraler App-Zustand: alle Decks + Fortschritt + Einstellungen,
   plus die abgeleiteten Abfragen (fällig / neu / gelernt, aktive Kategorien).
   Kein DOM-Zugriff – die Ansichten lesen nur von hier. */

import { Algo } from './algorithm.js';
import { categoriesOf } from '../data/deck-model.js';
import * as storage from '../data/storage.js';

export function catKey(group, cat){ return group + ':' + cat; }

export class Catalog {
  constructor(){
    this.decks = [];          // in Anzeige-Reihenfolge: mitgelieferte zuerst, dann eigene
    this.cards = [];
    this.byId = new Map();
    this.deckById = new Map();
    this.catsByDeck = new Map();
    this.progress = storage.loadProgress();
    this.settings = storage.loadSettings();
  }

  setDecks(decks){
    this.decks = decks;
    this.cards = decks.flatMap(d => d.cards);
    this.byId = new Map(this.cards.map(c => [c.id, c]));
    this.deckById = new Map(decks.map(d => [d.id, d]));
    this.catsByDeck = new Map(decks.map(d => [d.id, categoriesOf(d)]));
    this.activateUnknownCategories();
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
  saveSettings(){ storage.saveSettings(this.settings); }
  saveProgress(){ storage.saveProgress(this.progress); }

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
  assess(cardId, rating){
    Algo.seedFromAssessment(this.getState(cardId), rating);
    this.saveProgress();
  }
  answer(cardId, correct){
    Algo.applyAnswer(this.getState(cardId), correct);
    this.saveProgress();
  }
  /* Entfernt Fortschritt aller Karten eines Decks (beim Löschen des Decks). */
  forgetDeckProgress(deckId){
    const prefix = deckId + ':';
    for (const id of Object.keys(this.progress)) if (id.startsWith(prefix)) delete this.progress[id];
    for (const k of Object.keys(this.settings.activeCats)) if (k.startsWith(prefix)) delete this.settings.activeCats[k];
    this.saveProgress(); this.saveSettings();
  }

  /* ---------- Abfragen ---------- */
  isNew(card){
    const st = this.progress[card.id];
    return !st || st.totalReviews === 0 && st.state === 'new';
  }
  isDue(card, now = Date.now()){
    const st = this.progress[card.id];
    return !!st && !this.isNew(card) && st.due <= now;
  }
  isLearned(card, now = Date.now()){
    const st = this.progress[card.id];
    return !!st && !this.isNew(card) && st.due > now;
  }

  activeCards(){ return this.cards.filter(c => this.isActive(c.group, c.cat)); }
  cardsOf(deckId, cat){ return this.cards.filter(c => c.group === deckId && (cat == null || c.cat === cat)); }

  counts(cards, now = Date.now()){
    let due = 0, fresh = 0, learned = 0;
    for (const c of cards){
      if (this.isNew(c)) fresh++;
      else if (this.progress[c.id].due <= now) due++;
      else learned++;
    }
    return { total: cards.length, due, new: fresh, learned };
  }
}
