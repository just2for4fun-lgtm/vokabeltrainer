/* Einstufungs-Ansicht: neue Vokabeln der aktiven Kategorien einmalig einschätzen
   ("Sicher bekannt" / "Nicht ganz sicher" / "Noch nicht bekannt"). */

import { $, showView } from './dom.js';
import { sourceLabel } from '../data/deck-model.js';

export function createAssessView(catalog, { onExit }){
  let queue = [];
  let idx = 0;

  function start(){
    queue = catalog.activeCards().filter(c => catalog.isNew(c));
    idx = 0;
    if (queue.length === 0){ onExit(); return; }
    showView('einstufung');
    renderCard();
  }

  function renderCard(){
    if (idx >= queue.length){ onExit(); return; }
    const card = queue[idx];
    const deck = catalog.deckById.get(card.group);
    $('evalProgressText').textContent = (idx + 1) + ' / ' + queue.length;
    $('evalProgressBar').style.width = Math.round(100 * idx / queue.length) + '%';
    $('evalSrc').textContent = sourceLabel(deck, card.cat);
    $('evalWord').textContent = card.latein;
    $('evalForms').textContent = [card.formen, card.gebrauch].filter(Boolean).join(' · ');
  }

  document.querySelectorAll('.eval-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const card = queue[idx];
      if (!card) return;
      catalog.assess(card.id, btn.dataset.rate);
      idx++;
      renderCard();
    });
  });
  $('btnEvalAbort').addEventListener('click', onExit);

  return { start };
}
