/* Lernrunde: falsche Karten kommen am Ende erneut (max. 2 Zusatzdurchgänge),
   nur die erste Antwort zählt für den Algorithmus. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeStorage } from './fake-storage.mjs';

installFakeStorage();
const { Catalog } = await import('../../js/core/catalog.js');
const { createSession, MAX_EXTRA_PASSES } = await import('../../js/core/session.js');
const { LS_PROGRESS } = await import('../../js/data/storage.js');

const cards = ['a', 'b', 'c'].map(x => ({ id: 'd:1:' + x, group: 'd', cat: '1', latein: x, deutsch: x }));
function setup(){
  localStorage.clear();
  const cat = new Catalog(); cat.setDecks([{ id: 'd', name: 'D', catColumn: '', cards }]);
  for (const c of cards) cat.assess(c.id, 'unknown');
  return cat;
}

test('falsche Karte kommt am Ende wieder, bis sie richtig ist; Algorithmus sieht nur die erste Antwort', () => {
  const cat = setup();
  const s = createSession(cat, cards, () => ({ mode: 'input', direction: 'd2l' }));
  const order = [];
  const plan = { 'd:1:a': [true], 'd:1:b': [false, true], 'd:1:c': [true] };
  while (!s.done){ const id = s.current.card.id; order.push(id); s.answer(plan[id].shift()); }
  assert.deepEqual(order, ['d:1:a', 'd:1:b', 'd:1:c', 'd:1:b']);
  assert.equal(s.firstCount, 3); assert.equal(s.correctFirst, 2); assert.equal(s.repeats, 1);
  const b = cat.progress['d:1:b'];
  assert.equal(b.interval, 0, 'Wiederholung richtig ändert das Intervall NICHT');
  assert.equal(b.totalReviews, 1); assert.equal(b.totalCorrect, 0);
  const stored = JSON.parse(localStorage.getItem(LS_PROGRESS));
  assert.equal(stored['d:1:b'].totalReviews, 1, 'sofort gespeichert');
  const h = cat.history.of('d:1:b').events.map(e => [e.type, e.correct, e.mode, e.direction]);
  assert.deepEqual(h.slice(1), [['answer', false, 'input', 'd2l'], ['repeat', true, 'input', 'd2l']]);
});

test('höchstens 2 Zusatzdurchgänge, dann Rundenende', () => {
  const cat = setup();
  const s = createSession(cat, [cards[0]]);
  let n = 0;
  while (!s.done){ s.answer(false); n++; }
  assert.equal(MAX_EXTRA_PASSES, 2);
  assert.equal(n, 3);
  assert.equal(cat.progress['d:1:a'].totalReviews, 1);
});

test('Karteikarte: gleiche Regeln', () => {
  const cat = setup();
  const s = createSession(cat, [cards[2]], () => ({ mode: 'flip', direction: 'l2d' }));
  s.answer(false); s.answer(true);
  assert.equal(s.done, true);
  assert.deepEqual(cat.history.of('d:1:c').events.slice(1).map(e => e.type + ':' + e.mode), ['answer:flip', 'repeat:flip']);
});
