/* Regressionstests zu den Fehlern aus der Code-Prüfung vom 25.11.2026. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkAnswer, normalize, splitAlternatives, splitLatinAlternatives } from '../../js/core/answer-check.js';
import { decodeBytes, parseCSV } from '../../js/data/csv-parser.js';
import { detectMapping, buildDeck } from '../../js/data/deck-model.js';

const card = (latein, deutsch, formen = '') => ({ latein, deutsch, formen });

function loadDeck(file, id){
  const { headers, rows } = parseCSV(decodeBytes(readFileSync(new URL('../../decks/' + file, import.meta.url))));
  const { mapping, catIndex } = detectMapping(headers);
  return buildDeck({ id, name: id, headers, rows, mapping, catIndex }).deck;
}
const allCards = [
  ...loadDeck('Vokabeln_Lektion_1-36_korrigiert.csv', 'lektion').cards,
  ...loadDeck('Basiswortschatz_Caesar_korrigiert.csv', 'basiswortschatz').cards
];

test('Fix: Teiltreffer in verneinter Bedeutung ist falsch (Gegenteil)', () => {
  const nescire = card('nescīre', 'nicht wissen, nicht kennen');
  assert.equal(checkAnswer(nescire, 'l2d', 'wissen'), false);
  assert.equal(checkAnswer(nescire, 'l2d', 'kennen'), false);
  assert.equal(checkAnswer(nescire, 'l2d', 'nicht wissen'), true);
  assert.equal(checkAnswer(card('nōlle', 'nicht wollen'), 'l2d', 'wollen'), false);
  assert.equal(checkAnswer(card('nōndum', 'noch nicht'), 'l2d', 'noch'), false);
  assert.equal(checkAnswer(card('ingrātus', 'unangenehm, nicht willkommen; undankbar'), 'l2d', 'willkommen'), false);
  assert.equal(checkAnswer(card('ingrātus', 'unangenehm, nicht willkommen; undankbar'), 'l2d', 'undankbar'), true);
  assert.equal(checkAnswer(card('nōn iam', 'nicht mehr'), 'd2l', 'iam'), false);
  assert.equal(checkAnswer(card('nōn iam', 'nicht mehr'), 'd2l', 'non'), false);
  assert.equal(checkAnswer(card('nisi', 'wenn nicht; außer'), 'l2d', 'außer'), true, 'eigene Bedeutung ohne Verneinung');
});

test('Fix: Funktionswort allein ist kein Teiltreffer, als eigene Bedeutung aber richtig', () => {
  assert.equal(checkAnswer(card('procul', 'von Weitem; in der Ferne, weit weg'), 'l2d', 'in'), false);
  assert.equal(checkAnswer(card('tacēre', 'schweigen, still sein'), 'l2d', 'sein'), false);
  assert.equal(checkAnswer(card('nāvigāre', 'segeln; mit dem Schiff fahren'), 'l2d', 'mit'), false);
  assert.equal(checkAnswer(card('statim', 'sofort, auf der Stelle'), 'l2d', 'auf'), false);
  assert.equal(checkAnswer(card('in', 'in, an, auf, nach; gegen(über)'), 'l2d', 'in'), true);
  assert.equal(checkAnswer(card('in', 'in, an, auf, nach; gegen(über)'), 'l2d', 'auf'), true);
  assert.equal(checkAnswer(card('esse', 'sein'), 'l2d', 'sein'), true);
  assert.equal(checkAnswer(card('cum', '(zusammen) mit'), 'l2d', 'mit'), true);
});

test('Fix: Klammerteile sind optional', () => {
  assert.equal(checkAnswer(card('(nōn) placet', 'es gefällt (nicht)'), 'd2l', 'placet'), true);
  assert.equal(checkAnswer(card('sed', 'aber; („nicht ...“) sondern'), 'l2d', 'sondern'), true);
  assert.equal(checkAnswer(card('timēre', '(sich) fürchten, Angst haben (vor)'), 'l2d', 'fürchten'), true);
});

test('Fix: kombinierendes Makron, ß/ss, Backslash', () => {
  assert.equal(normalize('amīcus'), 'amicus');
  assert.equal(checkAnswer(card('amīcus', 'Freund'), 'd2l', 'amīcus'), true);
  assert.equal(checkAnswer(card('pēs', 'Fuß'), 'l2d', 'Fuss'), true);
  assert.equal(checkAnswer(card('salvē\\!/salvēte\\!', 'sei/seid gegrüßt\\!, hallo\\!'), 'd2l', 'salve'), true);
  assert.equal(checkAnswer(card('avē\\!', 'sei gegrüßt\\!'), 'd2l', 'ave'), true);
});

test('Fix: "\\!" aus der CSV wird nicht angezeigt, Karten-ID bleibt unverändert', () => {
  const ecce = allCards.find(c => c.id === 'lektion:1:ecce\\!');
  assert.ok(ecce, 'ID wie bisher (mit Backslash), damit Fortschritt erhalten bleibt');
  assert.equal(ecce.latein, 'ecce!');
  assert.ok(!allCards.some(c => /\\/.test(c.latein + c.deutsch)), 'kein Backslash mehr in Anzeige-Texten');
  assert.equal(checkAnswer(ecce, 'd2l', 'ecce'), true);
});

test('Regression: jede eingetragene Bedeutung/Latein-Variante aller 1187 Vokabeln wird erkannt', () => {
  assert.equal(allCards.length, 1187);
  const fails = [];
  for (const c of allCards){
    for (const alt of splitAlternatives(c.deutsch)) if (!checkAnswer(c, 'l2d', alt)) fails.push('l2d ' + c.latein + ': ' + alt);
    for (const alt of splitLatinAlternatives(c.latein)) if (!checkAnswer(c, 'd2l', alt)) fails.push('d2l ' + alt);
  }
  assert.deepEqual(fails, []);
});
