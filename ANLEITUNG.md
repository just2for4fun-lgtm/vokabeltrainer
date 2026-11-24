# Vokabeltrainer – Anleitung

## 1. Einmalig: App auf GitHub Pages veröffentlichen (kostenlos)

Die App braucht eine HTTPS-Adresse, damit sie sich auf dem Handy als App installieren lässt.
Der Projektordner ist bereits ein fertiges Git-Repository (Branch `main`).

1. Auf <https://github.com> ein Konto anlegen bzw. einloggen.
2. Rechts oben **+ → New repository**: Name z. B. `vokabeltrainer`, **Public**, *ohne* README → **Create repository**.
3. Im Projektordner ein Terminal öffnen und ausführen (`DEINNAME` ersetzen):
   ```
   git remote add origin https://github.com/DEINNAME/vokabeltrainer.git
   git push -u origin main
   ```
   (Beim ersten Mal öffnet sich ein Anmeldefenster von GitHub.)
4. Auf GitHub im Repository: **Settings → Pages → Build and deployment → Source: „Deploy from a branch“**,
   Branch **main**, Ordner **/ (root)** → **Save**.
5. Nach ca. 1 Minute ist die App erreichbar unter `https://DEINNAME.github.io/vokabeltrainer/`.

Hinweis: Das Repository ist öffentlich (nicht verlinkt, aber auffindbar). Es enthält nur App-Code und
Vokabellisten – dein Lernfortschritt liegt ausschließlich auf deinem Gerät.

## 2. Auf dem Handy installieren

- **Android (Chrome):** Adresse öffnen → Menü ⋮ → **„App installieren“** bzw. „Zum Startbildschirm hinzufügen“.
- **iPhone (Safari):** Adresse öffnen → Teilen-Symbol → **„Zum Home-Bildschirm“**.

Danach startet die App vom Homescreen ohne Browserleiste, funktioniert komplett offline und
behält Fortschritt/Decks dauerhaft. Wichtig: Fortschritt im Browser-Tab und in der installierten
App sind auf dem iPhone getrennte Speicher – am besten nur die installierte App benutzen.

## 3. Neue Vokabel-Decks hinzufügen (z. B. Lernwortschatz)

### Weg A – direkt in der App (am einfachsten, nur dieses Gerät)
1. CSV-Datei aufs Handy bringen (z. B. aus Google Drive herunterladen).
2. In der App ganz unten **„Decks & Daten“ → „CSV-Datei hinzufügen“** → Datei wählen.
3. Name prüfen, ggf. Spalten zuordnen → **Hinzufügen**. Fertig – das Deck erscheint als neue Gruppe.

Eine korrigierte/erweiterte Fassung später einfach **mit demselben Namen** erneut hinzufügen:
das Deck wird ersetzt, der Lernfortschritt aller unveränderten Wörter bleibt erhalten.

### Weg B – fest mitliefern (auf allen Geräten automatisch)
1. CSV-Datei in den Ordner `decks/` legen.
2. In `decks/decks.json` einen Eintrag ergänzen, z. B.:
   ```json
   { "id": "lernwortschatz", "file": "Lernwortschatz.csv", "name": "Lernwortschatz",
     "shortName": "Lernwortschatz", "categoryColumn": "Abschnitt" }
   ```
3. `git add . && git commit -m "Lernwortschatz" && git push` – beim nächsten Öffnen der App ist das Deck da.

### Format der CSV-Datei
- Erste Zeile = Spaltenüberschriften. Trennzeichen `;` oder `,` (wird erkannt). UTF-8 oder Excel-„CSV“.
- **Pflicht:** eine Spalte `Latein` und eine Spalte `Deutsch`.
- **Optional:** `Formen`, `Gebrauch`, `Hinweis`.
- **Einteilung:** eine weitere Spalte, z. B. `Lektion`, `Abschnitt`, `Kapitel` – daraus werden die Chips.
  Reine Zahlen ergeben Chips wie „L1, L2…“ (Anfangsbuchstabe der Spalte), Buchstaben bleiben „A, B…“.
- Andere Spaltennamen sind erlaubt (z. B. `Vokabel`, `Bedeutung`, `Stammformen`) oder lassen sich beim Import zuordnen.

Beispiel:
```
"Abschnitt";"Latein";"Formen";"Gebrauch";"Deutsch";"Hinweis"
"1";"porta";"portae f";"";"die Tür, das Tor";""
```

## 4. Sicherung / Gerätewechsel
„Decks & Daten“ → **Sicherung speichern** erzeugt eine JSON-Datei (Fortschritt, Einstellungen, eigene Decks).
Auf dem neuen Gerät: **Sicherung laden** → Datei wählen → nochmals tippen zum Bestätigen.

## 5. Für spätere Entwicklung
- Lokal starten: `node tools/serve.mjs` → <http://localhost:8080/>
- Tests: `npm test` (Logik) und `npm install` + `npm run e2e` (Browser-Test, Server muss laufen).
- **Nach jeder Änderung an App-Dateien** in `service-worker.js` die `VERSION` erhöhen, sonst sehen
  installierte Geräte die Änderung nicht. Die App zeigt dann „Neue Version verfügbar – Jetzt neu laden“.
- Neue JS/CSS-Dateien zusätzlich in die Liste `APP_FILES` in `service-worker.js` eintragen.
- Icons neu erzeugen: `python tools/make-icons.py`.
