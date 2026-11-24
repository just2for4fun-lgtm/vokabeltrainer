/* Start-Ansicht: Statistik, Deck-Gruppen mit Kategorie-Chips, Modus/Richtung,
   Buttons "Einstufen" und "Lernen". Funktioniert für beliebig viele Decks. */

import { $, h } from './dom.js';
import { catLabel, deckHeading } from '../data/deck-model.js';

export function createStartView(catalog, { onAssess, onLearn }){

  function renderGroups(){
    const now = Date.now();
    const container = $('deckGroups');
    container.replaceChildren();
    if (catalog.decks.length === 0){
      container.append(h('div', { class: 'card empty', text: 'Noch keine Vokabeln vorhanden. Unter „Decks & Daten“ kannst du eine CSV-Datei hinzufügen.' }));
      return;
    }
    for (const deck of catalog.decks){
      const cats = catalog.catsByDeck.get(deck.id);
      const chips = cats.map(cat => {
        const c = catalog.counts(catalog.cardsOf(deck.id, cat), now);
        const on = catalog.isActive(deck.id, cat);
        return h('button', {
            type: 'button', class: 'chip' + (on ? ' on' : ''),
            'aria-pressed': on ? 'true' : 'false',
            title: c.due ? c.due + ' fällig' : null,
            dataset: { group: deck.id, cat },
            onclick: () => { catalog.toggleCat(deck.id, cat); render(); }
          },
          c.due > 0 ? h('span', { class: 'due-dot' }) : null,
          h('b', { text: catLabel(deck, cat, cats) }),
          h('small', { text: c.total + (c.new ? ' · ' + c.new + ' neu' : '') })
        );
      });
      container.append(
        h('div', { class: 'card group', dataset: { deck: deck.id } },
          h('div', { class: 'group-head' },
            h('h2', { text: deckHeading(deck, cats) }),
            h('div', { class: 'group-actions' },
              h('button', { type: 'button', class: 'linklike', text: 'alle an',
                onclick: () => { catalog.setDeckActive(deck.id, true); render(); } }),
              h('button', { type: 'button', class: 'linklike', text: 'alle aus',
                onclick: () => { catalog.setDeckActive(deck.id, false); render(); } })
            )
          ),
          h('div', { class: 'chiprow' }, chips)
        )
      );
    }
  }

  function render(){
    renderGroups();
    const act = catalog.activeCards();
    const c = catalog.counts(act);
    $('statDue').textContent = c.due;
    $('statNew').textContent = c.new;
    $('statLearned').textContent = c.learned;

    const bE = $('btnEinstufen'), bL = $('btnLernen');
    bE.textContent = 'Einstufen (' + c.new + ')';
    bE.disabled = c.new === 0;
    bL.textContent = 'Lernen (' + c.due + ')';
    bL.disabled = c.due === 0;
    $('topbarTag').textContent = act.length + ' ausgewählt';

    document.querySelectorAll('#modeSeg button').forEach(b => b.classList.toggle('on', b.dataset.mode === catalog.settings.mode));
    document.querySelectorAll('#dirSeg button').forEach(b => b.classList.toggle('on', b.dataset.dir === catalog.settings.direction));
  }

  document.querySelectorAll('#modeSeg button').forEach(b =>
    b.addEventListener('click', () => { catalog.setMode(b.dataset.mode); render(); }));
  document.querySelectorAll('#dirSeg button').forEach(b =>
    b.addEventListener('click', () => { catalog.setDirection(b.dataset.dir); render(); }));
  $('btnEinstufen').addEventListener('click', onAssess);
  $('btnLernen').addEventListener('click', onLearn);

  return { render };
}
