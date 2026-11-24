import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkAnswer, evaluateAnswer, normalize, splitAlternatives } from '../../js/core/answer-check.js';

const silentium = { latein: 'silentium', formen: 'silentiī n', deutsch: 'die Ruhe, die Stille; das Schweigen' };
const ab = { latein: 'ā / ab', formen: '', deutsch: 'von, von ... her' };
const ager = { latein: 'ager', formen: '-grī m.', deutsch: '1. Feld 2. Land, Gebiet' };
const accipere = { latein: 'accipere', formen: '-iō, -cēpī, -ceptum', deutsch: '1. empfangen 2. erfahren' };
const noniam = { latein: 'nōn iam', formen: '', deutsch: 'nicht mehr' };
const esse = { latein: 'esse', formen: 'sum, fuī, –', deutsch: 'sein' };
const animus = { latein: 'animus', formen: 'animī m', deutsch: 'Inneres: Geist, Herz, Mut' };

test('normalize entfernt Makra, Satzzeichen, Großschreibung', () => {
  assert.equal(normalize('  Silentiī, (n.) '), 'silentii n');
});

test('splitAlternatives zerlegt nummerierte und kommagetrennte Bedeutungen', () => {
  const s = splitAlternatives('1. Feld 2. Land, Gebiet');
  for (const x of ['Feld', 'Land, Gebiet', 'Land', 'Gebiet']) assert.ok(s.includes(x), x);
});

test('Latein → Deutsch: bisheriges Verhalten bleibt', () => {
  for (const ok of ['Ruhe', 'die Ruhe', 'Stille', 'das Schweigen', 'Schweigen', 'RUHE'])
    assert.equal(checkAnswer(silentium, 'l2d', ok), true, ok);
  for (const ok of ['Feld', 'Land', 'Gebiet']) assert.equal(checkAnswer(ager, 'l2d', ok), true, ok);
  for (const ok of ['empfangen', 'erfahren']) assert.equal(checkAnswer(accipere, 'l2d', ok), true, ok);
  for (const ok of ['Geist', 'Herz', 'Mut']) assert.equal(checkAnswer(animus, 'l2d', ok), true, ok);
  for (const bad of ['', '   ', 'Hund', 'Lärm']) assert.equal(checkAnswer(silentium, 'l2d', bad), false, bad);
});

test('Neu: reine Füllwörter zählen nicht ("die" bei "die Ruhe")', () => {
  assert.equal(checkAnswer(silentium, 'l2d', 'die'), false);
  assert.equal(checkAnswer(silentium, 'l2d', 'das'), false);
});

test('Neu: Artikel beim Vergleich egal', () => {
  assert.equal(checkAnswer(ager, 'l2d', 'das Feld'), true);
  assert.equal(checkAnswer(esse, 'l2d', 'sein'), true);
});

test('Neu: mehrere Bedeutungen in einer Eingabe', () => {
  assert.equal(checkAnswer(ager, 'l2d', 'Feld, Land'), true);
  assert.equal(checkAnswer(ager, 'l2d', 'Feld; Gebiet'), true);
  assert.equal(checkAnswer(ager, 'l2d', 'Feld, Hund'), false);
});

test('Neu: ein Tippfehler bei längeren deutschen Wörtern wird toleriert', () => {
  const r = evaluateAnswer(silentium, 'l2d', 'Schwiegen');   // Vertauschung
  assert.deepEqual(r, { correct: true, typo: true });
  assert.equal(checkAnswer(accipere, 'l2d', 'empfngen'), true);
  assert.equal(checkAnswer(silentium, 'l2d', 'Ruh'), false, 'kurze Wörter: keine Toleranz');
  assert.equal(checkAnswer(silentium, 'l2d', 'Schwelgen'), true);
  assert.equal(checkAnswer(silentium, 'l2d', 'Schwalben'), false, 'zwei Fehler');
});

test('Deutsch → Latein: Makra egal, Alternativen mit "/", keine Tippfehler-Toleranz', () => {
  assert.equal(checkAnswer(silentium, 'd2l', 'silentium'), true);
  assert.equal(checkAnswer(ab, 'd2l', 'a'), true);
  assert.equal(checkAnswer(ab, 'd2l', 'ab'), true);
  assert.equal(checkAnswer(ab, 'd2l', 'ā'), true);
  assert.equal(checkAnswer(noniam, 'd2l', 'non iam'), true);
  assert.equal(checkAnswer(esse, 'd2l', 'esse'), true);
  assert.equal(checkAnswer(esse, 'd2l', 'sum'), true, 'erste Form aus "Formen" gilt auch');
  assert.equal(checkAnswer(silentium, 'd2l', 'silentio'), false);
  assert.equal(checkAnswer(silentium, 'd2l', 'silentum'), false, 'kein Tippfehler-Bonus im Latein');
});
