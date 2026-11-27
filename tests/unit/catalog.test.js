/* Katalog: Einstufung → Fälligkeit (lokaler Kalendertag), auch nach Neustart und
   Deck-Ersetzen; Kategorien; Sommerzeit-/Mitternachtsgrenzen. */
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installFakeStorage } from './fake-storage.mjs';

const fake = installFakeStorage();
const { Catalog, startOfNextLocalDay, isDueAt } = await import('../../js/core/catalog.js');

const DAY = 86400000;
const deck = { id: 'lektion', name: 'Lateinbuch', catColumn: 'Lektion', cards: [
  { id: 'lektion:1:a', group: 'lektion', cat: '1', latein: 'a', deutsch: 'x' },
  { id: 'lektion:1:b', group: 'lektion', cat: '1', latein: 'b', deutsch: 'y' },
  { id: 'lektion:2:c', group: 'lektion', cat: '2', latein: 'c', deutsch: 'z' }
]};
const berlin = (y, m, d, h, min = 0) => new Date(y, m - 1, d, h, min).getTime();   // Ortszeit (TZ oben)

test('Mitternacht: fällig ab 0:00 des Fälligkeitstags, nicht erst zur Minute', () => {
  const due = berlin(2026, 11, 27, 18, 30);
  assert.equal(isDueAt(due, berlin(2026, 11, 26, 23, 59)), false, 'Vortag 23:59 noch nicht');
  assert.equal(isDueAt(due, berlin(2026, 11, 27, 0, 0)), true, 'am Tag ab 0:00');
  assert.equal(isDueAt(due, berlin(2026, 11, 27, 7, 0)), true, 'morgens schon fällig');
});

test('Sommerzeit: Tagesgrenze an 23- und 25-Stunden-Tagen korrekt', () => {
  // 29.03.2026: Umstellung auf Sommerzeit (Tag hat 23 h)
  assert.equal(startOfNextLocalDay(berlin(2026, 3, 29, 12)), berlin(2026, 3, 30, 0));
  assert.equal(startOfNextLocalDay(berlin(2026, 3, 29, 12)) - berlin(2026, 3, 29, 0), 23 * 3600000);
  // 25.10.2026: Umstellung auf Winterzeit (Tag hat 25 h)
  assert.equal(startOfNextLocalDay(berlin(2026, 10, 25, 12)) - berlin(2026, 10, 25, 0), 25 * 3600000);
  assert.equal(isDueAt(berlin(2026, 10, 25, 23, 30), berlin(2026, 10, 25, 0, 30)), true);
  assert.equal(isDueAt(berlin(2026, 10, 26, 0, 10), berlin(2026, 10, 25, 23, 50)), false);
  // 1 Tag Intervall über die Umstellung: Antwort 28.03. 20:00 → fällig 29.03. (ganzer Tag)
  const due = berlin(2026, 3, 28, 20) + DAY;
  assert.equal(isDueAt(due, berlin(2026, 3, 29, 6)), true);
});

test('Einstufung: sicher/unsicher/unbekannt fällig am Tag 28/3/0 – auch nach Neustart und Deck-Ersetzen', t => {
  fake.clear();
  let now = berlin(2026, 11, 25, 20);
  t.mock.method(Date, 'now', () => now);
  let cat = new Catalog(); cat.setDecks([deck]);
  assert.deepEqual(cat.counts(cat.activeCards()), { total: 3, due: 0, new: 3, learned: 0 });
  cat.assess('lektion:1:a', 'sure'); cat.assess('lektion:1:b', 'unsure'); cat.assess('lektion:2:c', 'unknown');
  assert.equal(cat.counts(cat.activeCards()).new, 0, 'eingestufte Vokabeln sind nicht mehr "neu"');

  cat = new Catalog(); cat.setDecks([deck]);                    // Neustart
  const at = (d, h) => cat.counts(cat.activeCards(), berlin(2026, 11, 25 + d, h));
  assert.deepEqual(at(0, 21), { total: 3, due: 1, new: 0, learned: 2 });
  assert.equal(at(2, 23).due, 1, 'Tag 2: unsicher noch nicht');
  assert.equal(at(3, 6).due, 2, 'Tag 3 morgens: unsicher fällig (Zeitpunkt wäre 20:00)');
  assert.equal(at(27, 23).due, 2);
  assert.equal(at(28, 0).due, 3, 'Tag 28 ab 0:00: sicher fällig');

  const deck2 = { ...deck, cards: [...deck.cards, { id: 'lektion:3:d', group: 'lektion', cat: '3', latein: 'd', deutsch: 'w' }] };
  cat = new Catalog(); cat.setDecks([deck2]);
  assert.deepEqual(cat.counts(cat.activeCards(), berlin(2026, 12, 23, 1)), { total: 4, due: 3, new: 1, learned: 0 });

  now = berlin(2026, 12, 23, 8);
  cat.answer('lektion:1:a', true);
  assert.equal(cat.isDue(cat.byId.get('lektion:1:a')), false);
  assert.equal(cat.isLearned(cat.byId.get('lektion:1:a')), true);
});

test('Kategorie abwählen/anwählen wirkt auf Zählung und bleibt über Neustart erhalten', () => {
  fake.clear();
  let cat = new Catalog(); cat.setDecks([deck]);
  cat.toggleCat('lektion', '2');
  assert.equal(cat.activeCards().length, 2);
  cat = new Catalog(); cat.setDecks([deck]);
  assert.equal(cat.isActive('lektion', '2'), false);
  cat.toggleCat('lektion', '2');
  assert.equal(cat.activeCards().length, 3);
});

test('2.4.0: Einstufung korrigieren stellt den alten Zustand wieder her', async () => {
  const { Catalog } = await import('../../js/core/catalog.js');
  const c = new Catalog();
  const before = JSON.parse(JSON.stringify(c.getState('x:1')));
  c.assess('x:1', 'sure');
  assert.equal(c.progress['x:1'].interval, 28);
  c.reassess('x:1', before, 'unknown');
  assert.notEqual(c.progress['x:1'].interval, 28);
  const fresh = new Catalog(); fresh.assess('y:1', 'unknown');
  assert.equal(c.progress['x:1'].interval, fresh.progress['y:1'].interval);
});
