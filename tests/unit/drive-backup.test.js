/* 2.3.0: automatische Google-Drive-Sicherung (ohne echtes Google, alles simuliert). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
const D = await import('../../js/data/drive-backup.js');

function memStorage(){ const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) }; }
function fakeDrive({ existing = null } = {}){
  const calls = [];
  const files = new Map(); if (existing) files.set(existing.id, existing.text);
  let n = 0;
  const fetchFn = async (url, opts = {}) => {
    const method = opts.method || 'GET';
    calls.push({ url, method, body: opts.body, auth: opts.headers && opts.headers.Authorization });
    const ok = (obj, text) => ({ ok: true, status: 200, json: async () => obj, text: async () => text });
    if (method === 'GET' && url.includes('?q=')) return ok({ files: [...files.keys()].map(id => ({ id, modifiedTime: 'x' })) });
    if (method === 'GET' && url.includes('alt=media')){ const id = decodeURIComponent(url.split('/files/')[1].split('?')[0]); return ok(null, files.get(id)); }
    if (method === 'POST'){ const id = 'f' + (++n); files.set(id, opts.body); return ok({ id }); }
    if (method === 'PATCH'){ const id = decodeURIComponent(url.split('/files/')[1].split('?')[0]);
      if (!files.has(id)) return { ok: false, status: 404, json: async () => ({ error: { message: 'not found' } }) };
      files.set(id, opts.body); return ok({ id }); }
    throw new Error('unerwartet ' + method + ' ' + url);
  };
  return { fetchFn, calls, files };
}
function setup({ existing, local = true, text = '{"a":1}' } = {}){
  const drive = fakeDrive({ existing });
  const ctx = { text, local };
  const sync = D.createDriveSync({ fetchFn: drive.fetchFn, storage: memStorage(),
    getBackupText: async () => ctx.text, hasLocalData: () => ctx.local, now: () => 1e12, loadGis: async () => { throw new Error('nicht nötig'); } });
  return { drive, ctx, sync };
}
const TOKEN = { access_token: 'tok', expires_in: 3600 };

test('Verbinden ohne vorhandene Sicherung: legt Datei an', async () => {
  const { drive, sync } = setup();
  await sync._handleToken(TOKEN);
  const post = drive.calls.find(c => c.method === 'POST');
  assert.ok(post && post.url.includes('uploadType=multipart'));
  assert.ok(post.body.includes(D.DRIVE_FILE_NAME) && post.body.includes('{"a":1}'));
  assert.equal(post.auth, 'Bearer tok');
  assert.equal(sync.status().hasFile, true);
});

test('danach: gleicher Stand → kein Upload, neuer Stand → PATCH auf dieselbe Datei', async () => {
  const { drive, ctx, sync } = setup();
  await sync._handleToken(TOKEN);
  assert.equal(await sync.backupNow(), false);
  ctx.text = '{"a":2}';
  assert.equal(await sync.backupNow(), true);
  const patch = drive.calls.filter(c => c.method === 'PATCH');
  assert.equal(patch.length, 1);
  assert.ok(patch[0].url.includes('/f1?uploadType=media'));
  assert.equal(drive.files.get('f1'), '{"a":2}');
});

test('leerer Lernstand wird nie hochgeladen', async () => {
  const { drive, sync } = setup({ local: false });
  await sync._handleToken(TOKEN);
  assert.equal(drive.calls.filter(c => c.method !== 'GET').length, 0);
});

test('Drive-Sicherung vorhanden + Gerät leer: Wiederherstellen angeboten, nichts überschrieben', async () => {
  const { drive, sync } = setup({ existing: { id: 'old', text: '{"alt":true}' }, local: false });
  await sync._handleToken(TOKEN);
  assert.equal(sync.status().decision, 'restore');
  assert.equal(await sync.backupNow({ force: true }), false);
  assert.equal(drive.files.get('old'), '{"alt":true}');
  let applied = null;
  await sync.restoreFromDrive(async t => { applied = t; });
  assert.equal(applied, '{"alt":true}');
  assert.equal(sync.status().decision, null);
});

test('Drive-Sicherung vorhanden + Gerät hat Daten: erst nach Entscheidung überschreiben', async () => {
  const { drive, sync } = setup({ existing: { id: 'old', text: '{"alt":true}' } });
  await sync._handleToken(TOKEN);
  assert.equal(sync.status().decision, 'choose');
  assert.equal(drive.files.get('old'), '{"alt":true}');
  assert.equal(await sync.keepLocal(), true);
  assert.equal(drive.files.get('old'), '{"a":1}');
});

test('ungültige Drive-Datei beim Wiederherstellen: Fehler, Entscheidung bleibt offen', async () => {
  const { sync } = setup({ existing: { id: 'old', text: 'kaputt' }, local: false });
  await sync._handleToken(TOKEN);
  await assert.rejects(sync.restoreFromDrive(async () => { throw new Error('ungültig'); }));
  assert.equal(sync.status().decision, 'restore');
});

test('Datei in Drive gelöscht (404): wird neu angelegt', async () => {
  const { drive, ctx, sync } = setup();
  await sync._handleToken(TOKEN);
  drive.files.delete('f1');
  ctx.text = '{"a":3}';
  assert.equal(await sync.backupNow(), true);
  assert.ok(drive.files.get('f2').includes('{"a":3}'));
});

test('ohne gültigen Schlüssel: kein Upload, als ausstehend markiert', async () => {
  const { drive, sync } = setup();
  assert.equal(await sync.backupNow(), false);
  assert.equal(drive.calls.length, 0);
});

test('hasLearningData: nur angelegte Karten zählen nicht', () => {
  const fresh = { interval: 0, peak: 0, streak: 0, recovering: false, due: 1, state: 'new', totalReviews: 0, totalCorrect: 0 };
  assert.equal(D.hasLearningData({ a: fresh }, {}), false);
  assert.equal(D.hasLearningData({ a: { ...fresh, interval: 28, state: 'review' } }, {}), true);
  assert.equal(D.hasLearningData({}, { a: { e: [[1, 1]] } }), true);
});
