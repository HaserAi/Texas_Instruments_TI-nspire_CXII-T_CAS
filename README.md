# Cal-Nspire

<img src="assets/icon/icon-1024.png" width="128" alt="App-Symbol von Cal-Nspire">

*Bis Version 1.7 hiess die App „Nspire Datei-Manager“.* Website: **[cal-nspire.swiss-ki.com](https://cal-nspire.swiss-ki.com)**

Eigene App für **macOS und Windows**, mit der du TI-Nspire-Dateien (`.tns` usw.) verwaltest:
auf dem Computer **und direkt auf dem Rechner** über USB.
Gedacht für den **TI-Nspire CX II-T CAS** (funktioniert mit allen CX-II-Modellen). Seit 1.13 auch mit dem älteren
**TI-Nspire CX und CX CAS** (ohne „II“): Dateien, Rechner-Informationen, Bildschirm und Tasten. Auf dem älteren CX
gibt es kein Python; die KI weiss das, wenn er angeschlossen ist.
Die Oberfläche passt sich dem System an: auf dem Mac mit durchscheinender Seitenleiste, Glasflächen und den Menüs
oben am Bildschirm, in Hell oder Dunkel (automatisch, oder fest unter *Darstellung → Erscheinungsbild*; unter
Windows im Menü *Ansicht*). Die App verwendet in beiden Darstellungen einen blauen Akzent.

## Installieren

Die Installer findest du unter **[Releases](../../releases)**:

| System | Datei |
|---|---|
| Mac mit Apple-Chip (M1–M4) | `Cal-Nspire-<version>-mac-arm64.dmg` |
| Mac mit Intel-Chip | `Cal-Nspire-<version>-mac-x64.dmg` |
| Windows 10/11 | `Cal-Nspire-<version>-win-x64.exe` |

**Mac:** DMG öffnen und die App in den Ordner „Programme“ ziehen. Die App ist nicht bei Apple registriert,
deshalb blockiert macOS sie beim ersten Start: *Systemeinstellungen → Datenschutz & Sicherheit → „Dennoch öffnen“*.

**Windows:** Installer starten. Erscheint „Der Computer wurde durch Windows geschützt“, auf
*„Weitere Informationen“ → „Trotzdem ausführen“* klicken. Danach gibt es eine Verknüpfung im Startmenü und auf dem Desktop.

**Updates** laufen automatisch: Beim Start und danach alle 4 Stunden schaut die App auf GitHub
nach einer neuen Version. Gibt es eine, lädt sie sie ohne Rückfrage, prüft sie mit der SHA-256-Prüfsumme und
installiert sie beim nächsten Beenden. Unten rechts steht so lange „Update … wird beim Beenden installiert“; ein Klick
darauf startet sofort neu. Von Hand und zum Abschalten: **Einstellungen → Updates** (Zahnrad oben rechts, ⌘, bzw. Strg+,) oder **Hilfe → Nach Updates suchen**. Auf dem Mac muss die App dafür in einem beschreibbaren Ordner
liegen (z. B. „Programme“), sonst öffnet sich der Installer aus den
[GitHub-Releases](https://github.com/HaserAi/Texas_Instruments_TI-nspire_CXII-T_CAS/releases) im Browser.

## Rechner verbinden

1. Rechner per USB anschließen und einschalten – auch während die App schon läuft.
2. Er erscheint nach etwa einer Sekunde links im Ordnerbaum unter **„Rechner“** – mit Name, OS-Version und freiem Speicher in der Statusleiste.
3. Abziehen geht jederzeit. Läuft gerade eine Übertragung, bricht sie mit einer Meldung ab; nichts bleibt hängen.

Die App gibt den USB-Anschluss nach kurzer Inaktivität wieder frei. Solange die **TI-Nspire-Software** läuft,
pausiert der Dateimanager den Rechnerzugriff und zeigt einen Hinweis. Beende die TI-Nspire-Software vollständig,
damit der Dateimanager die Verbindung automatisch erneut versucht. Falls der Rechner unter Windows nicht antwortet,
prüfe, ob er eingeschaltet ist, und stecke das USB-Kabel neu ein.

Danach funktioniert alles wie auf dem Computer: Ordner öffnen, Dateien zwischen Computer und Rechner hin- und herziehen
(dabei wird immer kopiert), umbenennen, neue Ordner anlegen, löschen. **Achtung:** Der Rechner hat keinen Papierkorb –
Löschen auf dem Rechner ist endgültig.

### Windows

Unter Windows 10 und 11 ist **kein zusätzlicher Treiber nötig**. Der CX II meldet sich bei Windows selbst als
*WinUSB*-Gerät, und Windows richtet ihn beim ersten Anstecken automatisch ein (das dauert beim allerersten Mal ein paar
Sekunden). Die TI-Nspire-Software muss dafür nicht installiert sein; ist sie installiert, funktioniert sie weiterhin.

Falls die App „Windows hat den Rechner noch nicht eingerichtet“ meldet:
1. Kabel abziehen, ein paar Sekunden warten, neu einstecken (Rechner eingeschaltet).
2. Im *Geräte-Manager* nachsehen: Der Rechner sollte als **TI-Nspire(tm) CX II Handheld** unter
   *Universal Serial Bus-Geräte* stehen. Steht er mit gelbem Warnzeichen unter *Andere Geräte*: Rechtsklick →
   *Gerät deinstallieren*, dann Kabel neu einstecken.
3. Nur wenn früher mit [Zadig](https://zadig.akeo.ie) ein anderer Treiber (z. B. *libusb-win32*) eingerichtet wurde und
   es trotzdem nicht klappt: In Zadig den Rechner wählen und **WinUSB** einrichten.

**Älterer TI-Nspire CX (ohne „II“) unter Windows:** Er meldet sich nicht selbst als WinUSB-Gerät, sondern verwendet
den USB-Treiber von Texas Instruments, den die TI-Nspire-Software mitbringt. Seit 1.13.1 spricht die App den Rechner
**direkt über diesen TI-Treiber** an: kein Zadig, keine Administratorrechte, und die TI-Software funktioniert weiter
(nur nicht gleichzeitig mit der App). Die Idee stammt aus [ChatLink](https://github.com/DroppingAnvil/ChatLink).
- Voraussetzung: Die TI-Nspire-Software (z. B. *TI-Nspire CX Student Software*) war auf dem PC einmal installiert, und
  der Rechner steht im *Geräte-Manager* als *TI-Nspire(tm) Handheld* ohne Warnzeichen.
- Fehlt der TI-Treiber, meldet die App das. Wer schon mit Zadig **WinUSB** eingerichtet hat, kann das so lassen:
  Die App verbindet sich auch darüber.
- Auf dem Mac ist nichts nötig. *Unter Windows mit einem echten älteren CX noch nicht selbst getestet.*

## Rechner steuern

Knopf **Rechner steuern** (oder Menü *Rechner → Rechner steuern*, ⌘T bzw. Strg+T) öffnet den Rechner als eigenes,
rahmenloses Fenster, das frei auf dem Bildschirm schwebt; die App ist so lange ausgeblendet. Die Leiste oben am
Gehäuse: **‹ Zurück** zur App, ✦ KI (KI fragen, siehe unten), ƒ(x) (Formel schreiben – das Fenster liegt dann dort, wo sonst die Tasten sind), ● Video, Foto kopieren, − / + für die Größe. Verschieben lässt
sich der Rechner an dieser Leiste.

<img src="docs/bilder/rechner-steuern.png" alt="Rechner steuern: Bildschirm und Tasten im Gehäuse des CX II-T CAS" width="560">


- Bildschirm und Tasten sitzen in einem **Gehäuse wie beim CX II-T CAS**, das sich der Fenstergröße anpasst.
- **Live-Bildschirm** des Rechners, in der Anzeige immer geglättet vergrößert.
  „Bildschirmfoto kopieren“ und „Bildschirmfoto speichern“ liefern 1280 × 960 Pixel. Der Rechner selbst zeigt unverändert 320 × 240.
- **Video aufnehmen:** Video des Bildschirms (MP4, 1280 × 960, ohne Ton); beim Stoppen wählst du, wohin es gespeichert wird.
- **Maus und Trackpad:** Klick auf einen Menüpunkt oder eine Listenzeile wählt ihn aus, Ziehen und Scrollen wirken
  wie die Pfeiltasten, Rechtsklick öffnet das Kontextmenü. Sonst ist ein Klick der Touchpad-Klick.
- **Tastenfeld** nach der Anordnung des CX II-T CAS, mit den roten ctrl-Funktionen. trig, π, ?! und ∞β° öffnen
  eine Auswahl in der App. Die Vorlagentaste öffnet die mathematische Vorlagenauswahl auf dem Rechner.
  **ctrl/shift der Computertastatur** gelten dafür mit: halten und klicken. Ein kurzer Druck auf ctrl schaltet das
  Tastenfeld für den nächsten Tastendruck auf die Zweitfunktionen um (z. B. von x² auf √).
- **Tippen mit der Computertastatur:** auf den Bildschirm klicken. Enter, Escape, Tab, Pfeile und Löschtaste
  entsprechen den Tasten des Rechners; ⌘C/⌘X/⌘Z (Windows: Strg) wirken wie ctrl auf dem Rechner.
- **Formel schreiben** (Knopf oben, öffnet eine Leiste neben dem Rechner): Text eingeben und mit ⌘↩ an den Rechner senden. Im Modus *Rechnung* werden Potenzen und
  Vorzeichen richtig gesetzt (z. B. `x=(-b+√(b^2-4ac))/(2a)`), im Modus *Text* wird genau so getippt (für Notes).
  Häufige Formeln lassen sich mit „Merken“ speichern. **Vorlagen ▾** fügt Bruch, Wurzel, Integral, `solve` und Symbole ein.

### KI fragen: Fehler in der Eingabe finden

**✦ KI** oben am Gehäuse (⌘K / Strg+K) macht das Fenster breiter und öffnet rechts neben dem Rechner eine KI-Leiste.
Sie nutzt denselben Anbieter und Schlüssel wie die KI-Leiste der App.

- Aufgabe in das Feld kopieren (ein Foto der Aufgabe geht mit ⌘V / Strg+V) und abschicken.
- **Rechner-Bildschirm mitschicken** ist angehakt: Das aktuelle Bild des Rechners geht mit, die Vorschau zeigt es.
  Bei langen Rechnungen am Rechner hochblättern, **+ Bild festhalten** drücken und weiterblättern (bis zu 3 zusätzliche Bilder).
- Steht in „Formel schreiben“ etwas, kann der Text mitgeschickt werden.
- Die Antwort hat immer dieselben Teile: *Das hast du eingegeben*, *Hier liegt der Fehler*, *So ist es richtig*,
  *Ergebnis zur Kontrolle*. Darunter steht die richtige Eingabe mit **Ins Formelfeld** und **Auf dem Rechner tippen**
  (ohne Enter – erst ansehen, dann am Rechner bestätigen). Getippt wird nur auf Klick.
- **Ausrechnen & prüfen** tippt die richtige Eingabe mit Enter, wartet, bis der Rechner fertig ist, und schickt das
  Bild vom Ergebnis an die KI. Sie vergleicht es mit ihrem *Ergebnis zur Kontrolle* – der Rechner hat das letzte Wort.

Damit die Antworten stimmen:

- Die KI bekommt eine Kurzanleitung zum TI-Nspire CX II-T CAS mit: Bedienung, Dokumenteinstellungen und Menüpfade
  aus den Anleitungen der Schule, die Aufrufformen der wichtigen Befehle und die Fehlermeldungen des Rechners
  (nach dem TI-Referenzhandbuch, in eigenen Worten). Sie soll keine Befehle oder Menüpfade erfinden.
- Bevor die richtige Eingabe erscheint, prüft die App sie selbst: Lässt sie sich tippen? Sind alle Klammern zu?
  Gibt es den Befehl auf dem TI-Nspire (über 330 Namen)? Stimmt die Anzahl Argumente? Komma statt Dezimalpunkt?
  Fehlt ein Malzeichen wie in x(x+1)? Findet sie ein Problem, bittet sie die KI einmal automatisch um eine bessere
  Eingabe. **✓ Von der App geprüft** steht dann unter der Eingabe; bleibt ein Problem, steht dort eine Warnung.
- Ob das Ergebnis mathematisch stimmt, zeigt erst der Rechner – dafür gibt es **Ausrechnen & prüfen**.
- Rückfragen gehen im selben Gespräch. Die Uhr oben zeigt frühere „KI fragen“-Gespräche.

Gut zu wissen:

- Getippt wird dort, wo der Rechner gerade steht – vorher also das passende Feld öffnen (z. B. Scratchpad oder Notes,
  in Notes mit „Mathe-Feld“ ein Rechenfeld einfügen). Auf dem Startbildschirm würden Ziffern Menüpunkte auslösen.
- Der Rechner nimmt über das Kabel nur Tasten an, keinen Mauszeiger. Klicken auf Symbole, in Graphen oder auf
  Dialogknöpfe geht deshalb nicht direkt – dort mit tab, Pfeilen und Enter.
- Nicht über das Kabel möglich sind die roten Funktionen „?“ (über trig) und „capture“.
- Wird das Kabel gezogen, bricht das Tippen ab. Nichts wird später nachgeholt oder doppelt gesendet.

## Dokument ansehen, bearbeiten und Seiten ordnen

Ein `.tns`-Dokument auswählen und **Dokument ansehen** wählen (Knopf in der Leiste, Rechtsklick, Menü *Datei*,
⌘P bzw. Strg+P). Das geht für Dateien auf dem Computer und direkt auf dem Rechner.

- Links stehen alle Seiten als **Vorschaubilder**, nach Problemen gruppiert, mit App und Nummer (1.1, 1.2 …).
  Blaue Nummern zeigen verschobene Seiten.
- Rechts erscheint die gewählte Seite groß im Rechnerrahmen, wie in der TI-Nspire-Software: Notes mit
  Formatierung und Mathe-Feldern, Graphs mit Fenster und gezeichneten Funktionen, Lists & Spreadsheet als
  Tabelle, Python-, TI-Basic- und Lua-Code, Bilder und geteilte Seiten (bis zu vier Bereiche).
  Geometry, Data & Statistics und Vernier zeigen nur ihren Namen.
- ↑/↓ (oder ←/→, Bild↑/Bild↓) blättert, Pos1/Ende springt an den Anfang/ans Ende. Unten rechts lässt sich zoomen.
- **Seiten verschieben:** ziehen und ablegen, auch in ein anderes Problem. Mehrere Seiten mit ⌘/Strg- oder
  ⇧-Klick auswählen. ⌥↑ / ⌥↓ (Windows: Alt) verschiebt die Auswahl um eine Stelle.
- **Probleme:** am Kopf ziehen zum Umordnen, auf den Namen klicken zum Umbenennen, × entfernt das Problem.
  Seiten auf „+ Neues Problem“ ziehen legt ein neues Problem damit an.
- **Entfernen** (oder ⌫/Entf) nimmt die ausgewählten Seiten heraus. ⌘Z / ⇧⌘Z (Strg+Z / Strg+Y) widerruft und wiederholt.
- **Sichern** (⌘S) ersetzt die Datei, **Als Kopie sichern** (⇧⌘S) legt „… (sortiert).tns“ daneben ab.

### Einfügen und bearbeiten

- **Einfügen** (⌘I bzw. Strg+I) bietet dieselben Einträge wie die TI-Nspire-Software: Problem, leere Seite,
  Calculator, Graphs, Geometry, Lists & Spreadsheet, Data & Statistics, Notes, Program Editor und Python.
  Die neue Seite kommt hinter die gewählte Seite und ist so angelegt, wie sie die TI-Software leer anlegt.
  Vernier, Widget, Bild und Script Editor gibt es nur in der TI-Software (im Menü ausgegraut).
- **Bearbeiten** (↩ oder Doppelklick auf die Seite) öffnet ein Eingabefeld für
  - **Notes:** Text mit **fett**, *kursiv*, unterstrichen, hoch- und tiefgestellt (⌘B, ⌘I, ⌘U oder die Knöpfe).
    Mathe-Felder und Bilder stehen als umrandete Kästchen im Text. Verschieben und löschen lassen sie sich,
    ändern nur am Rechner.
  - **Python:** der Code mit Einrücken per Tab. Nach „:“ rückt ↩ automatisch ein.
  - **TI-Basic-Programme:** die Zeilen zwischen `Prgm` und `EndPrgm` und die Parameter.
    Ob alles stimmt, prüft der Rechner beim Ausführen.
  - **Lists & Spreadsheet:** eine Tabelle zum Ausfüllen, mit Zahlen (3,5 oder −2) und Text. Eine Spalte mit Namen
    ist auf dem Rechner eine Liste: Die App ändert die Liste im Problem gleich mit, darum darf eine benannte
    Spalte keine Lücken haben. Zellen und Spalten mit Formeln sind grau und bleiben, wie sie sind. Mehrere Zellen
    lassen sich aus Excel oder Numbers einfügen (⌘V).
- **Bild ersetzen:** Doppelklick auf ein Bild in der Seite (in Notes oder als Hintergrund von Graphs) und eine
  Bilddatei wählen. Das neue Bild bekommt Größe und Format des alten und wird eingepasst. Auch das lässt sich
  bis zum Sichern widerrufen.
- **Hilfsmittel** (Reiter über der Seitenliste, wie in der TI-Software): Vorlagen (Bruch, Wurzel, Ableitung,
  Integral, Summe, Grenzwert, Matrix, stückweise Funktion …), Befehle wie `solve`, `zeros`, `factor` sowie
  Symbole und griechische Buchstaben. Ein Klick fügt in das gerade bearbeitete Feld ein, die Einfügemarke
  steht danach im ersten Platzhalter.
- **Übernehmen** (⌘↩) setzt die Änderung in die Seite, **Abbrechen** (Esc) verwirft sie. Wie das Umordnen landet
  sie erst mit **Sichern** in der Datei und lässt sich bis dahin mit ⌘Z widerrufen.
- Namen neuer Python-Dateien und Programme müssen im ganzen Dokument neu sein. Die TI-Software würde ein Programm
  sonst beim Öffnen umbenennen.
- **Am Rechner öffnen** schickt das Dokument auf den verbundenen Rechner (vorher gefragt: Änderungen sichern?)
  und öffnet **Rechner steuern**. Dort mit *Home → Meine Dateien* öffnen und weiterarbeiten.

Gut zu wissen:

- Vor jedem Sichern legt die App das Original unter **Sicherungen** ab (Knopf in der Dokumentansicht, die letzten 40).
  Die Datei wird erst ersetzt, wenn die neue Fassung vollständig geschrieben und geprüft ist.
- Variablen gehören auf dem TI-Nspire zu einem Problem. Wandert eine Seite in ein anderes Problem, nimmt sie ihre
  Variablen nicht mit; solche Seiten sind mit „⚠ Variablen“ markiert. Rechnungen darauf eventuell neu ausführen.
- Ein Dokument, das auf dem Rechner gerade geöffnet ist, dort vorher schließen. Sonst schreibt der Rechner beim
  nächsten Speichern seine alte Fassung zurück. Nach dem Sichern zeigt der Rechner „Document Received“ an.
- Wurde die Datei inzwischen anderswo geändert, sichert die App nicht, sondern bittet, sie neu zu öffnen.
- Ein Problem hat höchstens 50 Seiten, ein Dokument höchstens 50 Probleme (wie auf dem Rechner).

## Geteilte Ordner mit Code

Im Ordnerbaum gibt es unter **Geteilt** Ordner, die du mit anderen teilst (z. B. mit der Klasse):

- **Neuer Ordner** (Menü *Geteilt → Neuer geteilter Ordner …*): Name eingeben, die App zeigt einen Code wie
  `K7QM-2XRP-H4TD`. Den gibst du den anderen.
- **Mit Code beitreten**: Code eingeben (Groß-/Kleinschreibung und Striche egal), der Ordner erscheint im Baum.
- **Teilen**: Dateien aus dem Computer, vom Rechner oder aus dem Finder/Explorer in den geteilten Ordner ziehen.
  Alle mit demselben Code sehen sie nach spätestens 30 Sekunden.
- **Holen**: Datei aus dem geteilten Ordner auf **Rechner** oder einen Ordner am Computer ziehen.
- Löschen kann nur, wer die Datei hochgeladen hat (*Für alle löschen*). Andere Dateien lassen sich nur kopieren.

Grenzen: 10 MB pro Datei, 200 MB pro Ordner; erlaubt sind `.tns`, `.py`, `.lua`, `.txt`, `.csv`, `.pdf`, `.png`,
`.jpg` und ähnliche. Dateien werden nach **30 Tagen** automatisch gelöscht. Lege nichts Privates hinein: Wer den
Code kennt, sieht alles im Ordner.

Technik: Die Dateien liegen in einem privaten Speicher bei Supabase (Frankfurt). Die App spricht nur mit der
Funktion `supabase/functions/ordner` und schickt statt des Codes dessen SHA-256. Ein GitHub-Ablauf
(`.github/workflows/supabase-wach.yml`) pingt den Server alle 2 Tage an, damit das Gratis-Projekt nicht pausiert.

## KI-Leiste

Der Knopf **KI** (⌘K / Strg+K) öffnet rechts eine Leiste. Oben wählst du den Anbieter (Claude, ChatGPT oder
Gemini), über das Zahnrad trägst du deinen eigenen API-Schlüssel ein – dort steht auch, wo du ihn bekommst.
Gemini hat ein kostenloses Kontingent; Claude und ChatGPT rechnen pro Anfrage über dein Guthaben ab.

- Dateien in die Leiste ziehen oder mit der Büroklammer anhängen: PDF, Fotos, Word, Text, .tns.
- Schreib, was entstehen soll, oder nimm eine Schnellaktion (z. B. „Zusammenfassung als Notes“).
- Enthält die Antwort ein Dokument, zeigt eine Karte die Seiten. **In „…“ speichern** legt die .tns-Datei in
  den offenen Ordner, **Auf den Rechner** direkt auf den angeschlossenen Rechner.
- Über die Uhr oben öffnest du frühere Gespräche; dort lässt sich der Verlauf auch löschen.
- Fotos lassen sich auch mit ⌘V / Strg+V ins Eingabefeld einfügen.
- Am Rechner gibt es eine eigene KI-Leiste, die Fehler in der Eingabe findet (siehe *Rechner steuern → KI fragen*).

Im Arbeitsordner legt die App zwei Ordner an: **KI-Dateien** (hier legst du Material ab; die Leiste zeigt diese Dateien
zum Anhängen mit einem Klick) und **KI-Ergebnisse** (hierhin speichert „In KI-Ergebnisse speichern“ die fertigen Dokumente).

Die Schlüssel liegen verschlüsselt auf deinem Computer und gehen nur an den jeweiligen Anbieter.
Nachrichten und Anhänge werden vom gewählten Anbieter verarbeitet.

## Funktionen

- Ordnerbaum mit **Computer** (Standard: `Dokumente/TI-Nspire CX`) und **Rechner**; geöffnete Ordner zeigen auch ihre Dateien
- Feste Leiste oben mit allen Dateifunktionen; beim Darüberfahren erscheinen Erklärung und Tastenkürzel
- Dateiliste mit Name, Typ, Größe, Datum; Sortieren und Suchen
- Verschieben per Ziehen und Ablegen (Mac: ⌥, Windows: Strg gedrückt = kopieren)
- Ausschneiden/Kopieren/Einfügen, Duplizieren, Neuer Ordner, Umbenennen (F2), Löschen
- Importieren (auch Dateien und Ordner per Ziehen aus Finder/Explorer) und Exportieren
- Doppelklick öffnet `.tns`-Dateien in der TI-Nspire-Software (vom Rechner als Kopie)
- Dokumentansicht mit Vorschaubildern, Einfügen, Bearbeiten (Notes, Python, Programme, Tabellen, Bilder), Hilfsmittel und Seitensortierer (siehe oben)
- Ansicht → *Durchsichtige Effekte* abschalten, falls die App auf schwacher Grafik ruckelt (Windows ohne
  Grafikbeschleunigung: automatisch aus)
- Menü *Rechner → Rechner-Informationen*: OS-Version, Speicher, Boot-Versionen

## Entwickeln

Benötigt [Node.js](https://nodejs.org) 20 oder neuer.

```bash
npm install
npm start            # App starten
npm test             # Selbsttest der Dateibefehle mit einem Wegwerf-Ordner
npm run test:calc    # Test mit angeschlossenem Rechner (legt kurz „zz_Test_Datei-Manager“ an und löscht ihn wieder)
npm run test:usb     # Prüft, dass der Rechner freigegeben wird und Abbrüche nichts blockieren
npm run dist:mac     # DMGs bauen (nur auf einem Mac)
npm run dist:win     # Windows-Installer bauen (am besten auf Windows)
```

| Datei | Inhalt |
|---|---|
| `src/index.html` | Komplette Oberfläche (HTML/CSS/JS). Im Browser geöffnet läuft sie im Demo-Modus. |
| `src/steuern.js` | Ansicht „Rechner steuern“ |
| `src/tasten.js` · `src/maus.js` · `src/bild.js` | Tastenfeld · Maus/Trackpad · Vergrößern und Aufnahme |
| `electron/main.js` | Dateibefehle auf dem Computer, Fenster, Weiterleitung an den Rechner |
| `electron/host.js` | Startet und überwacht den USB-Hintergrundprozess |
| `electron/usb-host.js`, `electron/calcops.js` | USB-Hintergrundprozess und seine Befehle |
| `electron/keys.js` | Tasten des Rechners, Text → Tastendrücke |
| `electron/calc.js` | Rechner-Verbindung verwalten, Übertragungen Computer ⇄ Rechner |
| `electron/nspire.js` | USB-Protokoll des TI-Nspire CX II und des älteren CX (Portierung aus [libnspire](https://github.com/Vogtinator/libnspire)) |
| `electron/ti-treiber.js` | Windows: älterer CX über den TI-Treiber `tinspusb.sys` (Windows-Aufrufe über [koffi](https://koffi.dev)) |
| `electron/preload.js` | Sichere Verbindung zwischen Oberfläche und Dateibefehlen |
| `.github/workflows/build.yml` | Baut die Installer automatisch auf GitHub |

Hintergründe zur USB-Verbindung und bekannte Fallen: [docs/TECHNIK.md](docs/TECHNIK.md).
Was sich je Version geändert hat: [CHANGELOG.md](CHANGELOG.md).

## Neue Version veröffentlichen

Version in `package.json` erhöhen und `CHANGELOG.md` ergänzen, dann:

```bash
git tag v1.4.0
git push origin v1.4.0
```

GitHub baut dann die Installer für Mac und Windows und legt ein neues Release an.

## Lizenz

GPL-3.0-or-later, siehe [LICENSE](LICENSE). Das USB-Protokoll stammt aus libnspire von Fabian Vogt und Mitwirkenden. Der Weg über den TI-Treiber unter Windows folgt [ChatLink](https://github.com/DroppingAnvil/ChatLink) (GPL-3.0). Für die Windows-Aufrufe nutzt die App [koffi](https://koffi.dev) (MIT).
