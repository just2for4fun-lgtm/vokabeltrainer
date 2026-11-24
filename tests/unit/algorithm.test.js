/* Intervallberechnung – Testfälle nach Spezifikation Abschnitt 4.5 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Algo } from '../../js/core/algorithm.js';

const DAY = 86400000;
const T0 = Date.UTC(2026, 10, 24, 8, 0, 0);
Date.now = () => T0;   // feste Zeit für reproduzierbare due-Werte

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
function seeded(rating){ return Algo.seedFromAssessment(Algo.freshState(), rating); }

test('Einstufung setzt Startpunkte (sicher 28 T, unsicher 3 T, unbekannt sofort)', () => {
  const s = seeded('sure');   assert.deepEqual([s.interval, s.peak, s.streak, s.state], [28, 28, 1, 'review']); assert.equal(s.due, T0 + 28*DAY);
  const u = seeded('unsure'); assert.deepEqual([u.interval, u.peak, u.streak], [3, 3, 0]); assert.equal(u.due, T0 + 3*DAY);
  const n = seeded('unknown');assert.deepEqual([n.interval, n.peak, n.streak], [0, 0, 0]); assert.equal(n.due, T0);
  assert.equal(n.totalReviews, 0, 'Einstufung zählt nicht als Abfrage');
});

test('1) wiederholt richtig → schnelles, exponentielles Wachstum bis max. 365 Tage', () => {
  const st = seeded('unknown');
  const seen = [];
  for (let i = 0; i < 10; i++){ Algo.applyAnswer(st, true); seen.push(st.interval); }
  const expected = [0.825, 1.485, 2.89575, 6.081075, 13.68241875, 32.837805, 83.73640275, 226.0882874];
  expected.forEach((v, i) => close(seen[i], v, 1e-6));
  assert.equal(seen[8], 365); assert.equal(seen[9], 365);
  // Wachstumsfaktor steigt mit der Serie (überlineares Wachstum)
  for (let i = 2; i < 8; i++) assert.ok(seen[i]/seen[i-1] > seen[i-1]/seen[i-2] - 1e-9);
  assert.equal(st.totalReviews, 10); assert.equal(st.totalCorrect, 10);
  assert.equal(st.due, T0 + 365*DAY);
});

test('2) Fehler nach langem Intervall → drastischer Rückfall auf 1 Tag, peak bleibt erhalten', () => {
  const st = seeded('sure');           // 28 T, streak 1
  Algo.applyAnswer(st, true);          // streak 2: 28 * 1.8 = 50.4
  close(st.interval, 50.4);
  Algo.applyAnswer(st, false);
  assert.equal(st.interval, 1);
  close(st.peak, 50.4);
  assert.equal(st.recovering, true);
  assert.equal(st.streak, 0);
  assert.equal(st.due, T0 + 1*DAY);
});

test('3) 3–4 richtige nach dem Fehler → beschleunigte Rückkehr bis zum alten peak', () => {
  const st = seeded('sure'); Algo.applyAnswer(st, true); Algo.applyAnswer(st, false);
  const steps = [];
  for (let i = 0; i < 4; i++){ Algo.applyAnswer(st, true); steps.push({ iv: st.interval, rec: st.recovering }); }
  close(steps[0].iv, 2.8);             // 1 * 2.8
  close(steps[1].iv, 8.68);            // 2.8 * 3.1
  close(steps[2].iv, 29.512);          // 8.68 * 3.4
  close(steps[3].iv, 50.4);            // 29.512 * 3.7 = 109.2 → gedeckelt auf peak 50.4
  assert.deepEqual(steps.map(s => s.rec), [true, true, true, false]);
  // Vergleich: normales Wachstum ab 1 Tag wäre deutlich langsamer
  const normal = { interval: 1, peak: 1, streak: 0, recovering: false, totalReviews: 0, totalCorrect: 0 };
  for (let i = 0; i < 3; i++) Algo.applyAnswer(normal, true);
  assert.ok(steps[2].iv > normal.interval * 3, `Erholung ${steps[2].iv} vs. normal ${normal.interval}`);
  // danach wieder normales Wachstum über den alten peak hinaus
  Algo.applyAnswer(st, true);
  close(st.interval, 50.4 * Math.min(1.5 + 0.15*5, 3.5));
  assert.ok(st.peak > 50.4);
});

test('3b) Erholungsphase endet spätestens nach 4 Treffern, auch wenn peak noch nicht erreicht', () => {
  const st = { interval: 300, peak: 300, streak: 3, recovering: false, totalReviews: 5, totalCorrect: 5 };
  Algo.applyAnswer(st, false);
  assert.equal(st.interval, 1); assert.equal(st.peak, 300);
  const ivs = [];
  for (let i = 0; i < 4; i++){ Algo.applyAnswer(st, true); ivs.push(st.interval); }
  // 2.8, 8.68, 29.512, 109.1944 → noch unter 0.95*300, aber streak 4 beendet die Erholung
  close(ivs[3], 109.1944, 1e-6);
  assert.equal(st.recovering, false);
  assert.equal(st.peak, 300, 'peak bleibt als Erinnerung');
});

test('4) Fehler bei noch kurzem Intervall → Rückstufung auf 0, keine Erholungsphase', () => {
  const st = seeded('unsure');         // 3 T
  Algo.applyAnswer(st, false);
  assert.equal(st.interval, 0); assert.equal(st.recovering, false); assert.equal(st.peak, 3);
  assert.equal(st.due, T0, 'sofort wieder fällig');
  Algo.applyAnswer(st, true);          // normales Wachstum ab 0.5
  close(st.interval, 0.825); assert.equal(st.recovering, false);
});

test('4b) Grenze FAIL_THRESHOLD: 6.9 T → eng, 7 T → Erholung', () => {
  const a = { interval: 6.9, peak: 6.9, streak: 2, recovering: false, totalReviews: 2, totalCorrect: 2 };
  Algo.applyAnswer(a, false); assert.equal(a.interval, 0); assert.equal(a.recovering, false);
  const b = { interval: 7, peak: 7, streak: 2, recovering: false, totalReviews: 2, totalCorrect: 2 };
  Algo.applyAnswer(b, false); assert.equal(b.interval, 1); assert.equal(b.recovering, true);
});

test('5) Intervall und peak überschreiten nie 365 Tage', () => {
  const st = seeded('sure');
  for (let i = 0; i < 30; i++){
    Algo.applyAnswer(st, i % 7 !== 6);
    assert.ok(st.interval <= 365 && st.peak <= 365, JSON.stringify(st));
  }
});
