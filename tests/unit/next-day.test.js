/* 2.2.0: richtig beantwortete Karten sind frühestens am nächsten Kalendertag fällig. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.TZ = 'Europe/Berlin';
const { Algo, startOfNextLocalDay } = await import('../../js/core/algorithm.js');
const { isDueAt } = await import('../../js/core/catalog.js');

function at(ms, fn){ const real = Date.now; Date.now = () => ms; try { return fn(); } finally { Date.now = real; } }
const berlin = (y, m, d, h, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();

test('richtig um 1:30 Uhr mit 0,83 T: nicht mehr am selben Tag fällig', () => {
  const now = berlin(2026, 11, 27, 1, 30);
  const st = Algo.freshState();
  at(now, () => Algo.applyAnswer(st, true));
  assert.ok(st.interval < 1, 'Intervall bleibt unverändert klein');
  assert.equal(isDueAt(st.due, berlin(2026, 11, 27, 23, 59)), false);
  assert.equal(isDueAt(st.due, berlin(2026, 11, 28, 0, 0)), true);
});

test('falsch bei ungefestigter Karte bleibt sofort fällig', () => {
  const now = berlin(2026, 11, 27, 10);
  const st = Algo.freshState();
  at(now, () => Algo.applyAnswer(st, false));
  assert.equal(isDueAt(st.due, now), true);
});

test('lange Intervalle unverändert', () => {
  const now = berlin(2026, 11, 27, 10);
  const st = { ...Algo.freshState(), interval: 10, peak: 10, streak: 3, state: 'review' };
  at(now, () => Algo.applyAnswer(st, true));
  assert.equal(st.due, now + st.interval * 86400000);
  assert.ok(st.due > startOfNextLocalDay(now));
});
