/* Generischer CSV-Parser (ohne Abhängigkeiten).
   - Trennzeichen wird automatisch erkannt: ; , oder Tab
   - Felder dürfen in "..." stehen, "" innerhalb steht für ein Anführungszeichen,
     Zeilenumbrüche in Anführungszeichen bleiben erhalten
   - BOM am Dateianfang wird entfernt, leere Zeilen werden übersprungen
   - Kodierung: UTF-8; falls die Datei kein gültiges UTF-8 ist (typisch für
     "CSV (Trennzeichen-getrennt)" aus Excel unter Windows), wird Windows-1252
     angenommen, damit Umlaute trotzdem stimmen. */

export function decodeBytes(buffer){
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch (e) {
    return new TextDecoder('windows-1252').decode(buffer);
  }
}

export function detectDelimiter(text){
  const firstLine = [];
  let inQuotes = false;
  for (let i = 0; i < text.length && i < 5000; i++){
    const ch = text[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === '\n' || ch === '\r')) break;
    else if (!inQuotes) firstLine.push(ch);
  }
  const line = firstLine.join('');
  const counts = { ';': 0, ',': 0, '\t': 0 };
  for (const ch of line) if (ch in counts) counts[ch]++;
  let best = ';';
  for (const d of [';', '\t', ',']) if (counts[d] > counts[best]) best = d;
  return best;
}

export function parseCSV(text, delimiter){
  text = String(text || '').replace(/^﻿/, '');
  const delim = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const n = text.length;

  const endField = () => { row.push(field); field = ''; };
  const endRow = () => {
    endField();
    if (row.some(f => f.trim() !== '')) rows.push(row);
    row = [];
  };

  while (i < n){
    const ch = text[i];
    if (inQuotes){
      if (ch === '"'){
        if (text[i+1] === '"'){ field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += ch; i++; continue;
    }
    if (ch === '"' && field.trim() === ''){ field = ''; inQuotes = true; i++; continue; }
    if (ch === delim){ endField(); i++; continue; }
    if (ch === '\r'){ endRow(); i += (text[i+1] === '\n') ? 2 : 1; continue; }
    if (ch === '\n'){ endRow(); i++; continue; }
    field += ch; i++;
  }
  if (field !== '' || row.length) endRow();

  const headers = (rows.shift() || []).map(h => h.trim());
  // alle Zeilen auf Spaltenzahl der Kopfzeile bringen
  const data = rows.map(r => {
    const out = r.slice(0, headers.length).map(f => f.trim());
    while (out.length < headers.length) out.push('');
    return out;
  });
  return { headers, rows: data, delimiter: delim };
}
