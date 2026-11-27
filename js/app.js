/* Einstiegspunkt: lädt Decks, baut den Katalog und verdrahtet alle Ansichten.

   Modulübersicht
   ├─ core/algorithm.js     Wiederholungsalgorithmus (unverändert übernommen)
   ├─ core/answer-check.js  Freitext-Prüfung
   ├─ core/catalog.js       App-Zustand + Abfragen (fällig/neu/gelernt)
   ├─ data/csv-parser.js    CSV lesen (Trennzeichen/Kodierung automatisch)
   ├─ data/deck-model.js    CSV-Tabelle → Deck/Karten, Spaltenerkennung, Beschriftungen
   ├─ data/builtin-decks.js mitgelieferte Decks aus decks/decks.json
   ├─ data/deck-store.js    eigene Decks in IndexedDB
   ├─ data/storage.js       Fortschritt/Einstellungen in localStorage
   ├─ data/backup.js        Sicherung als JSON
   ├─ data/drive-backup.js  automatische Sicherung in Google Drive (2.3.0)
   ├─ ui/*.js               Ansichten (Start, Einstufung, Lernen/Fertig, Import, Verwaltung)
   └─ pwa.js                Service Worker / Update-Hinweis */

import { Catalog } from './core/catalog.js';
import { loadBuiltinDecks } from './data/builtin-decks.js';
import * as deckStore from './data/deck-store.js';
import { requestPersistentStorage, saveProgress, saveSettings, onStorageProblem, LS_PROGRESS, LS_SETTINGS, LS_HISTORY } from './data/storage.js';
import { createBackup, parseBackup, backupFileName } from './data/backup.js';
import { $, showView, onBack, toast, currentView } from './ui/dom.js';
import { createStartView } from './ui/start-view.js';
import { createAssessView } from './ui/assess-view.js';
import { createLearnView } from './ui/learn-view.js';
import { createImportView } from './ui/import-view.js';
import { createManagePanel } from './ui/manage-panel.js';
import { createDriveSync, hasLearningData } from './data/drive-backup.js';
import { registerServiceWorker, getSwVersion, isStandalone } from './pwa.js';

const catalog = new Catalog();
let builtinDecks = [];

async function reloadDecks(){
  const userDecks = await deckStore.getAllUserDecks();
  userDecks.sort((a, b) => (a.importedAt || 0) - (b.importedAt || 0));
  catalog.setDecks([...builtinDecks, ...userDecks]);
}

function goHome(){
  startView.render();
  managePanel.render();
  showView('start');
}

const startView = createStartView(catalog, {
  onAssess: () => assessView.start(),
  onLearn: () => learnView.start()
});
const assessView = createAssessView(catalog, { onExit: goHome });
const learnView = createLearnView(catalog, { onExit: goHome, onRoundDone: () => drive.backupNow() });

const importView = createImportView(catalog, {
  onCancel: goHome,
  onSaved: async deck => {
    const replaced = catalog.deckById.has(deck.id);
    await deckStore.saveUserDeck(deck);
    await reloadDecks();
    goHome();
    toast('„' + deck.name + '“ ' + (replaced ? 'aktualisiert' : 'hinzugefügt') + ': ' + deck.cards.length + ' Vokabeln');
  }
});

const managePanel = createManagePanel(catalog, {
  onImportFile: (name, buffer) => importView.open(name, buffer),
  onDeleteDeck: async deck => {
    await deckStore.deleteUserDeck(deck.id);
    catalog.forgetDeckProgress(deck.id);
    await reloadDecks();
    goHome();
    toast('„' + deck.name + '“ gelöscht');
  },
  onBackupSave: async () => ({ fileName: backupFileName(), text: await backupText() }),
  onBackupLoad: applyBackupText
});

async function backupText(){
  const userDecks = await deckStore.getAllUserDecks();
  return JSON.stringify(createBackup({ progress: catalog.progress, settings: catalog.settings, userDecks, history: catalog.history.data }));
}

async function applyBackupText(text){
  const data = parseBackup(text);
  await deckStore.replaceAllUserDecks(data.userDecks);
  if (!saveProgress(data.progress) || !saveSettings(data.settings)) throw new Error('Speichern fehlgeschlagen (Speicher voll?)');
  catalog.history.replaceAll(data.history);
  catalog.reloadFromStorage();
  await reloadDecks();
  goHome();
  toast('Sicherung geladen');
}

/* ---------- Google-Drive-Sicherung (2.3.0) ---------- */
function fmtTime(ms){
  const d = new Date(ms), p = n => String(n).padStart(2, '0');
  return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '. ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function renderDrive(s){
  const el = $('driveStatus'); if (!el) return;
  let t;
  if (!s.linked) t = 'nicht verbunden';
  else if (s.decision === 'restore') t = 'In Drive liegt eine Sicherung. Auf „Aus Drive laden“ tippen, um sie zu übernehmen.';
  else if (s.decision === 'choose') t = 'In Drive liegt schon eine Sicherung. Laden (ersetzt diesen Stand) oder diesen Stand sichern (ersetzt Drive)?';
  else if (s.waitingPopup) t = 'Google-Fenster offen …';
  else if (s.busy) t = 'sichere …';
  else t = 'verbunden' + (s.lastBackupAt ? ' · zuletzt gesichert ' + fmtTime(s.lastBackupAt) : '') + (s.pending ? ' · Sicherung wartet auf Anmeldung (beim nächsten Tippen auf „Lernen“)' : '');
  if (s.lastError) t += ' · ' + s.lastError;
  el.textContent = t;
  $('btnDriveConnect').hidden = s.linked && s.tokenValid && !s.lastError;
  $('btnDriveConnect').textContent = s.linked ? 'Neu anmelden' : 'Mit Google Drive verbinden';
  $('btnDriveRestore').hidden = !s.decision;
  $('btnDriveKeep').hidden = s.decision !== 'choose';
  $('btnDriveDisconnect').hidden = !s.linked;
}
const drive = createDriveSync({
  getBackupText: backupText,
  hasLocalData: () => hasLearningData(catalog.progress, catalog.history.data),
  onChange: s => {
    renderDrive(s);
    if (s.decision){ const p = $('managePanel'); if (p) p.open = true; }
  }
});
$('btnDriveConnect').addEventListener('click', () => drive.connect());
$('btnDriveRestore').addEventListener('click', async () => {
  try { await drive.restoreFromDrive(applyBackupText); }
  catch (err) { toast('Laden aus Drive fehlgeschlagen: ' + err.message, 6000); }
});
$('btnDriveKeep').addEventListener('click', () => drive.keepLocal());
{
  let armed = false;
  $('btnDriveDisconnect').addEventListener('click', () => {
    if (!armed){ armed = true; $('btnDriveDisconnect').textContent = 'Wirklich trennen?'; setTimeout(() => { armed = false; $('btnDriveDisconnect').textContent = 'Verbindung trennen'; }, 4000); return; }
    armed = false; $('btnDriveDisconnect').textContent = 'Verbindung trennen';
    drive.disconnect();
  });
}
// Schlüssel läuft nach ~1 h ab: bei ohnehin getippten Knöpfen still erneuern
for (const id of ['btnLernen', 'btnDoneBack', 'btnEinstufen']){
  const b = $(id); if (b) b.addEventListener('click', () => drive.refreshFromGesture(), true);
}
// beim Verlassen/Wegwischen der App sichern
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') drive.backupNow(); });

// Zurück-Taste (Android/Geste) führt aus jeder Ansicht zur Übersicht
onBack(() => goHome());

/* Speicherprobleme sichtbar machen statt sie zu verschlucken. */
const PROBLEM_TEXT = {
  quota: 'Speichern fehlgeschlagen: Der Speicher ist voll. Bitte jetzt unter „Decks & Daten“ eine Sicherung speichern.',
  write: 'Speichern fehlgeschlagen. Bitte unter „Decks & Daten“ eine Sicherung speichern.',
  read: 'Gespeicherte Daten konnten nicht gelesen werden (Privatmodus?).',
  corrupt: 'Gespeicherte Daten waren beschädigt. Das Original wurde aufbewahrt; bitte ggf. eine Sicherung laden.'
};
onStorageProblem(({ kind, key }) => {
  // Historie ist nur Zusatzinformation: kein Alarm, wenn nur sie betroffen ist
  if (key === LS_HISTORY && kind !== 'corrupt') return;
  const banner = $('storageBanner');
  if (banner){ banner.textContent = PROBLEM_TEXT[kind] || PROBLEM_TEXT.write; banner.hidden = false; }
  toast(PROBLEM_TEXT[kind] || PROBLEM_TEXT.write, 8000);
});

/* Anderer Tab / anderes App-Fenster hat gespeichert → Stand übernehmen, damit
   hier nicht mit einem veralteten Stand darübergeschrieben wird. */
window.addEventListener('storage', e => {
  if (e.key !== LS_PROGRESS && e.key !== LS_SETTINGS && e.key !== LS_HISTORY && e.key !== null) return;
  catalog.reloadFromStorage();
  if (currentView() === 'start'){ startView.render(); managePanel.render(); }
});

/* Fällig-Zahlen aktuell halten: Eine installierte App bleibt auf dem Handy oft
   tagelang im Hintergrund offen. Ohne Neuberechnung zeigte die Übersicht beim
   Zurückkehren noch die alten Zahlen ("Lernen (0)", Knopf gesperrt), obwohl
   inzwischen Vokabeln fällig waren. */
function refreshStartIfVisible(){
  if (currentView() === 'start' && document.visibilityState === 'visible') startView.render();
}
document.addEventListener('visibilitychange', refreshStartIfVisible);
window.addEventListener('pageshow', refreshStartIfVisible);
setInterval(refreshStartIfVisible, 60000);

async function boot(){
  try {
    builtinDecks = await loadBuiltinDecks();
  } catch (err) {
    console.error(err);
    builtinDecks = [];
    toast('Mitgelieferte Vokabeln konnten nicht geladen werden.', 5000);
  }
  await reloadDecks();
  goHome();

  const persisted = await requestPersistentStorage();
  const idbOk = await deckStore.isPersistent();
  $('storageNote').textContent =
    'Alle Daten bleiben nur auf diesem Gerät. ' +
    (idbOk ? '' : 'Achtung: eigene Decks können hier nicht dauerhaft gespeichert werden (Privatmodus?). ') +
    (persisted ? 'Dauerhafte Speicherung ist aktiv.' : 'Tipp: Als App installiert ist der Speicher am sichersten.');
}

boot().then(() => drive.init());
registerServiceWorker().then(async () => {
  const v = await getSwVersion();
  $('versionNote').textContent = 'Version ' + (v || '–') + (isStandalone() ? ' · als App gestartet' : '');
});

// für Tests/Fehlersuche in der Konsole erreichbar
window.__vt = { catalog, reloadDecks, currentView };
