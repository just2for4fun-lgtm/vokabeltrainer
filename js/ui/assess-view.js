/* Einstufungs-Ansicht: neue Vokabeln der aktiven Kategorien einmalig einschätzen
   ("Sicher bekannt" / "Nicht ganz sicher" / "Noch nicht bekannt").

   2.5.0: Formen/Gebrauch stehen jetzt auf der Rückseite (werden mitgelernt).
   2.4.0 (Wunsch Frank 27.11.2026):
   - Karte antippen = umdrehen (Deutsch + Hinweise sichtbar), damit man prüfen kann,
     ob man sie wirklich wusste.
   - Wischen (oder Knöpfe ‹ Vorherige / Nächste ›) zur vorherigen/nächsten Karte.
     Eine schon eingestufte Karte zeigt ihre Wahl; neu tippen korrigiert sie
     (Zustand von vor der ersten Einstufung wird wiederhergestellt). */

import { $, escapeHtml, showView } from './dom.js';
import { sourceLabel } from '../data/deck-model.js';

const LABEL = { sure: 'Sicher bekannt', unsure: 'Nicht ganz sicher', unknown: 'Noch nicht bekannt' };
const SWIPE_MIN = 50;

export function createAssessView(catalog, { onExit }){
  let queue = [];
  let idx = 0;
  let rated = new Map();   // cardId → { before: Zustand vor 1. Einstufung, rating }

  function start(){
    queue = catalog.activeCards().filter(c => catalog.isNew(c));
    idx = 0;
    rated = new Map();
    if (queue.length === 0){ onExit(); return; }
    showView('einstufung');
    renderCard();
  }

  function renderCard(){
    if (idx >= queue.length){ onExit(); return; }
    const card = queue[idx];
    const deck = catalog.deckById.get(card.group);
    const r = rated.get(card.id);
    $('evalProgressText').textContent = (idx + 1) + ' / ' + queue.length;
    $('evalProgressBar').style.width = Math.round(100 * rated.size / queue.length) + '%';
    $('evalSrc').textContent = sourceLabel(deck, card.cat);
    $('evalWord').textContent = card.latein;
    $('evalForms').textContent = [card.formen, card.gebrauch].filter(Boolean).join(' · ');
    $('evalDeutsch').textContent = card.deutsch;
    $('evalMeta').innerHTML = card.hinweis ? '<b>Hinweis:</b> ' + escapeHtml(card.hinweis) : '';
    $('evalAnswer').hidden = true;
    $('evalTapNote').hidden = false;
    $('evalRated').hidden = !r;
    $('evalRated').textContent = r ? 'Eingestuft: ' + LABEL[r.rating] + ' – zum Ändern neu wählen' : '';
    document.querySelectorAll('.eval-btn').forEach(b => b.classList.toggle('chosen', !!r && b.dataset.rate === r.rating));
    $('btnEvalPrev').disabled = idx === 0;
    $('btnEvalNext').textContent = idx === queue.length - 1 ? 'Fertig ›' : 'Nächste ›';
  }

  function go(delta){
    const n = idx + delta;
    if (n < 0) return;
    idx = n;
    renderCard();
  }

  function flip(){
    const show = $('evalAnswer').hidden;
    $('evalAnswer').hidden = !show;
    $('evalTapNote').hidden = show;
  }

  document.querySelectorAll('.eval-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const card = queue[idx];
      if (!card) return;
      const rating = btn.dataset.rate;
      const prev = rated.get(card.id);
      if (prev){
        if (prev.rating !== rating) catalog.reassess(card.id, prev.before, rating);
        prev.rating = rating;
      } else {
        const before = JSON.parse(JSON.stringify(catalog.getState(card.id)));
        catalog.assess(card.id, rating);
        rated.set(card.id, { before, rating });
      }
      go(1);
    });
  });

  // Antippen = umdrehen, waagerecht wischen = vor/zurück
  const cardEl = document.querySelector('.eval-card');
  let sx = null, sy = null, swiped = false;
  cardEl.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; swiped = false; }, { passive: true });
  cardEl.addEventListener('touchend', e => {
    if (sx === null) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    sx = sy = null;
    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > 1.5 * Math.abs(dy)){
      swiped = true;
      go(dx < 0 ? 1 : -1);
    }
  });
  cardEl.addEventListener('click', () => { if (swiped){ swiped = false; return; } flip(); });

  $('btnEvalPrev').addEventListener('click', () => go(-1));
  $('btnEvalNext').addEventListener('click', () => go(1));
  $('btnEvalAbort').addEventListener('click', onExit);

  return { start };
}
