import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeBytes, parseCSV, detectDelimiter } from '../../js/data/csv-parser.js';
import { detectMapping, buildDeck, categoriesOf, catLabel, deckHeading, sourceLabel } from '../../js/data/deck-model.js';

const load = f => decodeBytes(readFileSync(new URL('../../decks/' + f, import.meta.url)));

function deckFrom(text, id, name){
  const { headers, rows } = parseCSV(text);
  const { mapping, catIndex } = detectMapping(headers);
  return buildDeck({ id, name, headers, rows, mapping, catIndex });
}

test('Lektion-CSV: 1034 Vokabeln, 36 Lektionen, Kategorie-Spalte "Lektion"', () => {
  const { deck, skipped } = deckFrom(load('Vokabeln_Lektion_1-36_korrigiert.csv'), 'lektion', 'Lateinbuch');
  assert.equal(deck.cards.length, 1034); assert.equal(skipped, 0);
  const cats = categoriesOf(deck);
  assert.equal(cats.length, 36); assert.equal(cats[0], '1'); assert.equal(cats[35], '36');
  assert.equal(deck.catColumn, 'Lektion');
  assert.equal(catLabel(deck, '7', cats), 'L7');
  assert.equal(deckHeading(deck, cats), 'Lateinbuch · Lektion 1–36');
  assert.equal(new Set(deck.cards.map(c => c.id)).size, 1034, 'IDs eindeutig');
  const c = deck.cards[0];
  assert.deepEqual([c.cat, c.latein, c.formen, c.deutsch], ['1', 'silentium', 'silentiī n', 'die Ruhe, die Stille; das Schweigen']);
  assert.equal(c.id, 'lektion:1:silentium');
});

test('Basiswortschatz-CSV: 153 Vokabeln, Abschnitte A–V', () => {
  const { deck } = deckFrom(load('Basiswortschatz_Caesar_korrigiert.csv'), 'basiswortschatz', 'Basiswortschatz Caesar');
  deck.shortName = 'Basiswortschatz';
  assert.equal(deck.cards.length, 153);
  const cats = categoriesOf(deck);
  assert.equal(cats[0], 'A'); assert.equal(cats[cats.length - 1], 'V');
  assert.equal(catLabel(deck, 'A', cats), 'A');
  assert.equal(deckHeading(deck, cats), 'Basiswortschatz Caesar · A–V');
  assert.equal(sourceLabel(deck, 'C'), 'Basiswortschatz C');
  assert.equal(new Set(deck.cards.map(c => c.id)).size, 153);
});

test('Parser: Komma-Trennung, "" in Feldern, Zeilenumbruch im Feld, BOM, leere Zeilen', () => {
  const text = '﻿Kapitel,Vokabel,Bedeutung,Bemerkung\r\n1,amare,"lieben, gern haben","sagte ""Hallo""\nzweite Zeile"\r\n\r\n2,videre,sehen,\n';
  assert.equal(detectDelimiter(text.slice(1)), ',');
  const { headers, rows } = parseCSV(text);
  assert.deepEqual(headers, ['Kapitel', 'Vokabel', 'Bedeutung', 'Bemerkung']);
  assert.equal(rows.length, 2);
  assert.equal(rows[0][2], 'lieben, gern haben');
  assert.equal(rows[0][3], 'sagte "Hallo"\nzweite Zeile');
  const { mapping, catIndex } = detectMapping(headers);
  assert.equal(mapping.latein, 1); assert.equal(mapping.deutsch, 2); assert.equal(mapping.hinweis, 3); assert.equal(catIndex, 0);
});

test('Parser: Windows-1252 (Excel-Export) wird erkannt', () => {
  const ascii = s => [...s].map(c => c.charCodeAt(0));
  const bytes = Uint8Array.from([...ascii('Latein;Deutsch\nporta;T'), 0xFC, ...ascii('r')]);
  const text = decodeBytes(bytes);
  assert.ok(text.endsWith('Tür'), text);
});

test('Deck ohne Kategorie-Spalte und mit Lücken', () => {
  const { deck, skipped } = deckFrom('Latein;Deutsch\nporta;Tür\n;leer\nvia;Weg\nvia;Straße\n', 'u-test', 'Test');
  assert.equal(deck.cards.length, 3); assert.equal(skipped, 1);
  assert.deepEqual(categoriesOf(deck), ['–']);
  assert.equal(deckHeading(deck), 'Test');
  assert.deepEqual(deck.cards.map(c => c.id), ['u-test:–:porta', 'u-test:–:via', 'u-test:–:via#2']);
});

test('Pflichtspalten fehlen → verständlicher Fehler', () => {
  assert.throws(() => deckFrom('Lektion;Wort\n1;x\n', 'u-x', 'X'), /Deutsch/);
});

test('Karten-IDs bleiben stabil, wenn Zeilen ergänzt werden', () => {
  const a = deckFrom('Lektion;Latein;Deutsch\n1;porta;Tür\n1;via;Weg\n', 'u-l', 'L').deck;
  const b = deckFrom('Lektion;Latein;Deutsch\n1;aqua;Wasser\n1;porta;Tür, Tor\n1;via;Weg\n', 'u-l', 'L').deck;
  for (const id of a.cards.map(c => c.id)) assert.ok(b.cards.some(c => c.id === id), id);
});
