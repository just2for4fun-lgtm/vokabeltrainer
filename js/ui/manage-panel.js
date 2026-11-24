/* Bereich "Decks & Daten" auf der Startseite:
   Deck-Liste (eigene Decks löschbar), CSV hinzufügen, Sicherung speichern/laden. */

import { $, h, toast, offerFile, readFileInput } from './dom.js';

export function createManagePanel(catalog, { onImportFile, onDeleteDeck, onBackupSave, onBackupLoad }){

  /* Zweistufige Bestätigung direkt am Button (keine Browser-Dialoge). */
  function confirmButton(btn, label, confirmLabel, action){
    let armed = false, timer = null;
    btn.textContent = label;
    btn.addEventListener('click', async () => {
      if (!armed){
        armed = true; btn.textContent = confirmLabel;
        timer = setTimeout(() => { armed = false; btn.textContent = label; }, 4000);
        return;
      }
      clearTimeout(timer); armed = false; btn.textContent = label;
      await action();
    });
    return btn;
  }

  function render(){
    const list = $('deckList');
    list.replaceChildren();
    for (const d of catalog.decks){
      const right = d.builtin
        ? h('span', { class: 'tag', text: 'mitgeliefert' })
        : confirmButton(h('button', { type: 'button', class: 'linklike del' }), 'Löschen', 'Wirklich löschen?', () => onDeleteDeck(d));
      list.append(h('li', { dataset: { deck: d.id } },
        h('div', { class: 'info' },
          h('b', { text: d.name }),
          h('small', { text: d.cards.length + ' Vokabeln' + (d.source ? ' · ' + d.source : '') })
        ),
        right
      ));
    }
  }

  $('btnImportCsv').addEventListener('click', async () => {
    const file = await readFileInput($('fileCsv'));
    if (!file) return;
    try { onImportFile(file.name, file.buffer); }
    catch (err) { toast(err.message, 5000); }
  });

  $('btnBackupSave').addEventListener('click', async () => {
    try {
      const { fileName, text } = await onBackupSave();
      await offerFile(fileName, text);
    } catch (err) { toast('Sicherung fehlgeschlagen: ' + err.message, 5000); }
  });

  let pendingBackup = null;
  const loadBtn = $('btnBackupLoad');
  function resetBackup(){ pendingBackup = null; loadBtn.textContent = 'Sicherung laden'; $('backupHint').hidden = true; }
  loadBtn.addEventListener('click', async () => {
    if (pendingBackup){
      const text = pendingBackup; resetBackup();
      try { await onBackupLoad(text); }
      catch (err) { toast(err.message, 5000); }
      return;
    }
    const file = await readFileInput($('fileBackup'));
    if (!file) return;
    pendingBackup = new TextDecoder().decode(file.buffer);
    loadBtn.textContent = 'Ersetzt alles – bestätigen';
    $('backupHint').hidden = false;
    setTimeout(() => { if (pendingBackup) resetBackup(); }, 10000);
  });

  return { render };
}
