/* End-to-End-Test im echten Chrome (headless, Handy-Größe).
   Voraussetzung: Server läuft (npm run serve), Chrome installiert.
   Aufruf: npm run e2e     (Screenshots/Downloads landen in tests/e2e/out/) */
import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const BASE = process.env.VT_URL || 'http://localhost:8080/';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = join(ROOT, 'tests/e2e/out');
const PROFILE = join(OUT, 'profile');
const DL = join(OUT, 'downloads');
const CHROME = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome'
].find(p => existsSync(p));

rmSync(OUT, { recursive: true, force: true });
mkdirSync(DL, { recursive: true });

const results = [];
function check(name, cond, detail = ''){
  results.push({ name, ok: !!cond, detail });
  console.log((cond ? '  ✔ ' : '  ✖ ') + name + (detail ? '  — ' + detail : ''));
}
const section = t => console.log('\n## ' + t);

let browser, page;
const pageErrors = [];

async function launch({ dateOffsetDays = 0, offline = false } = {}){
  browser = await puppeteer.launch({
    executablePath: CHROME, headless: true, userDataDir: PROFILE,
    args: ['--no-first-run', '--no-default-browser-check', '--lang=de-DE']
  });
  page = (await browser.pages())[0] || await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') pageErrors.push('console: ' + m.text()); });
  if (dateOffsetDays){
    await page.evaluateOnNewDocument(off => {
      const realNow = Date.now.bind(Date);
      Date.now = () => realNow() + off;
    }, dateOffsetDays * 86400000);
  }
  const cdp = await browser.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL });
  if (offline) await page.setOfflineMode(true);
  await page.goto(BASE, { waitUntil: 'load' });
  await waitView('start');
}
async function close(){ await browser.close(); }

async function waitView(name, timeout = 8000){
  await page.waitForFunction(n => {
    const el = document.getElementById('view-' + n);
    return el && !el.hidden;
  }, { timeout }, name);
}
const txt = sel => page.$eval(sel, e => e.textContent.trim());
const click = sel => page.click(sel);
const stats = () => page.evaluate(() => ({
  due: +document.getElementById('statDue').textContent,
  neu: +document.getElementById('statNew').textContent,
  learned: +document.getElementById('statLearned').textContent
}));
const progress = () => page.evaluate(() => JSON.parse(localStorage.getItem('vokabeltrainer_progress_v1') || '{}'));
const settings = () => page.evaluate(() => JSON.parse(localStorage.getItem('vokabeltrainer_settings_v1') || '{}'));
const shot = name => page.screenshot({ path: join(OUT, name + '.png'), fullPage: true });

async function leaveLearn(){
  const done = await page.$eval('#view-done', e => !e.hidden);
  await click(done ? '#btnDoneBack' : '#btnLearnAbort');
  await waitView('start');
}
async function clickGroupAction(deckId, label){
  await page.evaluate((d, l) => {
    const g = document.querySelector('.group[data-deck="' + d + '"]');
    [...g.querySelectorAll('.group-actions button')].find(b => b.textContent === l).click();
  }, deckId, label);
}
async function clickChip(deckId, cat){
  await page.click(`.chip[data-group="${deckId}"][data-cat="${cat}"]`);
}
/* aktuelle Lernkarte aus dem App-Zustand ermitteln (über Prompt-Text) */
async function currentLearnCard(){
  return page.evaluate(() => {
    const prompt = document.getElementById('learnPrompt').textContent;
    const dir = window.__vt.catalog.settings.direction;
    const p = window.__vt.catalog.progress;
    const cands = window.__vt.catalog.cards.filter(c => (dir === 'l2d' ? c.latein : c.deutsch) === prompt);
    return cands.find(c => p[c.id] && p[c.id].due <= Date.now()) || cands[0];
  });
}

try {
  console.log('Chrome:', CHROME, '\nURL:', BASE);

  section('1. Erster Start: mitgelieferte Decks über den CSV-Import-Pfad');
  await launch();
  const groups = await page.$$eval('.group h2', hs => hs.map(h => h.textContent));
  check('zwei Deck-Gruppen', groups.length === 2, JSON.stringify(groups));
  check('Überschrift Lateinbuch', groups[0] === 'Lateinbuch · Lektion 1–36');
  check('Überschrift Basiswortschatz', groups[1] === 'Basiswortschatz Caesar · A–V');
  const chipCount = await page.$$eval('.chip', c => c.length);
  const bwsCats = await page.$$eval('.chip[data-group="basiswortschatz"]', c => c.length);
  check('Chips: 36 Lektionen + Abschnitte', chipCount === 36 + bwsCats, chipCount + ' Chips, davon ' + bwsCats + ' Abschnitte');
  check('alle Kategorien beim ersten Start aktiv', await page.$$eval('.chip', c => c.every(x => x.classList.contains('on'))));
  let s = await stats();
  check('Statistik: 1187 neu, 0 fällig, 0 gelernt', s.neu === 1187 && s.due === 0 && s.learned === 0, JSON.stringify(s));
  check('Buttons: Einstufen (1187) aktiv, Lernen (0) gesperrt',
    (await txt('#btnEinstufen')) === 'Einstufen (1187)' && await page.$eval('#btnLernen', b => b.disabled));
  check('Chip-Beschriftung L1 mit Anzahl', (await page.$eval('.chip[data-cat="1"][data-group="lektion"]', c => c.textContent)).startsWith('L1'));
  await shot('01-start');

  section('2. Kategorien-Filter');
  await clickGroupAction('basiswortschatz', 'alle aus');
  await clickGroupAction('lektion', 'alle aus');
  s = await stats();
  check('"alle aus" → 0 ausgewählt', s.neu === 0 && (await txt('#topbarTag')) === '0 ausgewählt');
  await clickChip('lektion', '1');
  const l1Count = await page.evaluate(() => window.__vt.catalog.cardsOf('lektion', '1').length);
  s = await stats();
  check('nur Lektion 1 aktiv', s.neu === l1Count, l1Count + ' Vokabeln in L1');
  check('Auswahl gespeichert', (await settings()).activeCats['lektion:1'] === true && (await settings()).activeCats['lektion:2'] === false);

  section('3. Einstufungsrunde');
  await click('#btnEinstufen');
  await waitView('einstufung');
  check('Einstufung zeigt Fortschritt "1 / n"', (await txt('#evalProgressText')) === '1 / ' + l1Count);
  check('Herkunft "Lektion 1"', (await txt('#evalSrc')) === 'Lektion 1');
  const rated = {};
  const ratings = ['sure', 'unsure', 'unknown', 'unknown', 'unknown', 'unknown', 'sure'];
  for (const r of ratings){
    const w = await txt('#evalWord');
    rated[w] = r;
    await click('.eval-btn.' + r);
  }
  await shot('02-einstufung');
  // Zurück-Taste des Systems (Android) → Übersicht
  await page.goBack();
  await waitView('start');
  check('System-Zurück führt zur Übersicht', true);
  s = await stats();
  check('nach Einstufung: 4 fällig (unbekannt), 3 gelernt, Rest neu',
    s.due === 4 && s.learned === 3 && s.neu === l1Count - 7, JSON.stringify(s));
  const p1 = await progress();
  const ivs = Object.values(p1).map(x => x.interval).sort((a, b) => a - b);
  check('Startintervalle 0/0/0/0/3/28/28', JSON.stringify(ivs) === JSON.stringify([0, 0, 0, 0, 3, 28, 28]), JSON.stringify(ivs));

  section('4. Lernrunde: Karteikarte, Latein → Deutsch');
  await click('#modeSeg button[data-mode="flip"]');
  await click('#dirSeg button[data-dir="l2d"]');
  await click('#btnLernen');
  await waitView('lernen');
  check('4 Karten in der Sitzung', (await txt('#learnProgressText')) === '1 / 4');
  let card = await currentLearnCard();
  check('Vorderseite zeigt Latein', !!card && rated[card.latein] === 'unknown', card && card.latein);
  check('Antwort zunächst verdeckt', await page.$eval('#learnAnswer', e => e.hidden));
  await click('#learnCard');
  check('Tippen deckt Deutsch auf', (await txt('#learnAnswerMain')) === card.deutsch);
  await shot('03-karteikarte-aufgedeckt');
  const flipCorrectId = card.id;
  await click('#btnRight');
  card = await currentLearnCard();
  const flipWrongId = card.id;
  await click('#learnCard'); await click('#btnWrong');
  check('Trefferquote "1 richtig"', (await txt('#learnScoreText')) === '1 richtig');
  let p = await progress();
  check('Richtig → Intervall 0.825 T', Math.abs(p[flipCorrectId].interval - 0.825) < 1e-9 && p[flipCorrectId].totalReviews === 1);
  check('Falsch → Intervall 0, sofort wieder fällig', p[flipWrongId].interval === 0 && p[flipWrongId].due <= Date.now() + 1000);
  await leaveLearn();

  section('5. Lernrunde: Karteikarte, Deutsch → Latein');
  await click('#dirSeg button[data-dir="d2l"]');
  await click('#btnLernen'); await waitView('lernen');
  card = await currentLearnCard();
  check('Vorderseite zeigt Deutsch', (await txt('#learnPrompt')) === card.deutsch);
  await click('#learnCard');
  check('Rückseite zeigt Latein + Deutsch in Meta', (await txt('#learnAnswerMain')) === card.latein && (await txt('#learnAnswerMeta')).includes('Deutsch:'));
  await click('#btnRight');
  await leaveLearn();

  section('6. Lernrunde: Eingabe, Deutsch → Latein');
  await click('#modeSeg button[data-mode="input"]');
  await click('#btnLernen'); await waitView('lernen');
  const nInput = await page.evaluate(() => +document.getElementById('learnProgressText').textContent.split('/ ')[1]);
  check('Eingabefeld sichtbar, Tipp-Hinweis versteckt', await page.$eval('#learnInputArea', e => !e.hidden) && await page.$eval('#learnTapNote', e => e.hidden));
  card = await currentLearnCard();
  await page.type('#learnInput', card.latein.split('/')[0].trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '')); // ohne Makra
  await page.keyboard.press('Enter');
  check('korrekte Eingabe (ohne Makra) → "Richtig"', (await txt('#learnVerdict')) === 'Richtig', card.latein);
  await shot('04-eingabe-richtig');
  await page.keyboard.press('Enter');   // zweites Enter → weiter
  if (nInput > 1){
    card = await currentLearnCard();
    await page.type('#learnInput', 'xyzfalsch');
    await click('#btnCheck');
    check('falsche Eingabe → "Nicht erkannt als richtig"', (await txt('#learnVerdict')) === 'Nicht erkannt als richtig');
    await shot('05-eingabe-falsch');
    const before = (await progress())[card.id].totalCorrect;
    await click('#btnOverride');
    const after = (await progress())[card.id];
    check('"Doch anders bewerten" wertet als richtig', after.totalCorrect === before + 1 && after.streak >= 1);
  }
  await leaveLearn();

  section('7. Lernrunde: Eingabe, Latein → Deutsch (bis Sitzungsende)');
  // weitere fällige Karten erzeugen: 3 neue als "unbekannt" einstufen
  await click('#btnEinstufen'); await waitView('einstufung');
  for (let i = 0; i < 3; i++) await click('.eval-btn.unknown');
  await click('#btnEvalAbort'); await waitView('start');
  await click('#dirSeg button[data-dir="l2d"]');
  await click('#btnLernen'); await waitView('lernen');
  const total = await page.evaluate(() => +document.getElementById('learnProgressText').textContent.split('/ ')[1]);
  let right = 0;
  const seen = new Set();
  let wrongId = null, repeatSeen = false;
  for (let i = 0; i < total + 3 && await page.$eval('#view-lernen', e => !e.hidden); i++){
    card = await currentLearnCard();
    const isRepeat = seen.has(card.id);
    seen.add(card.id);
    const answer = i === 0 ? 'völlig falsch' : card.deutsch.split(/[,;]|\d+\./).map(x => x.trim()).filter(Boolean)[0];
    if (i === 0) wrongId = card.id;
    if (isRepeat){
      repeatSeen = card.id === wrongId;
      check('Wiederholung markiert', (await txt('#learnSrc')).includes('Wiederholung'));
    }
    await page.type('#learnInput', answer);
    await page.keyboard.press('Enter');
    const v = await txt('#learnVerdict');
    if (v.startsWith('Richtig') && !isRepeat) right++;
    if (i > 0 && !v.startsWith('Richtig')) check('Teilbedeutung erkannt', false, card.deutsch + ' / ' + answer);
    await click('#btnNext');
  }
  await waitView('done');
  check('falsch beantwortete Karte kam am Ende der Runde erneut', repeatSeen);
  const pWrong = (await progress())[wrongId];
  check('Wiederholung ändert Intervall nicht (bleibt 0)', pWrong.interval === 0);
  check('Fertig-Ansicht mit Ergebnis', (await txt('#doneDetail')) === right + ' von ' + total + ' richtig · 1 Wiederholung', await txt('#doneDetail'));
  check('alle Teilbedeutungen außer der absichtlich falschen erkannt', right === total - 1, right + '/' + total);
  await shot('06-fertig');
  await click('#btnDoneBack'); await waitView('start');
  const statsBeforeRestart = await stats();
  const settingsBeforeRestart = await settings();
  const progressBeforeRestart = await progress();

  section('8. CSV-Import über die Oberfläche');
  await click('#managePanel summary');
  // a) eine der beiden Original-CSVs über den generischen Import
  let [fc] = await Promise.all([page.waitForFileChooser(), click('#btnImportCsv')]);
  await fc.accept([join(ROOT, 'decks/Basiswortschatz_Caesar_korrigiert.csv')]);
  await waitView('import');
  check('Import erkennt "Abschnitt" als Einteilung', (await page.$eval('#importCat', s => s.selectedOptions[0].textContent)) === 'Abschnitt');
  check('Vorschau: 153 Vokabeln', (await txt('#importPreview')).startsWith('153 Vokabeln'), await txt('#importPreview'));
  await shot('07-import-basiswortschatz');
  await click('#btnImportSave'); await waitView('start');
  let heads = await page.$$eval('.group h2', hs => hs.map(h => h.textContent));
  check('importiertes Deck erscheint als 3. Gruppe', heads.length === 3 && heads[2].endsWith('· A–V'), heads[2]);
  // b) Lektion-CSV ebenfalls
  [fc] = await Promise.all([page.waitForFileChooser(), click('#btnImportCsv')]);
  await fc.accept([join(ROOT, 'decks/Vokabeln_Lektion_1-36_korrigiert.csv')]);
  await waitView('import');
  check('Import erkennt "Lektion" als Einteilung, 1034 Vokabeln',
    (await page.$eval('#importCat', s => s.selectedOptions[0].textContent)) === 'Lektion' && (await txt('#importPreview')).startsWith('1034 Vokabeln'));
  await click('#btnImportSave'); await waitView('start');
  heads = await page.$$eval('.group h2', hs => hs.map(h => h.textContent));
  check('Lektion-Import: Überschrift "… · Lektion 1–36"', heads[3] && heads[3].endsWith('· Lektion 1–36'), heads[3]);
  // c) eigenes Deck mit anderem Format (Komma, andere Spaltennamen)
  [fc] = await Promise.all([page.waitForFileChooser(), click('#btnImportCsv')]);
  await fc.accept([join(ROOT, 'tests/e2e/fixtures/Lernwortschatz_Test.csv')]);
  await waitView('import');
  await page.$eval('#importName', e => { e.value = ''; });
  await page.type('#importName', 'Lernwortschatz');
  await page.$eval('#importName', e => e.dispatchEvent(new Event('input')));
  check('fremde Spaltennamen erkannt (Vokabel/Bedeutung/Stammformen/Kapitel)',
    await page.evaluate(() => document.getElementById('map-latein').selectedOptions[0].textContent === 'Vokabel'
      && document.getElementById('map-deutsch').selectedOptions[0].textContent === 'Bedeutung'
      && document.getElementById('map-formen').selectedOptions[0].textContent === 'Stammformen'
      && document.getElementById('importCat').selectedOptions[0].textContent === 'Kapitel'));
  check('Vorschau: 5 Vokabeln, 3 Kapitel', (await txt('#importPreview')).startsWith('5 Vokabeln · 3 × „Kapitel“'), await txt('#importPreview'));
  await shot('08-import-eigenes-deck');
  await click('#btnImportSave'); await waitView('start');
  heads = await page.$$eval('.group h2', hs => hs.map(h => h.textContent));
  check('Lernwortschatz-Gruppe mit "Kapitel 1–3"', heads.includes('Lernwortschatz · Kapitel 1–3'), JSON.stringify(heads));
  check('neue Kategorien automatisch aktiv', await page.$$eval('.chip[data-group="u-lernwortschatz"]', c => c.length === 3 && c.every(x => x.classList.contains('on'))));
  check('Chip-Beschriftung K1..K3', (await page.$$eval('.chip[data-group="u-lernwortschatz"] b', b => b.map(x => x.textContent))).join() === 'K1,K2,K3');
  check('Deck-Liste zeigt 5 Decks', (await page.$$eval('#deckList li', l => l.length)) === 5);
  // Lernen im importierten Deck: einstufen
  await clickGroupAction('lektion', 'alle aus');
  for (const id of ['u-basiswortschatz-caesar-korrigiert', 'u-vokabeln-lektion-1-36-korrigiert']) await clickGroupAction(id, 'alle aus');
  await click('#btnEinstufen'); await waitView('einstufung');
  check('Einstufung zeigt importiertes Deck ("Kapitel 1")', (await txt('#evalSrc')) === 'Kapitel 1');
  await click('.eval-btn.unknown');
  await click('#btnEvalAbort'); await waitView('start');
  const porta = (await progress())['u-lernwortschatz:1:porta'];
  check('Fortschritt für importierte Karte gespeichert', porta && porta.state === 'review');

  section('9. Deck aktualisieren (gleicher Name) – Fortschritt bleibt');
  const updated = join(OUT, 'Lernwortschatz_v2.csv');
  writeFileSync(updated, readFileSync(join(ROOT, 'tests/e2e/fixtures/Lernwortschatz_Test.csv'), 'utf8') + '3,parvus,klein,"parva, parvum",\n');
  await page.$eval('#btnImportCsv', b => b.scrollIntoView({ block: 'center' }));
  const hit = await page.evaluate(() => { const r = document.getElementById('btnImportCsv').getBoundingClientRect();
    const e = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2); return e && (e.id || e.className); });
  console.log('    Element unter Klickpunkt:', hit);
  [fc] = await Promise.all([page.waitForFileChooser({ timeout: 8000 }), click('#btnImportCsv')]);
  await fc.accept([updated]);
  await waitView('import');
  await page.$eval('#importName', e => { e.value = 'Lernwortschatz'; e.dispatchEvent(new Event('input')); });
  check('Hinweis "wird ersetzt" angezeigt', (await txt('#importMessage')).includes('gibt es schon'));
  await click('#btnImportSave'); await waitView('start');
  check('Deck hat jetzt 6 Vokabeln', await page.evaluate(() => window.__vt.catalog.deckById.get('u-lernwortschatz').cards.length === 6));
  check('Fortschritt von "porta" erhalten', !!(await progress())['u-lernwortschatz:1:porta']);

  section('10. Deck löschen (zweistufig)');
  const delSel = '#deckList li[data-deck="u-basiswortschatz-caesar-korrigiert"] .del';
  await click(delSel);
  check('erster Tipp fragt nach', (await txt(delSel)) === 'Wirklich löschen?');
  await click(delSel);
  await page.waitForFunction(() => !document.querySelector('#deckList li[data-deck="u-basiswortschatz-caesar-korrigiert"]'));
  check('Deck entfernt', (await page.$$eval('.group', g => g.length)) === 4);
  check('mitgelieferte Decks nicht löschbar', (await page.$$eval('#deckList li .tag', t => t.length)) === 2);

  section('11. Sicherung speichern');
  await click('#btnBackupSave');
  let backupFile = null;
  for (let i = 0; i < 50 && !backupFile; i++){
    await new Promise(r => setTimeout(r, 100));
    backupFile = readdirSync(DL).find(f => f.endsWith('.json'));
  }
  check('Sicherungsdatei heruntergeladen', !!backupFile, backupFile);
  const backup = backupFile ? JSON.parse(readFileSync(join(DL, backupFile), 'utf8')) : {};
  check('Sicherung enthält Fortschritt + eigene Decks', backup.format === 'vokabeltrainer-backup' && backup.userDecks.length === 2 && Object.keys(backup.progress).length > 10);

  section('12. PWA: Service Worker, Manifest, Installierbarkeit');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, { timeout: 8000 }).catch(() => {});
  check('Service Worker steuert die Seite', await page.evaluate(() => !!navigator.serviceWorker.controller));
  const cdpPage = await page.createCDPSession();
  const inst = await cdpPage.send('Page.getInstallabilityErrors');
  check('Chrome: keine Installierbarkeits-Fehler', inst.installabilityErrors.length === 0, JSON.stringify(inst.installabilityErrors));
  const man = await cdpPage.send('Page.getAppManifest');
  check('Manifest fehlerfrei geparst', man.errors.length === 0 && /"display": "standalone"/.test(man.data), JSON.stringify(man.errors));
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys(); let n = 0;
    for (const k of keys) n += (await (await caches.open(k)).keys()).length;
    return { keys, n };
  });
  check('Offline-Cache gefüllt', cached.n >= 35, JSON.stringify(cached));
  // (echte Installation: siehe Abschnitt 18)
  await close();

  section('13. Persistenz über kompletten Browser-Neustart');
  await launch();
  s = await stats();
  const pNow = await progress();
  check('Fortschritt identisch nach Neustart', JSON.stringify(Object.keys(pNow).sort()).length >= JSON.stringify(Object.keys(progressBeforeRestart).sort()).length && pNow[flipCorrectId].interval === progressBeforeRestart[flipCorrectId].interval);
  const setNow = await settings();
  check('Einstellungen (Modus/Richtung) erhalten', setNow.mode === 'input' && setNow.direction === 'l2d', JSON.stringify({ m: setNow.mode, d: setNow.direction }));
  check('eigene Decks (IndexedDB) erhalten', (await page.$$eval('.group', g => g.length)) === 4);
  await close();

  section('14. Offline: Neustart ohne Netz');
  await launch({ offline: true });
  check('App startet offline', true);
  check('mitgelieferte + eigene Decks offline verfügbar', (await page.$$eval('.group', g => g.length)) === 4);
  await click('#btnEinstufen'); await waitView('einstufung');
  check('Lernen offline möglich (Einstufung startet)', (await txt('#evalWord')).length > 0);
  await page.goBack(); await waitView('start');
  check('keine Laufzeitfehler bisher', pageErrors.filter(e => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|net::/.test(e)).length === 0, JSON.stringify(pageErrors));
  await close();

  section('15. Fälligkeit nach Zeitablauf (+29 Tage simuliert)');
  await launch({ dateOffsetDays: 29 });
  const sLater = await page.evaluate(() => {
    const c = window.__vt.catalog; const now = Date.now();
    const sure = c.cards.filter(x => c.progress[x.id] && c.progress[x.id].interval === 28);
    return { sureDue: sure.every(x => c.isDue(x, now)), n: sure.length };
  });
  check('"sicher bekannt" (28 T) ist nach 29 Tagen fällig', sLater.sureDue && sLater.n >= 1, JSON.stringify(sLater));
  await close();

  section('16. Sicherung laden (ersetzt Stand)');
  await launch();
  await page.evaluate(() => { localStorage.setItem('vokabeltrainer_progress_v1', '{}'); });
  await page.reload({ waitUntil: 'load' }); await waitView('start');
  await click('#managePanel summary');
  [fc] = await Promise.all([page.waitForFileChooser(), click('#btnBackupLoad')]);
  await fc.accept([join(DL, backupFile)]);
  await page.waitForFunction(() => document.getElementById('btnBackupLoad').textContent.includes('bestätigen'));
  await click('#btnBackupLoad');
  await page.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem('vokabeltrainer_progress_v1') || '{}')).length > 10, { timeout: 5000 }).catch(() => {});
  const restored = Object.keys(await progress()).length;
  check('Fortschritt aus Sicherung wiederhergestellt', restored === Object.keys(backup.progress).length,
    restored + ' vs ' + Object.keys(backup.progress).length + ' · Button: ' + await txt('#btnBackupLoad') + ' · Toast: ' + await txt('#toast'));

  section('17. Dunkles Design + Update-Hinweis');
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  await shot('09-start-dunkel');
  check('dunkles Farbschema aktiv', (await page.evaluate(() => getComputedStyle(document.body).backgroundColor)) === 'rgb(17, 21, 27)');
  await page.emulateMediaFeatures([]);
  // neue SW-Version simulieren
  const swPath = join(ROOT, 'service-worker.js');
  const swOrig = readFileSync(swPath, 'utf8');
  try {
    writeFileSync(swPath, swOrig.replace(/const VERSION = '([^']+)'/, "const VERSION = '$1-test'"));
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.waitForFunction(() => !document.getElementById('updateBanner').hidden, { timeout: 10000 });
    check('Update-Hinweis erscheint bei neuer Version', true);
    await shot('10-update-hinweis');
    await Promise.all([page.waitForNavigation({ waitUntil: 'load' }), click('#btnUpdate')]);
    await waitView('start');
    await page.waitForFunction(() => /-test/.test(document.getElementById('versionNote').textContent), { timeout: 5000 }).catch(() => {});
    check('nach "Jetzt neu laden" läuft die neue Version', (await txt('#versionNote')).includes('-test'), await txt('#versionNote'));
  } catch (e) {
    check('Update-Ablauf', false, String(e));
  } finally {
    writeFileSync(swPath, swOrig);
  }
  await close();
  section('18. Start als App-Fenster (sichtbares Chrome mit --app, eigenes Profil)');
  // Hinweis: Die CDP-Schnittstelle "PWA.install" bietet Chrome hier nicht an;
  // --app öffnet die Seite wie eine installierte App in einem eigenen Fenster.
  const appBrowser = await puppeteer.launch({ executablePath: CHROME, headless: false, userDataDir: join(OUT, 'profile-app'),
    args: ['--no-first-run', '--no-default-browser-check', '--app=' + BASE, '--window-size=420,900'] });
  try {
    const t = await appBrowser.waitForTarget(t => t.type() === 'page' && t.url().startsWith(BASE), { timeout: 10000 });
    const ap = await t.page();
    await ap.waitForFunction(() => !document.getElementById('view-start').hidden, { timeout: 10000 });
    await ap.evaluate(() => navigator.serviceWorker.ready);
    const info = await ap.evaluate(() => ({
      standalone: matchMedia('(display-mode: standalone)').matches,
      browserMode: matchMedia('(display-mode: browser)').matches,
      groups: document.querySelectorAll('.group').length
    }));
    console.log('    ' + JSON.stringify(info));
    check('App-Fenster lädt Daten', info.groups === 2);
    check('App-Fenster meldet display-mode "standalone"', info.standalone, JSON.stringify(info));
    await ap.screenshot({ path: join(OUT, '11-app-fenster.png') });
  } catch (e) {
    check('Start als App-Fenster', false, String(e).split(String.fromCharCode(10))[0]);
  } finally {
    await appBrowser.close();
  }
} catch (err) {
  check('Testlauf ohne Abbruch', false, err.stack);
  try { await page.screenshot({ path: join(OUT, 'fehler.png'), fullPage: true }); } catch {}
  try { await browser.close(); } catch {}
}

const failed = results.filter(r => !r.ok);
console.log('\n' + (results.length - failed.length) + ' / ' + results.length + ' Prüfungen bestanden');
if (pageErrors.length) console.log('Konsolenmeldungen:', pageErrors);
writeFileSync(join(OUT, 'ergebnis.json'), JSON.stringify({ results, pageErrors }, null, 2));
process.exit(failed.length ? 1 : 0);
