# Plan: Dokument-Editor, KI-Seitenleiste, Performance

Stand: 9. Dezember 2026, nach Version 1.4.0. Grundlage: offizielle TI-Nspire CX CAS Student Software,
der aktuelle Code und Messungen an den Beispieldokumenten.

---

## 1. Dokumente wie in der offiziellen Software

### Was die offizielle Software hat

| Bereich | Offizielle Software | Bei uns heute |
|---|---|---|
| Linke Leiste „Documents Toolbox“ | 5 Reiter: Dokument-Werkzeuge, Seitensortierer, TI-SmartView, Hilfsmittel (Vorlagen, Symbole, Katalog), Content Explorer | Dateibaum; Seitensortierer als eigene Ansicht |
| Seitensortierer | Problem-Baum mit großen Seiten-Vorschaubildern, Nummer unten rechts | Liste mit App-Symbol und Textauszug, keine echte Vorschau |
| Seitenansicht | Seite in Rechnergröße (320×240), Kopfzeile mit Reiter „1.1“, Dokumentname, RAD, Akku | keine |
| „Insert“-Menü | Problem, Seite (⌘I), Calculator, Graphs, Geometry, Lists & Spreadsheet, Data & Statistics, Notes, Vernier DataQuest, Widget, Image, Program Editor, Script Editor, Python | „+ Problem“ im Sortierer |
| Bearbeiten | jede App voll bedienbar, CAS rechnet am Computer | nur Seiten verschieben, entfernen, Probleme anlegen |
| Seitenlayouts | geteilte Seiten (2–4 Apps pro Seite) | – |
| Leiste unten | Seitengröße Handheld/Computer, Seite 1.1, Einstellungen, RAD, Zoom | – |
| TI-SmartView | Rechner-Abbild am Computer | **„Rechner steuern“ mit dem echten Rechner** (haben wir schon, sogar besser) |
| Content Explorer | Dateien am Computer und Rechner | **Datei-Manager** (haben wir schon) |

### Was wir übernehmen und was nicht

Die offizielle Software bringt das ganze Rechenwerk (CAS, Graphen zeichnen, Geometrie) mit. Das können
und sollen wir nicht nachbauen. Unser Vorteil ist der **angeschlossene echte Rechner**: Er rechnet, wir
bearbeiten Inhalt und zeigen ihn an. Für alles, was gerechnet werden muss, gibt es den Knopf
**„Am Rechner öffnen“**: Dokument hinüberschicken, in „Rechner steuern“ öffnen, live bedienen.

**Übernehmen (in dieser Reihenfolge):**

1. **Dokumentansicht** mit dem Aufbau aus der offiziellen Software
   - Links: Problem-Baum mit echten Vorschaubildern statt Textzeilen (ersetzt den Seitensortierer,
     Ziehen und Ordnen bleibt wie heute).
   - Mitte: die gewählte Seite in Rechnergröße mit Kopfzeile (Reiter „1.1“, Name, RAD), ◀ ▶ zum Blättern.
   - Leiste unten: Seite x.y, Zoom, Handheld/Computer-Größe.
2. **Seiten anzeigen** (nur lesen), je nach Seitentyp:
   - Notes: formatierter Text inkl. Mathe-Felder als Formeltext
   - Python / Program Editor / Script: Quelltext mit Hervorhebung
   - Calculator: Verlauf aus Eingaben und Ergebnissen, so wie er gespeichert ist
   - Lists & Spreadsheet: Tabelle
   - Graphs / Geometry / Data & Statistics: Liste der Funktionen bzw. Objekte, dazu „Am Rechner öffnen“
   - Bilder: das eingebettete Bild
   - Geteilte Seiten: Layout nachbilden, jede Hälfte wie oben
3. **„Einfügen“-Menü** wie im Screenshot, zuerst für die Typen, die wir sicher schreiben können:
   Problem, Seite, Notes, Python, Program Editor, Calculator (leer), Lists & Spreadsheet, Bild.
   Graphs, Geometry, Data & Statistics, Vernier, Widget werden als **leere Seite** angelegt – der Rechner
   füllt sie beim Öffnen. So ist das Menü vollständig, ohne dass wir falsche Dateien erzeugen.
4. **Bearbeiten** der Seiten aus Punkt 3: Notes-Text, Python-/Programm-Code, Tabellenwerte, Bild tauschen.
   Speichern wie heute mit Sicherung und Rückgängig.
5. **Hilfsmittel-Reiter**: Vorlagen und Symbole (√, ∫, Σ, Matrix …) zum Einfügen in Notes und in
   „Formel an den Rechner senden“.
6. Später: Seitenlayouts ändern, Variablen eines Problems anzeigen, PDF-Export eines Dokuments.

**Nicht übernehmen:** CAS-Rechnen am Computer, Graphen live zeichnen, Geometrie-Konstruktionen,
Vernier DataQuest, Lehrer-Werkzeuge. Dafür ist der Rechner da.

### Wie wir das technisch sicher machen

- Das Lesen und Schreiben von .tns funktioniert schon (`electron/tns.js`). Neu sind **Bausteine pro
  Seitentyp** (`electron/seiten/notes.js`, `python.js`, …), die XML lesen und erzeugen.
- Das XML-Format ist nicht dokumentiert. Darum legen wir mit der offiziellen Software für jeden Seitentyp
  **Referenzdokumente** an (leer, mit Inhalt, geteilt) und prüfen in Tests, dass unsere Dateien
  Zeichen für Zeichen dieselbe Struktur haben.
- Jede neue oder geänderte Datei wird vor dem Speichern wieder eingelesen (wie heute beim Sortieren) und
  einmal am echten Rechner geöffnet, bevor ein Seitentyp freigeschaltet wird.

---

## 2. KI-Seitenleiste (Claude, ChatGPT, Gemini)

### Ziel

Rechts eine ein- und ausklappbare Leiste wie in einer Programmier-Umgebung. Man zieht Dateien hinein
(PDF, Fotos von Arbeitsblättern, Word, .tns), schreibt was man will („Fasse Kapitel 3 als Notes
zusammen“, „Schreib ein Python-Programm für die Mitternachtsformel“), und die App legt das Ergebnis als
**fertiges .tns-Dokument** ab – am Computer und auf Wunsch direkt auf dem Rechner.

### Anmelden mit dem eigenen Konto: was die Anbieter erlauben

Das ist der wichtigste Punkt, weil es nicht bei allen Anbietern geht:

| Anbieter | Mit Abo anmelden (Pro/Plus) | Mit API-Schlüssel |
|---|---|---|
| **Claude** | **Nicht erlaubt.** Anthropic verbietet seit Februar 2026 ausdrücklich, dass fremde Apps eine Claude.ai-Anmeldung anbieten oder über Free/Pro/Max-Abos laufen. | Ja |
| **ChatGPT** | **Möglich, aber nur auf Antrag.** „Sign in with ChatGPT“ gibt es seit Herbst 2026; Plus/Pro-Nutzer können damit ihr Kontingent in Partner-Apps verwenden. OpenAI muss die App erst freischalten. | Ja |
| **Gemini** | **Kein offizieller Weg.** Google-Anmeldung geht, aber nicht mit dem Gemini-Abo als Kontingent. | Ja |

### Vorgeschlagener Weg

1. **Start mit API-Schlüsseln für alle drei** (eigener Schlüssel pro Anbieter, einmal einfügen).
   - Funktioniert sofort, offiziell erlaubt, die App bekommt das Ergebnis direkt und kann daraus .tns bauen.
   - Kosten pro Zusammenfassung meist im Cent-Bereich; Gemini hat ein kostenloses Kontingent.
   - Schlüssel werden mit `safeStorage` im Schlüsselbund (Mac) bzw. DPAPI (Windows) verschlüsselt,
     nie im Klartext und nie im Renderer.
   - Eine Anleitung „Schlüssel in 2 Minuten holen“ pro Anbieter direkt in der Leiste.
2. **„Sign in with ChatGPT“ beantragen.** Sobald OpenAI freischaltet, kommt der Knopf „Mit ChatGPT
   anmelden“ dazu, und Plus-Nutzer brauchen keinen Schlüssel mehr.
3. **Zusätzlich „Webseite“-Modus** für Leute ohne Schlüssel: Die offizielle Seite (claude.ai,
   chatgpt.com, gemini.google.com) läuft in der Leiste, man meldet sich dort ganz normal an. Die App
   kann das Ergebnis dann nicht selbst lesen; der Nutzer kopiert die Antwort und klickt
   „Als Notes-Seite übernehmen“. Bekannter Haken: Google blockiert die Anmeldung in eingebetteten
   Fenstern oft, für Gemini öffnet sich dann der normale Browser.

### Funktionen der Leiste

- **Hochladen:** Ziehen aus Finder/Explorer oder aus unserer Dateiliste. PDF und Bilder gehen direkt an
  das Modell; .tns liest die App selbst aus (Text, Code, Tabellen) und schickt nur den Text.
- **Schnellaktionen:** Zusammenfassung als Notes · Formelsammlung · Übungsaufgaben mit Lösungen ·
  Python-Programm · TI-Basic-Programm · Dokument erklären.
- **Ergebnis:** Das Modell liefert **festes JSON** (`{ problems: [{ name, pages: [{ type: "notes", text }] }] }`),
  nie rohes XML. Unsere Seiten-Bausteine aus Teil 1 bauen daraus die Datei. Vorschau in der
  Dokumentansicht, dann „Speichern“ und „Auf den Rechner“.
- **Rechner-Grenzen beachten:** Notes-Seiten kurz halten (Bildschirm 320×240), Python nur mit den
  Modulen, die der CX II hat (`ti_plotlib`, `ti_system` …), Dateigröße begrenzen.
- **Verlauf** pro Gespräch lokal gespeichert, löschbar.
- **Datenschutz-Hinweis** beim ersten Hochladen: Inhalte gehen an den gewählten Anbieter.

### Abhängigkeit

Die KI-Leiste braucht die Seiten-Bausteine aus Teil 1 (mindestens Notes und Python), sonst kann sie keine
.tns erzeugen. Reihenfolge darum: Teil 1, Schritte 1–3, dann die Leiste.

---

## 3. Performance

### Gemessen

| Was | Ergebnis | Bewertung |
|---|---|---|
| Rechnerbild umrechnen (RGB565 → Farbe), 320×240 | 0,13 ms pro Bild, mit Nachschlagetabelle 0,04 ms | kein Engpass |
| .tns öffnen, „Getting Started“ (46 Seiten) | 31 ms | ok, aber im Hauptprozess |
| .tns sichern, 46 Seiten | 36 ms, blockiert den Hauptprozess | wird mit Vorschaubildern und KI-Dokumenten mehr |
| Bildschirm des Rechners | Abfrage alle 60 ms aktiv / 500 ms ruhig | Verzögerung kommt von USB, nicht vom Zeichnen |

### Gefunden im Code

- **Dateiliste und Baum** werden bei jedem Neuladen komplett neu aufgebaut (`renderList`, `renderTree`
  mit `S.tree.clear()`), auch wenn sich nur eine Datei geändert hat.
- **Synchrone Dateizugriffe** im Hauptprozess (`existsSync` in Schleifen, `renameSync`, `copyFileSync`
  beim Verschieben); bei großen Dateien oder Netzlaufwerken friert dann das ganze Fenster.
- **.tns packen** mit `deflateRawSync` Stufe 9 im Hauptprozess.
- **Unschärfe-Effekte** (`backdrop-filter`) an 6 Stellen plus Fenster-Vibrancy kosten auf älteren
  Windows-Rechnern beim Scrollen sichtbar Grafikleistung.

### Maßnahmen

1. **Messen zuerst:** `npm run perf` mit festen Zahlen: Start bis erstes Bild, Ordner mit 1000 Dateien,
   .tns mit 50 Seiten öffnen/sichern, Bilder pro Sekunde beim Steuern. Ziele: Start < 1 s,
   1000 Dateien < 50 ms, kein Ruckler > 16 ms beim Scrollen, Rechnerbild ≥ 20 Bilder/s bei Tastendruck.
2. **Nur ändern, was sich ändert:** Zeilen per Pfad wiederverwenden statt alles neu bauen; ab ~300 Einträgen
   nur sichtbare Zeilen zeichnen; Baum nicht bei jedem Laden verwerfen.
3. **Schwere Arbeit raus aus dem Hauptprozess:** .tns lesen/schreiben, Vorschaubilder und
   KI-Antworten in einem `worker_thread`; Dateizugriffe asynchron.
4. **Vorschaubilder zwischenspeichern** (Datei + Änderungsdatum als Schlüssel) und erst zeichnen, wenn
   sie sichtbar werden.
5. **Rechnerbild:** Nachschlagetabelle fürs Umrechnen, Bilddaten als `ArrayBuffer` übergeben, Abfrage
   sofort nach Tastendruck (gibt es teilweise schon), ruhig länger warten.
6. **Grafik:** Unschärfe nur, wo sie sichtbar ist; unter Windows abschaltbar bzw. automatisch aus bei
   schwacher Grafik; Animationen nur über `transform`/`opacity`.
7. **Start:** Sortierer, Steuern und KI-Leiste erst beim ersten Öffnen laden; V8-Code-Cache nutzen.
8. **KI-Leiste:** Antworten streamen (Text erscheint sofort), Hochladen und Umwandeln im Hintergrund.

---

## Reihenfolge und Versionen

| Version | Inhalt |
|---|---|
| **1.5** ✓ | Performance-Messung + Maßnahmen 2, 3, 6 · Dokumentansicht (nur lesen) mit Vorschaubildern |
| **1.6** ✓ | „Einfügen“-Menü · Notes, Python, Programm bearbeiten · „Am Rechner öffnen“ |
| **1.7** | KI-Leiste mit API-Schlüsseln (Claude, ChatGPT, Gemini) · Notes/Python aus KI-Antworten |
| **1.8** | Tabellen und Bilder bearbeiten · Hilfsmittel-Reiter · „Sign in with ChatGPT“, falls freigeschaltet |

## Offene Entscheidungen

1. API-Schlüssel als Hauptweg für die KI-Leiste in Ordnung? (Abo-Anmeldung geht bei Claude und Gemini nicht.)
2. „Sign in with ChatGPT“ bei OpenAI beantragen?
3. Wer erstellt die Referenzdokumente in der offiziellen Software (pro Seitentyp eins)?
