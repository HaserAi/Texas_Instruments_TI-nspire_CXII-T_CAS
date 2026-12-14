# Änderungen

## 1.13.1 – 14. Dezember 2026

### Älterer TI-Nspire CX unter Windows ohne Zadig
- Die App verbindet sich unter Windows mit dem älteren TI-Nspire CX direkt über den USB-Treiber von Texas Instruments
  (kommt mit der TI-Nspire-Software). Kein Zadig, keine Administratorrechte, die TI-Software bleibt nutzbar.
- Fehlt der TI-Treiber, sagt die App, was zu tun ist. Ein schon eingerichteter WinUSB-Treiber funktioniert weiterhin.
- Neu dabei: koffi (MIT-Lizenz) für die Windows-Aufrufe; es wird nur unter Windows geladen.

## 1.13.0 – 14. Dezember 2026

### Älterer TI-Nspire CX und CX CAS
- Die App verbindet sich jetzt auch mit dem älteren TI-Nspire CX / CX CAS (ohne „II“): Dateien ansehen, hoch- und
  herunterladen, verschieben und löschen, Rechner-Informationen, Bildschirm sehen und Tasten drücken.
  Bisher meldete sie „Dieses Modell wird nicht unterstützt“.
- Der ältere CX spricht das USB-Protokoll ohne die Hülle des CX II und mit kleineren Paketen; die App erkennt das Modell
  selbst.
- Über dem Tastenfeld steht das angeschlossene Modell. Die KI erfährt, welcher Rechner angeschlossen ist, und schlägt
  auf dem älteren CX kein Python vor (das gibt es dort nicht).
- Windows: Der ältere CX braucht einmal den WinUSB-Treiber (Zadig), siehe README.

## 1.12.2 – 12. Dezember 2026

### Kein Schlüsselbund-Passwort mehr (Mac)
- Die App fragt nicht mehr nach dem Passwort für „Cal-Nspire Safe Storage“. API-Schlüssel verschlüsselt sie auf
  dem Mac jetzt selbst (AES-256); der Code dafür liegt im App-Profil und ist nur für den eigenen Benutzer lesbar.
- Einmalig: Einen schon gespeicherten Schlüssel bitte in den KI-Einstellungen neu eintragen – die Leiste weist darauf hin.
- Windows bleibt unverändert (Windows-Datenschutz fragt nie nach einem Passwort).
- Die KI-Leiste öffnet schneller, weil sie nicht mehr auf den Schlüsselbund wartet.

## 1.12.0 – 12. Dezember 2026

### KI fragen am Rechner
- Neuer Knopf **✦ KI** am schwebenden Rechner (⌘K / Strg+K): Das Fenster wird breiter und rechts neben dem Gehäuse
  öffnet sich eine KI-Leiste. Aufgabe hineinkopieren (oder ein Foto mit ⌘V einfügen), abschicken – die KI sagt,
  wo der Fehler in der Eingabe liegt, und gibt die richtige Eingabe.
- Der Rechner-Bildschirm geht als Bild mit (abschaltbar, mit Vorschau). „+ Bild festhalten“ nimmt ältere Zeilen
  mit, bevor man am Rechner hochblättert. Text aus „Formel schreiben“ kann mitgehen.
- Antworten haben feste Teile: Das hast du eingegeben · Hier liegt der Fehler · So ist es richtig · Ergebnis zur Kontrolle.
  Die richtige Eingabe lässt sich **ins Formelfeld** legen oder **auf dem Rechner tippen** (ohne Enter, nur auf Klick).
- **Ausrechnen & prüfen**: tippt die richtige Eingabe mit Enter und schickt das Ergebnis vom Bildschirm an die KI,
  die es mit ihrem Ergebnis zur Kontrolle vergleicht.
- Die KI kennt jetzt die Anleitungen: Bedienung, Einstellungen und Menüpfade aus den Schul-Anleitungen, die
  Aufrufformen der wichtigen Befehle und die Fehlermeldungen des Rechners (nach dem TI-Referenzhandbuch).
- Die App prüft jede vorgeschlagene Eingabe (tippbar, Klammern, Befehl vorhanden, Anzahl Argumente, Komma statt Punkt,
  fehlendes Malzeichen) und lässt sie bei Problemen einmal automatisch nachbessern. Unter der Eingabe steht
  „✓ Von der App geprüft“ oder eine Warnung.
- Gespräche am Rechner und in der KI-Leiste der App sind getrennt; beide stehen im Verlauf.

### KI-Leiste
- Fotos lassen sich mit ⌘V / Strg+V ins Eingabefeld einfügen.
- Wer direkt nach dem Öffnen der Leiste sendet, verliert die Nachricht nicht mehr.

## 1.11.0 – 11. Dezember 2026

### Tabellen bearbeiten
- Lists & Spreadsheet lässt sich in der Dokumentansicht bearbeiten (Doppelklick): Zahlen, Text und Spaltennamen,
  Einfügen aus Excel/Numbers, „+ 10 Zeilen“. Eine neue Lists-&-Spreadsheet-Seite öffnet sich gleich zum Ausfüllen.
- Benannte Spalten sind auf dem Rechner Listen – die App ändert die Liste im Problem mit. Zellen mit Formeln,
  Spaltenformeln und unveränderte Spalten bleiben Zeichen für Zeichen, wie sie waren.
- Geprüft: Die TI-Nspire-Software öffnet so bearbeitete Dokumente und zeigt die neuen Werte.

### Bilder ersetzen
- Doppelklick auf ein Bild in einer Seite: Das neue Bild übernimmt Größe und Format (JPEG, PNG oder BMP) des alten.

### Hilfsmittel
- Neuer Reiter „Hilfsmittel“ neben „Seiten“ in der Dokumentansicht: Vorlagen, Befehle, Symbole und griechische
  Buchstaben zum Einfügen in Notes, Python, Programme und Tabellen.
- Dieselbe Auswahl gibt es unter „Vorlagen ▾“ im Feld „Formel schreiben“ – auch im schwebenden Rechner.

## 1.10.0 – 11. Dezember 2026

### Antworten erscheinen sofort (Streaming)
- Die KI-Leiste zeigt die Antwort Wort für Wort, während sie entsteht – bei Claude, ChatGPT und Gemini.
  Solange das Modell noch überlegt, steht „Denkt nach …“; baut es ein Dokument, zählt „Dokument entsteht … 3 Seiten“ mit.
- „Abbrechen“ stoppt die Antwort sofort; deine Nachricht und die Anhänge stehen dann wieder im Eingabefeld.

### KI-Ordner
- Im Arbeitsordner gibt es jetzt zwei Ordner mit eigenem Symbol: **KI-Dateien** für Material (PDF, Fotos, Word,
  .tns) und **KI-Ergebnisse** für die fertigen Dokumente. Die App legt sie beim Start an.
- Die KI-Leiste zeigt die Dateien aus „KI-Dateien“; ein Klick hängt sie an (nochmal klicken nimmt sie wieder weg).
  Die Büroklammer öffnet direkt diesen Ordner.
- „In KI-Ergebnisse speichern“ ist der Hauptknopf auf jeder Dokument-Karte; danach führt „Ordner öffnen“ hin.

### Aussehen
- Die Knöpfe oben sind sauberer: „Rechner steuern“ flach in der Akzentfarbe ohne verschwommenes Leuchten und mit
  Rechner-Symbol; „KI“ als ruhiger Knopf mit klarem Funkel-Symbol, bei offener Leiste farbig hinterlegt.
  Suche und Knöpfe haben dieselbe Höhe.

## 1.9.0 – 11. Dezember 2026

### Schwebender Rechner
- ƒ(x) öffnet „Formel schreiben“ jetzt gut sichtbar an der Stelle des Tastenfelds. Vorher lag das Fenster fast
  durchsichtig über den Tasten, und Klicks konnten bei der falschen Ebene landen.
- Klarere Namen: „● Video“ / „Video aufnehmen“ statt „●“ / „Aufnehmen“, „Foto kopieren“ / „Bildschirmfoto
  kopieren“ statt „Bild“ / „Bild kopieren“. Während der Aufnahme steht „■ Stopp“ mit der Laufzeit.

### KI-Leiste
- Neuer Knopf „KI“ (⌘K / Strg+K) öffnet rechts eine Leiste zum Chatten mit Claude, ChatGPT oder Gemini –
  mit deinem eigenen API-Schlüssel. Anleitung zum Schlüssel steht in den KI-Einstellungen (Zahnrad).
- Dateien hineinziehen (aus der Dateiliste oder dem Finder/Explorer) oder mit der Büroklammer anhängen:
  PDF, Fotos (PNG, JPG), Word (.docx), Text und .tns. Bei Word und .tns liest die App den Text selbst aus.
- Schnellaktionen: Zusammenfassung als Notes, Formelsammlung, Übungsaufgaben mit Lösungen,
  Python-Programm, TI-Basic-Programm, Dokument erklären.
- Antworten können ein fertiges Dokument enthalten (Notes-Seiten, Python, TI-Basic-Programm). Ein Klick
  speichert es in den offenen Ordner oder direkt auf den Rechner; „Ansehen“ öffnet es in der Dokumentansicht.
  Die KI hält sich an die Grenzen des Rechners (kurze Notes-Seiten, nur Python-Module des CX II).
- Schlüssel werden verschlüsselt im Schlüsselbund (Mac) bzw. mit Windows-Datenschutz gespeichert und
  verlassen den Computer nur zum jeweiligen Anbieter. Gespräche bleiben lokal und lassen sich löschen.
- Beim ersten Senden erklärt ein Hinweis, dass Nachrichten und Anhänge an den gewählten Anbieter gehen.
- Modelle von ChatGPT und Gemini liest die App direkt beim Anbieter aus, damit die Liste immer aktuell ist.
  Bei Claude ist Opus 5.5 voreingestellt; lehnt es eine Anfrage aus Sicherheitsgründen ab, versucht die API
  es automatisch mit einem passenden anderen Claude-Modell.

## 1.8.0 – Cal-Nspire

### Neuer Name und neues Symbol
- Die App heisst jetzt **Cal-Nspire** (bisher „Nspire Datei-Manager“). Website: https://cal-nspire.swiss-ki.com
- Neues App-Symbol: der Rechner auf blauem Raster, mit vereinfachter Fassung für kleine Grössen (Finder-Liste,
  Taskleiste). Eigene Dateien für macOS (`.icns`) und Windows (`.ico`), erzeugt mit `npx electron tools/make_icon.js`.
- Einstellungen, geteilte Ordner mit ihren Codes und gemerkte Formeln werden beim ersten Start übernommen.
- Updates von 1.7 funktionieren weiter: Das Release enthält die Dateien unter dem neuen und dem alten Namen.
  Auf dem Mac wird die App beim nächsten Update in „Cal-Nspire.app“ umbenannt.

### Einstellungen
- Neues Fenster **Einstellungen** (Zahnrad oben rechts, ⌘, bzw. Strg+,; macOS: Cal-Nspire → Einstellungen …,
  Windows: Datei → Einstellungen …) mit den Bereichen Allgemein, Darstellung, Rechner, Geteilt und Updates.
- Bereich **Updates**: installierte Version, wann zuletzt gesucht wurde, „Jetzt nach Updates suchen“, Schalter für
  automatische Updates, Fortschritt beim Laden und „Jetzt neu starten“, sobald ein Update bereitliegt.
- Liegt ein Update bereit, zeigt das Zahnrad einen blauen Punkt.

## 1.7.0 – 11. Dezember 2026

### Schwebender Rechner
- „Rechner steuern“ öffnet den Rechner als eigenes Fenster ohne Rahmen, das frei auf dem Bildschirm schwebt.
  Der Bildschirm ist deutlich größer; die App ist so lange ausgeblendet.
- Leiste oben am Gehäuse: ‹ Zurück, Formel schreiben, Aufnehmen, Bild kopieren, − / + für die Größe.
  Größe und Lage merkt sich die App.

### Geteilte Ordner mit Code
- Neuer Bereich „Geteilt“ im Ordnerbaum und Menü „Geteilt“: Ordner anlegen (die App erzeugt einen Code) oder mit
  einem Code beitreten. Hineingezogene Dateien sehen alle mit demselben Code; von dort lassen sie sich auf den
  Rechner oder den Computer ziehen. Neue Dateien erscheinen nach spätestens 30 Sekunden.
- Löschen nur durch die Person, die hochgeladen hat; Dateien verschwinden nach 30 Tagen automatisch.
- Server bei Supabase (Gratis-Plan) mit Wachhalter über GitHub Actions.

### Automatische Updates
- Neue Versionen auf GitHub werden beim Start und alle 4 Stunden gesucht, ohne Rückfrage geladen, geprüft und beim
  Beenden installiert. Ein Klick auf den Hinweis unten rechts startet sofort neu.

## 1.6.1 – 11. Dezember 2026

### Rechner steuern
- Bildschirm und Tasten sitzen in einem Gehäuse wie beim TI-Nspire CX II-T CAS (schwarz mit roten Seiten,
  graue Zifferntasten, dunkles Touchpad). Es passt sich der Fenstergröße an.
- „Formel schreiben“ ist ein Knopf oben und öffnet eine Leiste neben dem Rechner.
- Die π-Taste war höher als die anderen Tasten; alle Tasten einer Reihe sind jetzt gleich groß.

## 1.6.0 – 9. Dezember 2026

### Neu: Einfügen und Bearbeiten
- Menü **Einfügen** in der Dokumentansicht (⌘I): Problem, leere Seite, Calculator, Graphs, Geometry,
  Lists & Spreadsheet, Data & Statistics, Notes, Program Editor und Python. Die Seiten sind so aufgebaut, wie sie die
  TI-Nspire-Software anlegt; geprüft in der TI-Nspire CX CAS Student Software 6.3.
- **Bearbeiten** von Notes (fett, kursiv, unterstrichen, hoch-/tiefgestellt; Mathe-Felder und Bilder bleiben
  erhalten), Python-Code und TI-Basic-Programmen (Zeilen und Parameter). Rückgängig mit ⌘Z, gesichert mit ⌘S.
- **Am Rechner öffnen**: schickt das Dokument auf den Rechner und öffnet „Rechner steuern“.

### Verbessert
- Leere Seiten heißen „Leere Seite“ statt „Placeholder“. Geometry wird nicht mehr als Graphs angezeigt.
- Programme werden wie im Program Editor gezeigt (`Define name(…)=` … `EndPrgm`). Bei mehreren Programmen in
  einem Problem zeigt jede Seite das richtige.
- Ungesicherter Python-Code (wie ihn die TI-Software zwischenspeichert) wird angezeigt und bearbeitet.

## 1.5.0 – 9. Dezember 2026

### Neu: Dokumentansicht
- **Seiten sortieren** heißt jetzt **Dokument ansehen**: links Vorschaubilder aller Seiten, rechts die gewählte
  Seite groß im Rechnerrahmen – aufgebaut wie in der TI-Nspire-Software.
- Gezeigt werden Notes (fett, kursiv, Überschriften, Mathe-Felder mit Brüchen, Potenzen, Wurzeln, Matrizen, Bilder),
  Calculator, Graphs (Fenster, Achsen, gezeichnete Funktionen, Hintergrundbild), Lists & Spreadsheet,
  Python, TI-Basic, Lua-Skripte und geteilte Seiten. Andere Apps erscheinen mit ihrem Namen.
- Blättern mit den Pfeiltasten, Bild↑/↓, Pos1/Ende und den Pfeilen im Rechnerrahmen. Zoom unten rechts.
- Ordnen, Verschieben, Entfernen und Sichern funktionieren wie bisher. Bearbeiten der Inhalte folgt in 1.6.

### Schneller
- Große Ordner öffnen fast dreimal so schnell (1000 Dateien: 282 ms → 66 ms), Liste und Ordnerbaum werden
  nur neu gezeichnet, wo sich etwas geändert hat.
- Rückkehr ins Fenster liest Rechnerordner nicht mehr jedes Mal neu ein.
- `.tns`-Dateien werden in einem eigenen Thread gelesen und gesichert – die Oberfläche bleibt dabei bedienbar.
- Neuer Schalter **Ansicht → Durchsichtige Effekte**. Unter Windows ohne Grafikbeschleunigung ist er von Anfang an aus.
- `npm run perf` misst Start, Ordner, Scrollen, Auswahl und Dokumente gegen feste Ziele.

## 1.4.0 – 9. Dezember 2026

### Neu: Updates in der App
- Beim Start sucht die App nach einer neuen Version (abschaltbar) und **fragt**, ob sie aktualisieren soll –
  nichts passiert ohne Zustimmung. Auch über **Hilfe → Nach Updates suchen**.
- Das Update wird geladen und mit der SHA-256-Prüfsumme von GitHub geprüft. Danach fragt die App noch einmal:
  **Jetzt neu starten** oder **Beim Beenden installieren**. Kein Installer, kein DMG, kein Ziehen in „Programme“ mehr.
- Mac: Die App ersetzt sich selbst (wenn sie in einem beschreibbaren Ordner wie „Programme“ liegt).
  Windows: Der Installer läuft unsichtbar als Update über die vorhandene Installation.
- Klappt das nicht, öffnet sich wie bisher der Installer im Browser.

### Außerdem (von Nico)
- Blauer Akzent in Hell und Dunkel. Der Rechnerbildschirm wird immer geglättet, und ctrl zeigt die Zweitfunktionen auf den Tasten.
- Der Status des Rechners aktualisiert sich auch im Leerlauf, wenn die TI-Nspire-Software geöffnet wird.
- Nach einer vorübergehenden USB-Belegung versucht die App automatisch, den Rechner erneut zu verbinden.
- Windows: Wenn der Rechner beim Verbindungsaufbau nicht antwortet, erscheint nach wenigen Sekunden ein Hinweis.

## 1.3.0 – 9. Dezember 2026

### Neu: Seitensortierer
- `.tns`-Dokument wählen und **Seiten sortieren** (⌘P bzw. Strg+P, Knopf in der Leiste oder Rechtsklick) –
  funktioniert für Dateien auf dem Computer und direkt auf dem Rechner
- Probleme als Gruppen mit Seitenkacheln: App-Typ (Notes, Graphs, Calculator …) und Textanfang jeder Seite
- Seiten per Ziehen innerhalb eines Problems und zwischen Problemen verschieben, mehrere auf einmal (⌘/⇧-Klick)
- Probleme per Ziehen am Kopf umordnen, umbenennen, entfernen; neues Problem anlegen (auch durch Ablegen von Seiten)
- Seiten entfernen, mit ⌥←/⌥→ verschieben, Widerrufen und Wiederholen
- Hinweis, wenn Seiten in ein anderes Problem wandern: deren Variablen bleiben im alten Problem
- **Sichern** ersetzt die Datei erst, wenn die neue Fassung vollständig geschrieben und geprüft ist; vorher wird
  das Original unter *Sicherungen* abgelegt (die letzten 40). **Als Kopie sichern** lässt das Original unberührt.
- Wurde die Datei inzwischen anderswo geändert, wird nichts überschrieben

## 1.2.1 – 9. Dezember 2026

- Windows: kein zusätzlicher Treiber mehr nötig. Der Rechner meldet sich bei Windows 10/11 selbst als WinUSB-Gerät;
  die App braucht weder Zadig noch die TI-Software.
- Verbindungsaufbau ohne USB-Reset (SET_INTERFACE), wie es unter Windows nötig ist. Vorher hätte sich die App unter
  Windows nach der ersten Verbindung nicht mehr verbinden können.
- USB-Lesepuffer als Vielfaches von 512 Bytes (verhindert Überlauf-Fehler unter Windows)
- Verständlichere Meldung, falls Windows den Rechner noch nicht eingerichtet hat
- GitHub prüft beim Bauen, dass die USB-Bibliothek in der fertigen App steckt

## 1.2.0 – 8. Dezember 2026

### Neu: Rechner steuern
- Live-Bildschirm des Rechners, geglättet vergrößert (abschaltbar)
- Tastenfeld wie auf dem Rechner mit den roten ctrl-Funktionen
- Tippen mit der Computertastatur; ctrl und shift wirken auch zusammen mit dem Tastenfeld
- Formeln in der App schreiben und an den Rechner senden, häufige Formeln merken
- Maus und Trackpad: Menüpunkte anklicken, ziehen, scrollen, Rechtsklick
- Bild kopieren, Bild speichern, Bildschirmaufnahme als MP4

### Neue Oberfläche
- Aussehen passend zu macOS: durchscheinende, schwebende Seitenleiste und Glasflächen
- Hell und Dunkel: automatisch oder fest unter *Darstellung → Erscheinungsbild*; Akzentfarbe vom System
- macOS: Befehle in der Menüleiste oben am Bildschirm
- Alle Dateifunktionen in einer festen Leiste oben, mit Erklärung und Tastenkürzel beim Darüberfahren
- Der Ordnerbaum zeigt auch die Dateien eines geöffneten Ordners

### Stabilität
- Der USB-Zugriff läuft in einem eigenen Prozess, der überwacht und bei Bedarf neu gestartet wird
- Tasten laufen über eine einzige Verbindung (eine Verbindung pro Taste brachte den Rechner zum Neustart)
- Schnelles Schließen und erneutes Öffnen der Steuern-Ansicht stört die Verbindung nicht mehr
- Eine laufende Aufnahme wird beim Beenden der App gesichert

## 1.1.1
- Der Rechner wird nur während eines Vorgangs belegt; An- und Abstecken ist jederzeit möglich
- Ist die TI-Nspire-Software geöffnet, wird der Rechner nicht angefasst

## 1.1.0
- Dateien direkt auf dem Rechner verwalten (USB-Protokoll aus libnspire)

## 1.0.0
- Datei-Manager für macOS und Windows
