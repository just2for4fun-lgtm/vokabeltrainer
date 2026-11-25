/* Katalog: Einstufung → Fälligkeit, auch nach Neustart (neu aus localStorage geladen),
   Kategorie an/aus und Deck-Ersetzen per Import. Simulierte Uhr. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
const { Catalog } = await import('../../js/core/catalog.js');

const DAY = 86400000;
const deck = { id: 'lektion', name: 'Lateinbuch', catColumn: 'Lektion', cards: [
  { id: 'lektion:1:a', group: 'lektion', cat: '1', latein: 'a', deutsch: 'x' },
  { id: 'lektion:1:b', group: 'lektion', cat: '1', latein: 'b', deutsch: 'y' },
  { id: 'lektion:2:c', group: 'lektion', cat: '2', latein: 'c', deutsch: 'z' }
]};

test('Einstufung: sicher/unsicher/unbekannt werden nach 28/3/0 Tagen fällig – auch nach Neustart und Deck-Ersetzen', t => {
  for (const k of Object.keys(mem)) delete mem[k];
  let now = Date.UTC(2026, 10, 25, 19, 0);
  t.mock.method(Date, 'now', () => now);
  let cat = new Catalog(); cat.setDecks([deck]);
  assert.deepEqual(cat.counts(cat.activeCards()), { total: 3, due: 0, new: 3, learned: 0 });
  cat.assess('lektion:1:a', 'sure'); cat.assess('lektion:1:b', 'unsure'); cat.assess('lektion:2:c', 'unknown');
  assert.equal(cat.counts(cat.activeCards()).new, 0, 'eingestufte Vokabeln sind nicht mehr "neu"');

  cat = new Catalog(); cat.setDecks([deck]);                    // Neustart
  const c = d => cat.counts(cat.activeCards(), now + d * DAY);
  assert.deepEqual(c(0), { total: 3, due: 1, new: 0, learned: 2 });
  assert.equal(c(2.99).due, 1); assert.equal(c(3).due, 2);
  assert.equal(c(27.99).due, 2); assert.equal(c(28).due, 3);

  // Deck per CSV ersetzt (ein Wort ergänzt): Fortschritt bleibt, neues Wort ist neu
  const deck2 = { ...deck, cards: [...deck.cards, { id: 'lektion:3:d', group: 'lektion', cat: '3', latein: 'd', deutsch: 'w' }] };
  cat = new Catalog(); cat.setDecks([deck2]);
  assert.deepEqual(cat.counts(cat.activeCards(), now + 28 * DAY), { total: 4, due: 3, new: 1, learned: 0 });

  // nach dem Lernen wieder nicht fällig
  now += 28 * DAY;
  cat.answer('lektion:1:a', true);
  assert.equal(cat.isDue(cat.byId.get('lektion:1:a')), false);
});

test('Kategorie abwählen/anwählen wirkt auf Zählung und bleibt über Neustart erhalten', () => {
  for (const k of Object.keys(mem)) delete mem[k];
  let cat = new Catalog(); cat.setDecks([deck]);
  cat.toggleCat('lektion', '2');
  assert.equal(cat.activeCards().length, 2);
  cat = new Catalog(); cat.setDecks([deck]);
  assert.equal(cat.isActive('lektion', '2'), false);
  cat.toggleCat('lektion', '2');
  assert.equal(cat.activeCards().length, 3);
});
