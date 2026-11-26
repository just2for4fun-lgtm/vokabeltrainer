# Status – Vokabeltrainer 2.0 (Stand 24.11.2026)

## Ergebnis
Die App aus dem bisherigen Claude-Artifact (eine 190-KB-HTML-Datei) ist als strukturiertes,
installierbares PWA-Projekt neu aufgebaut. Es gibt keinen Build-Schritt: Der Ordner wird so,
wie er ist, statisch ausgeliefert. Anleitung zu Veröffentlichung, Installation und neuen Decks: **ANLEITUNG.md**.

```
index.html              nur Markup, verweist auf CSS/JS
manifest.json           PWA-Manifest (standalone, Icons, Farben)
service-worker.js       Offline-Cache, Update-Hinweis
styles/                 tokens.css (Farben hell/dunkel) · base.css · components.css · views.css · fonts.css
fonts/                  Inter + Space Grotesk lokal (offline, inkl. Makron-Zeichen)
icons/                  192/512/maskable/apple-touch/favicon  (tools/make-icons.py)
decks/                  die beiden Start-CSVs + decks.json (Liste der mitgelieferten Decks)
js/app.js               Einstieg, verdrahtet alles
js/pwa.js               Service-Worker-Registrierung, Update-Banner
js/core/algorithm.js    Wiederholungsalgorithmus – 1:1 aus der Spezifikation
js/core/answer-check.js Freitext-Prüfung (alte Logik + Verbesserungen)
js/core/catalog.js      App-Zustand, fällig/neu/gelernt für beliebig viele Decks
js/data/csv-parser.js   CSV lesen (; , Tab · Anführungszeichen · UTF-8/Windows-1252)
js/data/deck-model.js   CSV-Tabelle → Deck/Karten, Spaltenerkennung, Beschriftungen
js/data/builtin-decks.js  Start-Decks über denselben Import-Weg laden
js/data/deck-store.js   eigene Decks in IndexedDB
js/data/storage.js      Fortschritt/Einstellungen in localStorage (Schlüssel wie bisher)
js/data/backup.js       Sicherung als JSON
js/ui/                  start-view · assess-view · learn-view · import-view · manage-panel · dom
tests/unit/             Node-Tests (Algorithmus, Antwortprüfung, CSV/Deck)
tests/e2e/e2e.mjs       Browser-Test in echtem Chrome (puppeteer-core)
tools/serve.mjs         lokaler Testserver
```

## Was funktioniert (getestet)
**Unit-Tests: 23/23 bestanden** (`npm test`)
- Algorithmus mit den Testfällen der Spezifikation, mit exakten Zahlen:
  Wachstum 0.825 → 1.485 → 2.90 → 6.08 → 13.7 → 32.8 → 83.7 → 226 → 365 (Deckel);
  Fehler nach 50.4 T → 1 T, peak 50.4 bleibt, Erholung 2.8 → 8.68 → 29.5 → 50.4 (schneller als normal),
  Erholung endet spätestens nach 4 Treffern; Fehler unter 7 T → 0 T ohne Erholungsphase; Grenze 6.9/7 T; nie über 365.
- Antwortprüfung: alle 1.187 Vokabeln beider CSVs werden mit jeder ihrer eingetragenen Bedeutungen (L→D)
  und jeder lateinischen Variante (D→L) als richtig erkannt.
- CSV: beide Original-CSVs (1034 / 153 Vokabeln, 36 Lektionen / 20 Abschnitte A–V), Komma-CSV mit
  fremden Spaltennamen, Zeilenumbrüche in Feldern, BOM, Excel-Kodierung, fehlende Pflichtspalten.

**Browser-Test: 70/70 Prüfungen bestanden** (`npm run e2e`, Chrome 158, Handy-Viewport 390×844)
- Erster Start: beide Start-Decks über den CSV-Import-Pfad geladen, alle Kategorien aktiv, 1187 neu.
- Kategorie-Chips, „alle an/aus“, Auswahl wird gespeichert.
- Einstufungsrunde: Startintervalle 28/3/0 Tage, Zähler fällig/neu/gelernt stimmen.
- Lernrunde Karteikarte L→D und D→L, Eingabe D→L (ohne Makra eingegeben) und L→D bis zum Fertig-Bildschirm,
  „Doch anders bewerten“, Intervalle nach Richtig/Falsch im Speicher geprüft.
- CSV-Import über die Oberfläche: beide Original-CSVs und ein eigenes Komma-CSV („Kapitel/Vokabel/Bedeutung“);
  Aktualisieren unter gleichem Namen behält den Fortschritt; Löschen mit zweistufiger Bestätigung.
- Sicherung speichern (Download) und laden (Wiederherstellung).
- Persistenz über einen kompletten Browser-Neustart (Fortschritt, Einstellungen, eigene Decks in IndexedDB).
- Offline-Neustart ohne Netz: App, Start-Decks und eigene Decks verfügbar, Lernen möglich.
- Fälligkeit nach simulierten +29 Tagen („sicher bekannt“ wird fällig).
- PWA: Chrome meldet keine Installierbarkeits-Fehler, Manifest fehlerfrei, Service Worker aktiv, 37 Dateien im Cache.
  Start als App-Fenster (`--app`): `display-mode: standalone` aktiv, Daten geladen.
- Update-Ablauf: neue Service-Worker-Version → Banner „Neue Version verfügbar“ → nach Tippen läuft die neue Version.
- Dunkles Farbschema, System-Zurück-Taste führt zur Übersicht statt die App zu schließen.

## Änderungen gegenüber der alten App
- **Fehler der alten App behoben:** Dort zählte eine eingestufte Vokabel weiter als „neu“, weil die Prüfung nur
  `totalReviews === 0` abfragte und die Einstufung diesen Zähler nicht erhöht. Eingestufte Wörter wurden dadurch
  nie fällig, und „Einstufen (n)“ blieb unverändert. Jetzt gilt nur als neu, was weder eingestuft noch abgefragt wurde.
  Der Algorithmus selbst ist unverändert.
- **Karten-IDs** sind jetzt `deck:kategorie:lateinwort` statt `L-<Lektion>-<Zeilennummer>`. Damit bleibt der Fortschritt
  erhalten, wenn eine CSV später korrigiert oder ergänzt wird. Es gab keinen alten Fortschritt zu übernehmen.
- **Antwortprüfung großzügiger:** Artikel/Füllwörter am Anfang sind egal, mehrere Bedeutungen („Feld, Land“) zählen,
  1 Tippfehler bei deutschen Wörtern ab 5 Buchstaben (Anzeige „Richtig (kleiner Tippfehler)“).
  Strenger in einem Punkt: Eine Eingabe nur aus Füllwörtern („die“) zählt nicht mehr als Treffer.
- Eingabe-Modus: Die Tastatur bleibt offen, ein zweites Enter geht direkt weiter.
- Neu: Bereich „Decks & Daten“ (CSV hinzufügen, eigene Decks löschen, Sicherung speichern/laden).
- Schriften lokal statt von Google Fonts, damit die App offline gleich aussieht.

## Offen / nicht geprüft
- **Veröffentlichung auf GitHub Pages:** vorbereitet (lokales Git-Repository mit Commit), aber noch nicht hochgeladen.
  Dafür braucht es dein GitHub-Konto, siehe ANLEITUNG.md Abschnitt 1 (ca. 5 Minuten).
- **Installation auf einem echten Handy** konnte ich nicht testen, weil kein Gerät angeschlossen war. Geprüft sind
  Installierbarkeit in Chrome, der Standalone-Modus im App-Fenster und die iOS-Meta-Tags. Nach dem Veröffentlichen
  bitte einmal auf dem Handy installieren und kurz durchklicken.
- iOS-Besonderheit: Safari kann Website-Daten nach längerer Nichtnutzung löschen. Bei installierten
  Homescreen-Apps passiert das in der Regel nicht. Trotzdem gelegentlich „Sicherung speichern“ nutzen.
- Die Tippfehler-Toleranz kann selten ein ähnliches falsches Wort akzeptieren (z. B. „Mutter“/„Butter“).
  Dafür gibt es „Doch anders bewerten“. Bei Bedarf lässt sie sich in `js/core/answer-check.js` abschalten
  (`allowTypo`).
- Der Lernwortschatz (3. Quelle) fehlt noch. Er kann ohne Entwicklung per Import oder über `decks/decks.json` ergänzt werden.

## Prüfung 25.11.2026 (Version 2.0.1)
Unabhängige Code-Prüfung gegen die Spezifikation. Algorithmus ist zeichengleich mit Abschnitt 1.3 und wurde
nicht verändert. Behoben:
- Antwortprüfung: Teiltreffer in verneinten Bedeutungen zählten als richtig („wissen“ bei nescīre = „nicht wissen“,
  „wollen“ bei nōlle, „iam“ bei nōn iam). Einzelne Funktionswörter („in“, „auf“, „mit“, „sein“) zählten als Teiltreffer.
  Klammerteile sind jetzt optional („placet“ bei „(nōn) placet“). ß = ss, Makron als kombinierendes Zeichen.
- CSV-Daten „ecce\!“, „salvē\!/salvēte\!“, „avē\!“, „valē\!/valēte\!“: Backslash wurde angezeigt, und die
  Eingabe „salve“/„ave“/„vale“/„ecce“ (Deutsch→Latein) galt als falsch. Karten-IDs bleiben unverändert.
- Übersicht zeigte nach Rückkehr aus dem Hintergrund veraltete Fällig-Zahlen („Lernen (0)“ gesperrt);
  wird jetzt beim Zurückkehren und jede Minute neu berechnet.
Tests: 31/31 (`npm test`), neu `tests/unit/review-fixes.test.js`, `tests/unit/catalog.test.js`;
Simulation der Lernverläufe: `node tests/sim/simulation.mjs`.

## Version 2.1.0 (26.11.2026, Entscheidungen Frank)
- **Algorithmus:** Ein weiterer Fehler während der Erholung löscht den Erholungsvorteil nicht mehr: Intervall 1 Tag,
  Erholung bleibt aktiv, peak × 0,8 (nie unter 7 Tage). Sonst unverändert. 60 T → falsch → falsch → 4× richtig:
  1 / 1 / 2,8 / 8,68 / 29,5 / 48 Tage (vorher: 0 / 0,83 / 1,49 / 2,9 / 6,08 wie ein Neulerner).
- **Fälligkeit:** Eine Karte ist den ganzen lokalen Kalendertag ihres Fälligkeitszeitpunkts fällig (ab 0:00 Uhr),
  einheitlich für Zählung, Chips und Lernrunde (`isDueAt` in `js/core/catalog.js`), sommerzeitfest.
- **Lernrunde:** Falsche Karten kommen am Ende der Runde erneut (bis richtig, max. 2 Zusatzdurchgänge).
  Für den Algorithmus zählt nur die erste Antwort (`js/core/session.js`).
- **Antwort-Historie** je Karte (`js/data/history.js`, Schlüssel `vokabeltrainer_history_v1`): Zeit, richtig/falsch,
  Einstufung, Modus, Richtung, Wiederholung; max. 60 Einträge je Karte, ältere zusammengefasst; in der Sicherung
  (Format-Version 2, alte Sicherungen weiter ladbar). Der Algorithmus-Zustand hängt nicht davon ab.
- **Speicher:** Schreibfehler/Speicher voll werden angezeigt (Banner + Hinweis) statt verschluckt; bei vollem
  Speicher wird zuerst die Historie gekürzt; beschädigte Daten werden als `…_defekt_<zeit>` aufbewahrt statt
  überschrieben; kaputte Einzelfelder repariert; Änderungen aus einem anderen Tab/Fenster werden übernommen.
- Tests: 53/53 (`npm test`). E2E-Test angepasst, aber hier nicht ausgeführt (kein Chrome in der Prüf-Umgebung).

## Version 2.2.0 (26.11.2026, Entscheidung Frank)
- Richtig beantwortete Karten sind frühestens am nächsten Kalendertag wieder fällig (`Algo.applyAnswer`, nur `due`; interval/peak und Formeln unverändert). `startOfNextLocalDay` liegt jetzt in `algorithm.js`, `catalog.js` reicht es weiter.
- Erholungsformel bleibt (Frank: Prinzip wichtiger als 2 oder 3 Antworten).
- Test: `tests/unit/next-day.test.js`; `npm test` 56/56.
- Geplant: automatische Sicherung in Franks Google Drive (iPhone/Safari), braucht OAuth-Client-ID von Frank.
