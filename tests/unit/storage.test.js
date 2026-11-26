/* Speicher-Zuverlässigkeit: sofortiges Speichern, Neuladen, Speicher voll,
   beschädigtes JSON, Migration aus 2.0.x, Historie, Sicherung, Service Worker. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { installFakeStorage } from './fake-storage.mjs';

const fake = installFakeStorage();
const storage = await import('../../js/data/storage.js');
const { Catalog } = await import('../../js/core/catalog.js');
const { History, MAX_EVENTS } = await import('../../js/data/history.js');
const { createBackup, parseBackup } = await import('../../js/data/backup.js');
const { LS_PROGRESS, LS_SETTINGS, LS_HISTORY } = storage;

const problems = [];
storage.onStorageProblem(p => problems.push(p.kind + ':' + p.key));

const cards = Array.from({ length: 50 }, (_, i) => ({ id: 'd:1:w' + i, group: 'd', cat: '1', latein: 'w' + i, deutsch: 'x' }));
const deck = { id: 'd', name: 'D', catColumn: '', cards };
function fresh({ quota = Infinity } = {}){
  fake.clear(); fake.quota = quota; fake.failNextWrites = 0; problems.length = 0;
  const c = new Catalog(); c.setDecks([deck]); return c;
}
const reopen = () => { const c = new Catalog(); c.setDecks([deck]); return c; };   // = App neu gestartet / Tab gekillt

test('jede Einstufung und Antwort steht sofort im Speicher (Tab-Kill mitten in der Runde verliert nichts)', () => {
  const c = fresh();
  c.assess('d:1:w0', 'unknown');
  assert.equal(JSON.parse(localStorage.getItem(LS_PROGRESS))['d:1:w0'].state, 'review');
  c.answer('d:1:w0', true);
  // kein Rundenende, kein Seitenwechsel – "App wird hart beendet":
  const c2 = reopen();
  assert.equal(c2.progress['d:1:w0'].totalReviews, 1);
  assert.equal(c2.progress['d:1:w0'].interval, 0.825);
  assert.equal(c2.history.of('d:1:w0').events.length, 2);
});

test('Speicher voll: Fehler wird gemeldet, alter Stand bleibt unbeschädigt', () => {
  const c = fresh();
  c.assess('d:1:w0', 'sure');
  const before = localStorage.getItem(LS_PROGRESS);
  fake.failNextWrites = 5;                        // alle Versuche schlagen fehl
  const ok = c.answer('d:1:w0', false);
  assert.equal(ok, false, 'Aufrufer erfährt den Fehler');
  assert.ok(problems.includes('quota:' + LS_PROGRESS), problems.join());
  assert.equal(localStorage.getItem(LS_PROGRESS), before, 'nichts kaputtgeschrieben');
  assert.doesNotThrow(() => JSON.parse(localStorage.getItem(LS_PROGRESS)));
});

test('Speicher voll: Historie wird gekürzt, damit der Fortschritt gespeichert werden kann', () => {
  const c = fresh();
  for (let i = 0; i < 50; i++) for (let k = 0; k < 40; k++) c.history.add('d:1:w' + i, { type: 'answer', correct: k % 2 === 0, mode: 'flip', direction: 'l2d' });
  c.saveProgress();
  fake.quota = fake.used() + 50;                   // fast voll
  for (let i = 0; i < 50; i++) c.assess('d:1:w' + i, 'sure');   // Fortschritt wächst stark
  const stored = JSON.parse(localStorage.getItem(LS_PROGRESS));
  assert.equal(Object.keys(stored).length, 50, 'Fortschritt vollständig gespeichert');
  const h = JSON.parse(localStorage.getItem(LS_HISTORY));
  assert.ok(h['d:1:w0'].e.length <= 15 + 1, 'Historie gekürzt: ' + h['d:1:w0'].e.length);
  assert.ok(h['d:1:w0'].o.n >= 20, 'ältere Einträge zusammengefasst');
  assert.ok(!problems.some(p => p.endsWith(LS_PROGRESS)), problems.join());
});

test('beschädigtes JSON: Original wird aufbewahrt, Warnung, kein stilles Überschreiben', () => {
  fake.clear(); problems.length = 0;
  localStorage.setItem(LS_PROGRESS, '{"d:1:w0":{"interval":28,');   // abgeschnitten
  const c = new Catalog(); c.setDecks([deck]);
  assert.ok(problems.includes('corrupt:' + LS_PROGRESS));
  const rescue = fake.keys().find(k => k.startsWith(LS_PROGRESS + '_defekt_'));
  assert.ok(rescue, 'Rettungskopie angelegt');
  assert.equal(localStorage.getItem(rescue), '{"d:1:w0":{"interval":28,');
});

test('Beobachter, der sich erst nach dem Laden anmeldet, bekommt frühere Probleme nachgereicht', async () => {
  // eigener Prozesszustand: frisches Modul über Query-String
  const s2 = await import('../../js/data/storage.js?late');
  localStorage.setItem('x_v', 'nicht json');
  s2.readJson('x_v');
  const got = [];
  s2.onStorageProblem(p => got.push(p.kind));
  assert.deepEqual(got, ['corrupt']);
});

test('einzelne kaputte Felder werden repariert statt alles zu verwerfen', () => {
  fake.clear();
  localStorage.setItem(LS_PROGRESS, JSON.stringify({
    'd:1:w0': { interval: 'x', peak: null, streak: 2, recovering: false, due: null, state: 'review', totalReviews: 3, totalCorrect: 2 },
    'd:1:w1': { interval: 12, peak: 30, streak: 1, recovering: true, due: 123, state: 'review', totalReviews: 5, totalCorrect: 4 }
  }));
  const p = storage.loadProgress();
  assert.equal(p['d:1:w0'].interval, 0); assert.ok(Number.isFinite(p['d:1:w0'].due));
  assert.deepEqual(p['d:1:w1'], { interval: 12, peak: 30, streak: 1, recovering: true, due: 123, state: 'review', totalReviews: 5, totalCorrect: 4 });
});

test('Migration: Fortschritt aus 2.0.x (ohne Historie) läuft ohne Verlust weiter', () => {
  fake.clear();
  const old = {
    'd:1:w0': { interval: 50.4, peak: 50.4, streak: 2, recovering: false, due: 1, state: 'review', totalReviews: 1, totalCorrect: 1 },
    'd:1:w1': { interval: 28, peak: 28, streak: 1, recovering: false, due: 9e12, state: 'review', totalReviews: 0, totalCorrect: 0 }
  };
  localStorage.setItem(LS_PROGRESS, JSON.stringify(old));
  localStorage.setItem(LS_SETTINGS, JSON.stringify({ mode: 'input', direction: 'd2l', activeCats: { 'd:1': true } }));
  const c = reopen();
  assert.deepEqual(c.progress, old);
  assert.equal(c.settings.mode, 'input');
  assert.deepEqual(c.history.of('d:1:w0'), { events: [], older: null });
  assert.equal(c.counts(c.activeCards()).due, 1);
  c.answer('d:1:w0', true);
  assert.equal(JSON.parse(localStorage.getItem(LS_PROGRESS))['d:1:w1'].interval, 28, 'andere Einträge unberührt');
});

test('Historie: Obergrenze je Karte mit Zusammenfassung, Algorithmus unabhängig', () => {
  fake.clear();
  const h = new History();
  for (let i = 0; i < MAX_EVENTS + 10; i++) h.add('k', { type: 'answer', correct: i < 10, mode: 'input', direction: 'l2d' }, 60000 * (1000 + i));
  const { events, older } = h.of('k');
  assert.equal(events.length, MAX_EVENTS);
  assert.deepEqual(older, { n: 10, c: 10, t: 1000 });
  localStorage.setItem(LS_HISTORY, '{kaputt');
  const c = reopen();   // kaputte Historie darf den Fortschritt nicht stören
  assert.deepEqual(c.history.data, {});
});

test('Sicherung enthält Historie; alte Sicherungen (Version 1) lassen sich laden', () => {
  const b = createBackup({ progress: { a: {} }, settings: {}, userDecks: [], history: { a: { e: [[1, 'Rkl']] } } });
  const back = parseBackup(JSON.stringify(b));
  assert.deepEqual(back.history, { a: { e: [[1, 'Rkl']] } });
  const v1 = parseBackup(JSON.stringify({ format: 'vokabeltrainer-backup', version: 1, progress: {}, settings: {}, userDecks: [] }));
  assert.deepEqual(v1.history, {});
});

test('Service Worker fasst localStorage/IndexedDB nicht an und cacht alle App-Dateien', () => {
  const sw = readFileSync(new URL('../../service-worker.js', import.meta.url), 'utf8');
  assert.ok(!/localStorage|indexedDB/.test(sw), 'kein Zugriff auf Nutzerdaten');
  assert.ok(/k\.startsWith\('vt-app-'\) && k !== APP_CACHE/.test(sw), 'löscht nur alte App-Caches');
  const listed = new Set(Array.from(sw.matchAll(/'(js\/[^']+\.js)'/g), m => m[1]));
  const root = new URL('../../js/', import.meta.url);
  const all = [];
  for (const dir of ['', 'core/', 'data/', 'ui/'])
    for (const f of readdirSync(new URL(dir, root))) if (f.endsWith('.js')) all.push('js/' + dir + f);
  const missing = all.filter(f => !listed.has(f));
  assert.deepEqual(missing, []);
});
