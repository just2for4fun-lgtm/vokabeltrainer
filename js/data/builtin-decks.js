/* Mitgelieferte Start-Decks.
   Liste in decks/decks.json; jede dort eingetragene CSV wird beim Start über
   denselben Import-Weg (csv-parser + deck-model) geladen wie eine vom Nutzer
   gewählte Datei. Der Service Worker hält die Dateien offline vor. */

import { decodeBytes, parseCSV } from './csv-parser.js';
import { detectMapping, buildDeck } from './deck-model.js';

export async function loadBuiltinDecks(baseUrl = 'decks/'){
  const res = await fetch(baseUrl + 'decks.json');
  if (!res.ok) throw new Error('decks.json nicht ladbar (' + res.status + ')');
  const list = await res.json();
  const decks = [];
  for (const entry of list){
    try {
      const r = await fetch(baseUrl + entry.file);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const text = decodeBytes(await r.arrayBuffer());
      const { headers, rows } = parseCSV(text);
      const { mapping, catIndex } = detectMapping(headers);
      // Einteilungs-Spalte aus decks.json, sonst automatisch erkannt
      const ci = entry.categoryColumn && headers.includes(entry.categoryColumn)
        ? headers.indexOf(entry.categoryColumn) : catIndex;
      const { deck } = buildDeck({
        id: entry.id, name: entry.name, shortName: entry.shortName,
        headers, rows, mapping, catIndex: ci, builtin: true, source: entry.file
      });
      decks.push(deck);
    } catch (err) {
      console.error('[builtin-decks] ' + entry.file + ' übersprungen:', err);
    }
  }
  return decks;
}
