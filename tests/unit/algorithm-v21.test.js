/* Änderung 2.1.0: weiterer Fehler während der Erholung löscht den Erholungsvorteil nicht. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Algo } from '../../js/core/algorithm.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const long60 = () => ({ ...Algo.freshState(), interval: 60, peak: 60, streak: 6, state: 'review' });
const run = (st, answers) => answers.map(a => { Algo.applyAnswer(st, a); return { iv: st.interval, peak: st.peak, rec: st.recovering }; });

test('60 T → falsch → 4× richtig: 1 / 2.8 / 8.68 / 29.5 / 60 (unverändert gegenüber 2.0)', () => {
  const r = run(long60(), [false, true, true, true, true]);
  assert.deepEqual(r.map(x => +x.iv.toFixed(2)), [1, 2.8, 8.68, 29.51, 60]);
  assert.equal(r[4].rec, false);
});

test('60 T → falsch → falsch: Erholung bleibt, peak sinkt maßvoll auf 48', () => {
  const st = long60();
  const r = run(st, [false, false, true, true, true, true]);
  assert.equal(r[1].iv, 1); assert.equal(r[1].rec, true); close(r[1].peak, 48);
  assert.deepEqual(r.slice(2).map(x => +x.iv.toFixed(2)), [2.8, 8.68, 29.51, 48]);
});

test('falsch-richtig-falsch-richtig: kein Rückfall auf Neulerner-Niveau', () => {
  const st = long60();
  const r = run(st, [false, true, false, true, true, true]);
  assert.equal(r[2].iv, 1); assert.equal(r[2].rec, true); close(r[2].peak, 48);
  close(r[5].iv, 29.512); // nach 3 richtigen wieder ~1 Monat
});

test('viele Fehler in Folge: peak nie unter 7 T, Intervall bleibt 1 T', () => {
  const st = long60();
  run(st, Array(20).fill(false));
  assert.equal(st.peak, 7); assert.equal(st.interval, 1); assert.equal(st.recovering, true);
});

test('erster Fehler nach erreichtem Stand senkt den peak nicht', () => {
  const st = long60();
  run(st, [false, true, true, true, true]);   // zurück bei 60, Erholung beendet
  run(st, [false]);
  assert.equal(st.peak, 60);
});

test('Altzustand aus 2.0 (Doppelfehler: 0 T, peak 60, keine Erholung) bekommt beim nächsten Fehler wieder Erholung', () => {
  const st = { ...Algo.freshState(), interval: 0, peak: 60, streak: 0, recovering: false, state: 'review', totalReviews: 9 };
  Algo.applyAnswer(st, false);
  assert.equal(st.interval, 1); assert.equal(st.recovering, true);
});

test('Neulerner-Pfad unverändert: Fehler unter 7 T ohne Vorgeschichte → 0 T, keine Erholung', () => {
  const st = Algo.seedFromAssessment(Algo.freshState(), 'unsure');
  Algo.applyAnswer(st, false);
  assert.equal(st.interval, 0); assert.equal(st.recovering, false);
});
