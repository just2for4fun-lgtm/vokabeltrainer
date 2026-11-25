/* Freitext-Antwortprüfung (Eingabe-Modus).

   Grundlage ist die bisherige Logik (Spezifikation 1.4): Makron-tolerant,
   Mehrfachbedeutungen werden zerlegt, ein ganzes Wort als Teiltreffer zählt.
   Bewusst großzügig – im UI gibt es zusätzlich "Doch anders bewerten".

   Ergänzungen gegenüber der alten Version (alle nur zusätzlich großzügiger,
   bis auf Punkt 1):
   1. Eine Eingabe, die nur aus Füllwörtern besteht ("die", "sich", "etw."),
      zählt nicht mehr als Teiltreffer (vorher war "die" bei "die Ruhe" richtig).
   2. Artikel/Füllwörter am Anfang werden beim Vergleich ignoriert
      ("der Esel" passt jetzt auch auf "Esel" und umgekehrt).
   3. Mehrere Bedeutungen in einer Eingabe ("Feld, Land") sind richtig,
      wenn jede einzelne davon richtig ist.
   4. Richtung Latein→Deutsch: ein einzelner Tippfehler (Buchstabe falsch,
      fehlt, zu viel oder vertauscht) wird bei Wörtern ab 5 Buchstaben toleriert.
      Für Deutsch→Latein absichtlich NICHT, weil dort ein Buchstabe oft die
      grammatische Form ändert (amicus/amica).

   Korrekturen aus der Prüfung vom 25.11.2026:
   5. Teiltreffer, die die Bedeutung umkehren, zählen nicht mehr: "wissen" bei
      "nicht wissen" (nescire), "wollen" bei "nicht wollen" (nolle), "iam" bei
      "non iam". Exakte Treffer sind davon nicht betroffen.
   6. Allein eingegebene Funktionswörter (Präpositionen, "und", "sein", "haben" …)
      zählen nicht als Teiltreffer ("in" bei "in der Ferne", "sein" bei
      "still sein"). Ist das Funktionswort selbst die Bedeutung ("in" bei
      in = "in, an, auf"), bleibt es ein exakter Treffer.
   7. Klammer-Inhalte sind optional: "placet" passt auf "(nōn) placet",
      "sondern" auf "(„nicht ...“) sondern".
   8. Normalisierung: Makron/Breve auch als kombinierendes Zeichen (zerlegte
      Unicode-Eingabe), ß = ss, Backslash (aus "\!" in den CSVs) wird ignoriert. */

export function stripMacra(s){
  return s.replace(/[āĀ]/g,'a').replace(/[ēĒ]/g,'e').replace(/[īĪ]/g,'i')
          .replace(/[ōŌ]/g,'o').replace(/[ūŪ]/g,'u').replace(/[ȳȲ]/g,'y');
}

export function normalize(s){
  const t = String(s||'').normalize('NFD').replace(/[\u0304\u0306]/g,'').normalize('NFC');
  return stripMacra(t.toLowerCase())
    .replace(/ß/g,'ss')
    .replace(/[.,;:!?()„“”"'\[\]\\]/g,' ')
    .replace(/\s+/g,' ')
    .trim();
}

/* Zerlegt ein Bedeutungsfeld ("1. Tag 2. Termin", "Inneres: Geist, Herz, Mut") in Einzel-Kandidaten */
export function splitAlternatives(text){
  if (!text) return [];
  let parts = text.split(/\d+\.\s*/).map(s=>s.trim()).filter(Boolean);
  if (parts.length === 0) parts = [text];
  const out = new Set();
  parts.forEach(p => {
    out.add(p);
    const afterColon = p.split(':').pop();
    afterColon.split(/[,;]/).forEach(x => { const t=x.trim(); if (t) out.add(t); });
    p.split(/[,;]/).forEach(x => { const t=x.trim(); if (t) out.add(t); });
  });
  return Array.from(out);
}

export function splitLatinAlternatives(text){
  if (!text) return [];
  return text.split(/\s*\/\s*/).map(s=>s.trim()).filter(Boolean);
}

/* Füllwörter, die allein keine Bedeutung tragen (nach normalize(), also ohne Punkte). */
const FILLERS = new Set([
  'der','die','das','den','dem','des',
  'ein','eine','einen','einem','einer','eines',
  'sich','etw','etwas','jmd','jmdn','jmdm','jmds','jemand','jemanden','jemandem','jemandes',
  'zu','um'
]);

/* Funktionswörter: allein eingegeben kein Teiltreffer (aber exakte Treffer bleiben).
   Nur für die "nur Füllwörter"-Prüfung, NICHT für das Entfernen am Wortanfang
   (sonst würde z. B. "wissen" auf "nicht wissen" passen). */
const FUNCTION_WORDS = new Set([...FILLERS,
  'in','im','ins','an','am','ans','auf','aus','bei','beim','mit','nach','von','vom','vor',
  'über','unter','fur','für','gegen','durch','ohne','hinter','neben','zwischen','bis','seit',
  'und','oder','aber','als','wie','so','auch','noch','schon','sehr','mehr','nur','dass','ob','wenn',
  'nicht','kein','keine','sein','haben','werden','es','man',
  'non'   // lateinisch: "non" allein ist kein Teiltreffer für "non iam"
]);

/* Verneinungen (deutsch und lateinisch, nach normalize()). */
const NEGATIONS = new Set([
  'nicht','nichts','kein','keine','keinen','keinem','keiner','keines','nie','niemals','niemand','weder',
  'non','ne','nec','neque','haud','nemo','nihil','numquam','nullus'
]);
function hasNegation(norm){ return norm.split(' ').some(w => NEGATIONS.has(w)); }

function isOnlyFillers(norm){
  return norm.split(' ').every(w => FUNCTION_WORDS.has(w));
}

function stripLeadingFillers(norm){
  const words = norm.split(' ');
  while (words.length > 1 && FILLERS.has(words[0])) words.shift();
  return words.join(' ');
}

function escapeRegExp(s){ return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'); }

/* Damerau-Levenshtein-Distanz (optimal string alignment), mit frühem Abbruch. */
export function editDistance(a, b, max = 2){
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d = [];
  for (let i = 0; i <= a.length; i++){ d[i] = [i]; }
  for (let j = 1; j <= b.length; j++){ d[0][j] = j; }
  for (let i = 1; i <= a.length; i++){
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++){
      const cost = a[i-1] === b[j-1] ? 0 : 1;
      let v = Math.min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + cost);
      if (i > 1 && j > 1 && a[i-1] === b[j-2] && a[i-2] === b[j-1]) v = Math.min(v, d[i-2][j-2] + 1);
      d[i][j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

/* Klammer-Inhalt ist optional: zusätzlich die Fassung ohne Klammerteil. */
function withoutParens(list){
  const out = [];
  for (const c of list){
    out.push(c);
    if (/\(/.test(c)){ const v = c.replace(/\([^)]*\)/g, ' ').trim(); if (v) out.push(v); }
  }
  return out;
}

function candidatesFor(card, direction){
  if (direction === 'l2d') return withoutParens([card.deutsch, ...splitAlternatives(card.deutsch)]);
  let c = splitLatinAlternatives(card.latein);
  if (card.formen) c = c.concat(splitLatinAlternatives(card.formen.split(',')[0]));
  return withoutParens(c);
}

/* Prüft einen einzelnen (normalisierten) Antwortteil gegen die Kandidaten.
   Ergebnis: 'exact' | 'typo' | null */
function matchPart(userNorm, candNorms, allowTypo){
  if (!userNorm) return null;
  const fillerOnly = isOnlyFillers(userNorm);
  const userCore = stripLeadingFillers(userNorm);
  const userNeg = hasNegation(userNorm);
  // Teiltreffer in einer verneinten Bedeutung ohne eigene Verneinung = Gegenteil
  const partialOk = cn => userNeg || !hasNegation(cn);
  for (const cn of candNorms){
    if (cn === userNorm) return 'exact';
    if (!fillerOnly && partialOk(cn)){
      const re = new RegExp('(^|\\s)'+escapeRegExp(userNorm)+'(\\s|$)');
      if (re.test(cn)) return 'exact';
      if (stripLeadingFillers(cn) === userCore) return 'exact';
    }
  }
  if (allowTypo && !fillerOnly && userCore.replace(/\s/g,'').length >= 5){
    for (const cn of candNorms){
      if (!partialOk(cn)) continue;
      const cc = stripLeadingFillers(cn);
      if (cc.length >= 5 && editDistance(cc, userCore, 1) <= 1) return 'typo';
      // Tippfehler in einem einzelnen Wort innerhalb einer längeren Bedeutung
      if (!userCore.includes(' ')){
        for (const w of cc.split(' ')){
          if (w.length >= 5 && !FILLERS.has(w) && editDistance(w, userCore, 1) <= 1) return 'typo';
        }
      }
    }
  }
  return null;
}

/* Ausführliches Ergebnis: { correct, typo } */
export function evaluateAnswer(card, direction, userInput){
  const userNorm = normalize(userInput);
  if (!userNorm) return { correct: false, typo: false };
  const candNorms = candidatesFor(card, direction).map(normalize).filter(Boolean);
  const allowTypo = direction === 'l2d';

  // 1) ganze Eingabe als eine Antwort
  const whole = matchPart(userNorm, candNorms, allowTypo);
  if (whole) return { correct: true, typo: whole === 'typo' };

  // 2) mehrere Bedeutungen in einer Eingabe: jede muss stimmen
  const parts = String(userInput).split(/[,;\/]/).map(normalize).filter(Boolean);
  if (parts.length > 1){
    const results = parts.map(p => matchPart(p, candNorms, allowTypo));
    if (results.every(Boolean)) return { correct: true, typo: results.includes('typo') };
  }
  return { correct: false, typo: false };
}

/* Kompatible Signatur der alten App: liefert nur true/false. */
export function checkAnswer(card, direction, userInput){
  return evaluateAnswer(card, direction, userInput).correct;
}
