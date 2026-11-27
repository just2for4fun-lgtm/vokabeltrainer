/* 2.5.0: dynamische Verteilung der Fälligkeiten (Lastausgleich ±15 %). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.TZ = 'Europe/Berlin';
import { installFakeStorage } from './fake-storage.mjs';
installFakeStorage();
const { spreadDue, dayKey, windowDays, shiftDays } = await import('../../js/core/load-balance.js');
const { Catalog, startOfNextLocalDay } = await import('../../js/core/catalog.js');
const { Algo } = await import('../../js/core/algorithm.js');

const DAY = 86400000;
function at(ms, fn){ const real = Date.now; Date.now = () => ms; try { return fn(); } finally { Date.now = real; } }
const berlin = (y, m, d, h, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const days = (a, b) => Math.round((new Date(b).setHours(12) - new Date(a).setHours(12)) / DAY);

function freshCatalog(){
  localStorage.clear();
  const c = new Catalog();
  const cards = Array.from({ length: 300 }, (_, i) => ({ id: 'd:' + i, group: 'd', cat: '1', latein: 'w' + i, deutsch: 'x' }));
  c.setDecks([{ id: 'd', name: 'D', cards }]);
  return c;
}

test('Fensterbreite: <3 T keine Verschiebung, 28 T → ±4 T', () => {
  assert.equal(windowDays(1), 0);
  assert.equal(windowDays(2.9), 0);
  assert.equal(windowDays(3), 1);
  assert.equal(windowDays(28), 4);
  assert.equal(windowDays(60), 9);
});

test('leerer Plan: Soll-Tag bleibt; voller Soll-Tag: Nachbartag', () => {
  const now = berlin(2026, 11, 27, 10);
  const due = now + 28 * DAY;
  const tomorrow = startOfNextLocalDay(now);
  assert.equal(spreadDue(due, 28, () => 0, tomorrow), due);
  const full = dayKey(due);
  const r = spreadDue(due, 28, k => k === full ? 5 : 0, tomorrow);
  assert.equal(Math.abs(days(due, r)), 1);
});

test('nie vor morgen', () => {
  const now = berlin(2026, 11, 27, 10);
  const due = now + 3 * DAY;
  const tomorrow = startOfNextLocalDay(now);
  for (let i = 0; i < 50; i++){
    const r = spreadDue(due, 3, k => k === dayKey(due) ? 9 : 0, tomorrow);
    assert.ok(r >= tomorrow);
  }
});

test('Einstufung: 120× „sicher“ verteilt sich auf Tag 24–32, Spitze ≤ 14 statt 120', () => {
  const c = freshCatalog();
  const now = berlin(2026, 11, 27, 13);
  at(now, () => { for (let i = 0; i < 120; i++) c.assess('d:' + i, 'sure'); });
  const per = new Map();
  for (let i = 0; i < 120; i++){
    const st = c.progress['d:' + i];
    assert.equal(st.interval, 28); assert.equal(st.peak, 28);
    const d = days(now, st.due);
    assert.ok(d >= 24 && d <= 32, 'Tag ' + d);
    per.set(d, (per.get(d) || 0) + 1);
  }
  assert.equal(per.size, 9);
  assert.ok(Math.max(...per.values()) <= 14);
});

test('Lernen: Antwort verschiebt nur due, Intervall/peak unverändert', () => {
  const c = freshCatalog();
  const now = berlin(2026, 11, 27, 13);
  at(now, () => {
    for (let i = 0; i < 40; i++){
      c.progress['d:' + i] = { ...Algo.freshState(), interval: 10, peak: 10, streak: 3, state: 'review', totalReviews: 3, totalCorrect: 3, due: now };
      const ref = JSON.parse(JSON.stringify(c.progress['d:' + i]));
      Algo.applyAnswer(ref, true);
      c.answer('d:' + i, true);
      const st = c.progress['d:' + i];
      assert.equal(st.interval, ref.interval);
      assert.equal(st.peak, ref.peak);
      assert.ok(Math.abs(days(ref.due, st.due)) <= windowDays(ref.interval));
      assert.ok(st.due >= startOfNextLocalDay(now));
    }
  });
});

test('einmalige Umverteilung des Bestands (30 „sicher“ am selben Tag)', () => {
  localStorage.clear();
  const now = berlin(2026, 11, 27, 13);
  const target = now + 28 * DAY;
  const prog = {};
  for (let i = 0; i < 30; i++) prog['d:' + i] = { interval: 28, peak: 28, streak: 1, recovering: false, due: target, state: 'review', totalReviews: 0, totalCorrect: 0 };
  prog['d:99'] = { interval: 0, peak: 0, streak: 0, recovering: false, due: now, state: 'review', totalReviews: 0, totalCorrect: 0 };
  localStorage.setItem('vokabeltrainer_progress_v1', JSON.stringify(prog));
  const c = at(now, () => { const c = new Catalog(); c.setDecks([{ id: 'd', name: 'D', cards: [] }]); return c; });
  const per = new Map();
  for (let i = 0; i < 30; i++){
    const d = days(now, c.progress['d:' + i].due);
    assert.ok(d >= 24 && d <= 32);
    assert.equal(c.progress['d:' + i].interval, 28);
    per.set(d, (per.get(d) || 0) + 1);
  }
  assert.ok(Math.max(...per.values()) <= 4);
  assert.equal(c.progress['d:99'].due, now, 'kurze/fällige Karten bleiben');
  assert.equal(c.settings.spreadVersion, 1);
  // zweiter Start: keine erneute Umverteilung
  const before = JSON.stringify(c.progress);
  const c2 = at(now + DAY, () => { const c2 = new Catalog(); c2.setDecks([{ id: 'd', name: 'D', cards: [] }]); return c2; });
  assert.equal(JSON.stringify(c2.progress), before);
});

test('shiftDays ist sommerzeitfest', () => {
  const t = berlin(2026, 3, 28, 10);
  assert.equal(new Date(shiftDays(t, 1)).getHours(), 10);
});
