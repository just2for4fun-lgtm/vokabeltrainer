/* Deck-Modell: macht aus einer beliebigen CSV-Tabelle ein einheitliches Deck.

   Deck  = { id, name, shortName, catColumn, builtin, source, importedAt, cards[] }
   Karte = { id, group, cat, latein, formen, gebrauch, deutsch, hinweis }
           (gleiches Kartenformat wie in der bisherigen App; group = Deck-ID)

   Spalten werden über ihre Überschrift erkannt (Groß-/Kleinschreibung egal,
   einige Synonyme erlaubt). Die Kategorie-Spalte (z. B. "Lektion", "Abschnitt")
   ist standardmäßig die erste Spalte, die keiner Vokabel-Spalte zugeordnet ist.
   Pflicht sind nur Latein und Deutsch.

   Karten-IDs: "<deckId>:<Kategorie>:<lateinisches Wort ohne Makra>"
   Sie hängen bewusst NICHT an der Zeilennummer: Wird eine CSV später korrigiert
   oder um neue Wörter ergänzt und neu importiert, bleibt der Lernfortschritt
   aller unveränderten Wörter erhalten. */

import { stripMacra } from '../core/answer-check.js';

export const FIELDS = ['latein', 'formen', 'gebrauch', 'deutsch', 'hinweis'];
export const REQUIRED_FIELDS = ['latein', 'deutsch'];

export const FIELD_LABELS = {
  latein: 'Latein', formen: 'Formen', gebrauch: 'Gebrauch', deutsch: 'Deutsch', hinweis: 'Hinweis'
};

const SYNONYMS = {
  latein:   ['latein', 'lateinisch', 'latin', 'vokabel', 'wort', 'lemma'],
  formen:   ['formen', 'form', 'stammformen', 'grammatik'],
  gebrauch: ['gebrauch', 'verwendung', 'konstruktion', 'wendung'],
  deutsch:  ['deutsch', 'bedeutung', 'bedeutungen', 'ubersetzung', 'uebersetzung', 'german'],
  hinweis:  ['hinweis', 'hinweise', 'bemerkung', 'anmerkung', 'notiz', 'kommentar']
};

function headerKey(h){
  return String(h || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');
}

/* Liefert { mapping: {feld: spaltenIndex|-1}, catIndex: spaltenIndex|-1 } */
export function detectMapping(headers){
  const keys = headers.map(headerKey);
  const mapping = {};
  const used = new Set();
  for (const f of FIELDS){
    let idx = keys.findIndex((k, i) => !used.has(i) && SYNONYMS[f].includes(k));
    if (idx >= 0) used.add(idx);
    mapping[f] = idx;
  }
  const catIndex = headers.findIndex((h, i) => !used.has(i) && String(h).trim() !== '');
  return { mapping, catIndex };
}

export function slugify(s){
  const base = stripMacra(String(s || '').toLowerCase())
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return base || 'deck';
}

function idKey(s){
  return stripMacra(String(s || '').toLowerCase()).replace(/\s+/g, ' ').trim();
}

export const NO_CAT = '–';

/* Manche CSVs (Markdown-Export) enthalten maskierte Satzzeichen wie "salvē\\!".
   Für Anzeige und Antwortprüfung wird der Backslash entfernt. */
export function unescapePunct(s){
  return String(s || '').replace(/\\([!?.,;:()\[\]*_#+\-])/g, '$1');
}

/* Baut ein Deck aus geparsten CSV-Zeilen.
   opts: { id, name, shortName?, catIndex, mapping, headers, rows, builtin?, source? }
   Ergebnis: { deck, skipped } – skipped = Zeilen ohne Latein oder Deutsch */
export function buildDeck(opts){
  const { id, name, headers, rows, mapping, catIndex } = opts;
  for (const f of REQUIRED_FIELDS){
    if (mapping[f] == null || mapping[f] < 0) throw new Error('Keine Spalte für „' + FIELD_LABELS[f] + '“ zugeordnet.');
  }
  const catColumn = catIndex >= 0 ? headers[catIndex] : '';
  const cards = [];
  const seen = new Map();
  let skipped = 0;
  rows.forEach(r => {
    const raw = f => (mapping[f] >= 0 ? (r[mapping[f]] || '') : '').trim();
    const get = f => unescapePunct(raw(f));
    const latein = get('latein');
    const deutsch = get('deutsch');
    if (!latein || !deutsch){ skipped++; return; }
    const cat = (catIndex >= 0 ? (r[catIndex] || '').trim() : '') || NO_CAT;
    // ID aus dem Rohtext (mit evtl. "\!"), damit bereits gespeicherter Fortschritt gültig bleibt
    let cardId = id + ':' + cat + ':' + idKey(raw('latein'));
    const n = (seen.get(cardId) || 0) + 1;
    seen.set(cardId, n);
    if (n > 1) cardId += '#' + n;
    cards.push({
      id: cardId, group: id, cat, latein,
      formen: get('formen'), gebrauch: get('gebrauch'), deutsch, hinweis: get('hinweis')
    });
  });
  if (cards.length === 0) throw new Error('Die Datei enthält keine Zeile mit Latein und Deutsch.');
  const deck = {
    id, name: String(name || '').trim() || id,
    shortName: (opts.shortName || catColumn || name || '').trim(),
    catColumn,
    builtin: !!opts.builtin,
    source: opts.source || '',
    importedAt: Date.now(),
    cards
  };
  return { deck, skipped };
}

/* ---------- Anzeige-Hilfen ---------- */

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

export function categoriesOf(deck){
  return Array.from(new Set(deck.cards.map(c => c.cat))).sort(collator.compare);
}

function allNumeric(cats){ return cats.length > 0 && cats.every(c => /^\d+$/.test(c)); }

/* Chip-Beschriftung: bei Zahlen-Kategorien "L1" (Anfangsbuchstabe der Spalte), sonst die Kategorie selbst. */
export function catLabel(deck, cat, cats){
  cats = cats || categoriesOf(deck);
  if (allNumeric(cats) && deck.catColumn) return deck.catColumn.trim()[0].toUpperCase() + cat;
  return cat === NO_CAT ? 'alle' : cat;
}

/* Gruppen-Überschrift, z. B. "Lateinbuch · Lektion 1–36" oder "Basiswortschatz Caesar · A–V" */
export function deckHeading(deck, cats){
  cats = cats || categoriesOf(deck);
  if (cats.length === 0 || (cats.length === 1 && cats[0] === NO_CAT)) return deck.name;
  const range = cats.length === 1 ? cats[0] : cats[0] + '–' + cats[cats.length - 1];
  const prefix = allNumeric(cats) && deck.catColumn ? deck.catColumn + ' ' : '';
  return deck.name + ' · ' + prefix + range;
}

/* Herkunftszeile auf der Karte, z. B. "Lektion 3" oder "Basiswortschatz A" */
export function sourceLabel(deck, cat){
  if (cat === NO_CAT) return deck.name;
  return (deck.shortName ? deck.shortName + ' ' : '') + cat;
}
