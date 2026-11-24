/* Import-Ansicht: eine vom Nutzer gewählte CSV-Datei als neues Deck übernehmen.
   Spalten werden automatisch erkannt; Name, Einteilungs-Spalte und
   Spaltenzuordnung lassen sich vor dem Speichern anpassen. */

import { $, h, showView } from './dom.js';
import { decodeBytes, parseCSV } from '../data/csv-parser.js';
import {
  FIELDS, FIELD_LABELS, REQUIRED_FIELDS, detectMapping, buildDeck, slugify, categoriesOf
} from '../data/deck-model.js';

function nameFromFile(fileName){
  return fileName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function createImportView(catalog, { onSaved, onCancel }){
  let state = null;   // { fileName, headers, rows, mapping, catIndex }

  /* Wird von der Verwaltung mit dem Dateiinhalt aufgerufen. */
  function open(fileName, buffer){
    const text = decodeBytes(buffer);
    const { headers, rows } = parseCSV(text);
    if (headers.length === 0 || rows.length === 0){
      throw new Error('Die Datei „' + fileName + '“ enthält keine Tabellenzeilen.');
    }
    const { mapping, catIndex } = detectMapping(headers);
    state = { fileName, headers, rows, mapping, catIndex };

    $('importFileInfo').textContent = fileName + ' · ' + rows.length + ' Zeilen · Spalten: ' + headers.join(', ');
    $('importName').value = nameFromFile(fileName);

    const catSel = $('importCat');
    catSel.replaceChildren(
      ...headers.map((hd, i) => h('option', { value: String(i), text: hd || ('Spalte ' + (i + 1)) })),
      h('option', { value: '-1', text: '(keine Einteilung)' })
    );
    catSel.value = String(catIndex);

    const box = $('importMapping');
    box.replaceChildren();
    for (const f of FIELDS){
      const sel = h('select', { id: 'map-' + f, dataset: { field: f } },
        h('option', { value: '-1', text: '— keine —' }),
        ...headers.map((hd, i) => h('option', { value: String(i), text: hd || ('Spalte ' + (i + 1)) }))
      );
      sel.value = String(mapping[f]);
      sel.addEventListener('change', () => { state.mapping[f] = parseInt(sel.value, 10); update(); });
      box.append(h('span', { class: REQUIRED_FIELDS.includes(f) ? 'req' : '', text: FIELD_LABELS[f] }), sel);
    }
    // Zuordnung aufklappen, wenn etwas Wichtiges fehlt
    $('importMappingBox').open = REQUIRED_FIELDS.some(f => mapping[f] < 0);

    showView('import');
    update();
  }

  function targetId(name){
    return 'u-' + slugify(name);
  }

  /* Baut probeweise das Deck und zeigt Vorschau/Fehler an. */
  function update(){
    if (!state) return;
    const name = $('importName').value.trim();
    state.catIndex = parseInt($('importCat').value, 10);
    const msg = $('importMessage');
    const prev = $('importPreview');
    msg.replaceChildren(); prev.replaceChildren();
    let result = null;
    try {
      if (!name) throw new Error('Bitte einen Namen für das Deck eingeben.');
      result = buildDeck({
        id: targetId(name), name, headers: state.headers, rows: state.rows,
        mapping: state.mapping, catIndex: state.catIndex, source: state.fileName
      });
    } catch (err) {
      msg.append(h('div', { class: 'verdict wrong', text: err.message }));
      $('btnImportSave').disabled = true;
      return null;
    }
    const { deck, skipped } = result;
    const cats = categoriesOf(deck);
    const catText = state.catIndex < 0 ? 'ohne Einteilung'
      : cats.length + ' × „' + deck.catColumn + '“ (' + (cats.length > 1 ? cats[0] + '–' + cats[cats.length - 1] : cats[0]) + ')';
    prev.append(h('div', { text: deck.cards.length + ' Vokabeln · ' + catText + (skipped ? ' · ' + skipped + ' Zeilen ohne Latein/Deutsch übersprungen' : '') }));
    deck.cards.slice(0, 2).forEach(c => prev.append(
      h('div', { class: 'sample' }, h('b', { text: c.latein }), c.formen ? ' · ' + c.formen : '', ' — ', c.deutsch)
    ));
    const existing = catalog.deckById.get(deck.id);
    if (existing){
      msg.append(h('div', { class: 'verdict info',
        text: 'Ein Deck „' + existing.name + '“ gibt es schon. Es wird durch diese Datei ersetzt; der Lernfortschritt unveränderter Wörter bleibt erhalten.' }));
    }
    $('btnImportSave').disabled = false;
    return result;
  }

  $('importName').addEventListener('input', update);
  $('importCat').addEventListener('change', update);
  $('btnImportCancel').addEventListener('click', () => { state = null; onCancel(); });
  $('btnImportSave').addEventListener('click', async () => {
    const result = update();
    if (!result) return;
    $('btnImportSave').disabled = true;
    try {
      await onSaved(result.deck);
      state = null;
    } catch (err) {
      $('importMessage').replaceChildren(h('div', { class: 'verdict wrong', text: 'Speichern fehlgeschlagen: ' + err.message }));
      $('btnImportSave').disabled = false;
    }
  });

  return { open };
}
