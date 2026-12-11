# Technische Notizen

Was man wissen muss, bevor man an der Verbindung zum Rechner etwas ändert.
Geprüft mit einem TI-Nspire CX II-T CAS, OS 6.30.119, unter macOS.

## Aufbau

```
Oberfläche (src/)  →  preload.js  →  main.js  →  host.js  ⇢  usb-host.js → calcops.js → calc.js → nspire.js → USB
                                                 (überwacht)  (eigener Prozess)
```

- `main.js` fasst USB nie selbst an. Hängt oder stürzt der USB-Prozess, bleibt das Fenster bedienbar.
- `host.js` schickt alle 3 s ein Lebenszeichen; nach 15 s ohne Antwort wird der Prozess beendet und neu gestartet.
  Nach mehr als vier Abstürzen in einer Minute wartet er 30 s.
- Zum Beenden gibt der USB-Prozess den Rechner frei und beendet sich dann mit `SIGKILL`: beim normalen Beenden
  stürzt die USB-Bibliothek ab, weil ihr Thread noch läuft.
- `calc.js` führt Vorgänge einzeln aus: Tasten vor Dateien vor Bildschirm. Nach 30 s ohne Antwort gilt der Rechner
  als hängend.

## Dienste des Rechners

| Dienst | Nummer | Zweck |
|---|---|---|
| Info | `0x4020` | Name, OS, Speicher |
| Bildschirm | `0x4024` | 320 × 240, RGB565, lauflängenkodiert, etwa 75–100 ms pro Bild |
| Tasten | `0x4042` | Tastendrücke |
| Dateien | `0x4060` | Auflisten, lesen, schreiben, löschen |

## Tasten

Vor jedem Tastendruck steht `01 00 00 80`, danach folgen 26 Bytes mit `p[4] = 0x08`, `p[5] = 0x02`:

- benannte Taste: `p[6] = code >> 16`, `p[8] = code >> 8`, `p[24] = code & 0xFF`
- Unicode-Zeichen: `p[6]` und `p[7]` (Low-Byte zuerst)

Die Codes stehen in `electron/keys.js` (Grundlage: `keysnsp.h` aus tilibs).

### Fallen

- **Nur eine Tasten-Verbindung offen halten.** Der Rechner startet pro Verbindung einen Thread und räumt ihn erst
  verzögert weg. Eine Verbindung pro Taste führte zum Neustart des Rechners.
- **`CTRL_BACK_SPACE` ist `0x00E300`.** Mit dem Code aus `keysnsp.h` (`0x00E304`) bleibt ctrl auf dem Rechner eingerastet.
- Ein am Rechner selbst eingerastetes ctrl wirkt nicht auf Tasten, die über das Kabel kommen.
- `CTRL_HOME` ist die Taste „doc“, `0x00E100` öffnet die Vorlagen-Auswahl.
- Jedes neue Verbinden schließt offene Menüs und Dialoge auf dem Rechner.
- Auf dem Startbildschirm lösen Ziffern und Buchstaben Menüpunkte aus.

### Kein Mauszeiger

Die Positionsfelder des Tastenpakets haben keine Wirkung, und eine eigene Zeiger-Nachricht ist nicht dokumentiert.
`src/maus.js` bildet die Maus deshalb mit Tasten nach: In Menüs wird die blaue Markierung im Bild gesucht und mit
Pfeiltasten zur angeklickten Zeile bewegt; Enter folgt nur, wenn sie dort angekommen ist.

## Verbindung freigeben

- Die App gibt den Rechner nach 8 s ohne Vorgang wieder frei (`IDLE_MS`), damit die TI-Software und andere
  Programme ihn nutzen können.
- `Calculator.close()` ist erst erfüllt, wenn das Gerät wirklich zu ist. libusb liefert dasselbe Geräte-Objekt erneut;
  ein verspätetes Schließen würde sonst die nächste Verbindung treffen.

## Windows

Der CX II liefert *Microsoft OS Descriptors* (Kennung `WINUSB`, DeviceInterfaceGUID
`{A532D1A2-13A7-4099-94BE-C74535E35EAF}`). Windows 10/11 bindet deshalb beim ersten Anstecken selbst den
eingebauten WinUSB-Treiber – ohne Zadig und ohne TI-Software. libusb (Paket `usb`) nutzt diesen Treiber direkt.

Mit WinUSB gibt es keinen echten USB-Reset (`libusb_reset_device` setzt dort nur die Endpunkte zurück). Das ist wichtig:
Nach einer sauber beendeten Verbindung meldet sich der Rechner beim nächsten Öffnen **nicht** von selbst neu an
(kein NNSE-Handshake, er schweigt). Am Mac hat das bisher der USB-Reset überdeckt.

`Calculator.open()` versucht nach dem Belegen der Schnittstelle mit **SET_INTERFACE** (Alternate Setting 0),
den Handshake neu zu starten. Unter Windows hat die Leseschleife danach zehn Sekunden Zeit für die Antwort auf derselben Verbindung.
Bleibt die Antwort aus, gibt sie den Anschluss frei und zeigt einen Hinweis. Am Mac und unter Linux wird bei
ausbleibender Antwort zusätzlich ein USB-Reset versucht. Ausprobiert und wirkungslos: CLEAR_FEATURE(ENDPOINT_HALT),
SET_CONFIGURATION, eigene NNSE-Pakete.

Gelesen wird in Blöcken von 1536 Bytes (Vielfaches von 512), damit libusb unter Windows keinen Überlauf meldet.

## .tns-Dokumente (Seitensortierer)

`electron/tns.js` liest und schreibt das Format vollständig selbst (Grundlage: Hackspire, Luna, TnsTools, rust-tns).

- Container: ZIP, bei dem der erste lokale Kopf mit `*TIMLP` + 4 Ziffern beginnt und das Verzeichnisende `TIPD` heißt.
  Einträge, die nicht angefasst werden (Bilder, `.py`, unveränderte Probleme), bleiben Byte für Byte gleich.
- XML-Einträge (Methode 13): 40 Byte Kopf, mit festem 3DES-Schlüssel verschlüsselt. Darin `TIEN0100`, Blockgröße
  0x400, ein Startwert und 21 Byte Schlüsselmaterial (3 × 7 Byte → 3DES-Schlüssel). Der Rest ist mit 3DES im
  Zählermodus verschlüsselt (Zähler = Startwert + Blocknummer mod 1024) und roh komprimiert.
- Entpackt steht „TIXC0100-1.0?>“ und XML in TIs Kurzform: Tag-Wörterbuch (bis 256 Namen, danach wieder
  ausgeschrieben), Text teils als 4-Bit-Paare aus zwei Tabellen. `encodeTixc` schreibt eine gültige Form davon;
  jede neu geschriebene Datei wird vor dem Zurückgeben wieder gelesen und verglichen.
- Prüfsumme und Größe: TI rechnet über das ausgepackte XML samt Kopfzeile `<?xml version="1.0" encoding="UTF-8" ?>`,
  Luna über die gespeicherten Bytes. `sizeRule` erkennt, welche Regel eine Datei nutzt, und behält sie bei.
- Seiten sind die `<card>`-Elemente eines `ProblemN.xml` in ihrer Reihenfolge; `<nps>` in `Document.xml` zählt die
  Probleme. Ein neues Problem übernimmt Kopf und Variablen (`<sym>`) des alten Problems, aus dem die meisten
  seiner Seiten stammen.
- Getestet: 15 Dokumente vom Rechner (TIMLP0400 bis 0905) lesen sich und bleiben unverändert gleich; umsortierte,
  geteilte und umbenannte Fassungen öffnen sich auf dem CX II (OS 6.3) mit der neuen Reihenfolge.
- Ersetzen auf dem Rechner: unter „… (wird gespeichert).tns“ schreiben, Größe prüfen, Original löschen, umbenennen.
  Vorher wird die Datei neu gelesen und mit der geöffneten Fassung verglichen (SHA-1).

## Updates

`updates.js` fragt `releases/latest` bei GitHub ab und sucht den Installer für System und Prozessor. Selbst installiert
wird nur mit der SHA-256-Prüfsumme, die GitHub zu jeder Release-Datei liefert (`digest`); fehlt sie, öffnet sich der
Browser. `updater.js` lädt, prüft Größe und Prüfsumme und installiert – immer erst nach zwei Fragen
(laden? neu starten oder beim Beenden?). Bei der Neustart-Frage ist „Beim Beenden installieren“ vorgewählt,
damit ein versehentliches Return nichts neu startet.

- **macOS:** Squirrel (electron-updater) verlangt eine Apple-Signatur, die App ist nur ad-hoc signiert. Deshalb:
  DMG mit `hdiutil` einhängen, App mit `ditto` als versteckte `.… Update.app` neben die laufende kopieren,
  Version prüfen. Beim Beenden wartet ein kleines Shell-Skript, bis der Prozess weg ist, tauscht die Bundles per
  `mv` (geht das schief, bleibt die alte App) und startet auf Wunsch neu. Aus dem DMG, aus App Translocation
  oder ohne Schreibrecht: kein Selbst-Update, sondern Browser.
- **Windows:** `Setup.exe --updated /S [--force-run]` – der NSIS-Installer von electron-builder aktualisiert damit
  still die vorhandene Installation (pro Benutzer, keine Adminrechte). Der Build prüft das auf dem Windows-Runner.
- Ausprobiert am Mac: gebaute App mit Version 1.2.9 → Update auf das echte Release 1.3.0, beide Wege
  (sofort neu starten / beim Beenden).

## Name, Symbol, Einstellungen (ab 1.8)

- **Name:** „Cal-Nspire“ (`productName`), bis 1.7 „Nspire Datei-Manager“. Die `appId` bleibt gleich, damit Windows das
  Update über die vorhandene Installation legt und keine zweite App installiert.
- **Einstellungsordner:** Electron leitet `userData` vom Namen ab. `electron/umzug.js` kopiert beim ersten Start den
  alten Ordner (ohne Zwischenspeicher und Update-Reste), getestet in `tools/umzug-test.js`.
- **Updates über den Namenswechsel:** 1.7 sucht `Nspire-Datei-Manager-<version>-…`. Der Release-Ablauf lädt jeden
  Installer zusätzlich unter diesem Namen hoch; `updates.js` sucht zuerst `Cal-Nspire-…`, dann den alten Namen.
  Auf dem Mac legt der Austausch die App als `Cal-Nspire.app` ab, wenn dort noch nichts liegt. Der Build prüft unter
  Windows das Update von der echten 1.7.0 auf die neue Version.
- **Symbol:** gezeichnet in `tools/icon-svg.js`, gerendert mit `npx electron tools/make_icon.js` (mit `--preview`
  zusätzlich alle Grössen in `build/icon-preview`). Bis 32 px eine vereinfachte Zeichnung ohne Raster und Tasten.
  macOS: Fläche 824 px mit Rand und Schatten; Windows: fast randlos.
- **Einstellungen:** Fenster in der Oberfläche (`openSettings` in `index.html`), Befehle `settings`, `setSettings`,
  `openReleases`. Neu gespeichert wird nur `lastUpdateCheck`.

## Oberfläche

- Aufnahme: Chromium gibt MP4-Daten nur an Schlüsselbildern heraus, daher `videoKeyFrameIntervalDuration: 2000`.
- macOS: Fenstermaterial (`vibrancy`) hinter einer durchsichtigen Seite; ein eigenes „Liquid Glass“ von Apple bietet
  Electron nicht an, die Glasflächen sind mit CSS nachgebaut.
- Die Menüleiste von macOS schickt nur Befehlsnamen an die Oberfläche; ausgeführt wird alles dort (`C` in `index.html`).
- Ein aufwendigeres Hochrechnen des Bildes wurde ausprobiert und verworfen: Es sah schlechter aus als das
  jetzige Glätten.

## Testen

| Befehl | Braucht Rechner | Prüft |
|---|---|---|
| `npm test` | nein | Dateibefehle, Seitensortierer (Datei und Oberfläche), Formel → Tasten, Tastenfeld-Definition, Erkennung der TI-Software |
| `npm run test:calc` | ja | Übertragungen; hinterlässt auf dem Rechner eine Meldung „Document Deleted“ |
| `npm run test:usb` | ja | Freigabe des Anschlusses, Abbrüche |
| `npm run test:tns -- <Ordner>` | nein | Lesen/Schreiben echter `.tns`-Dateien (z. B. vom Rechner exportiert), ändert nichts |

Tests mit Tastendrücken nur durchführen, wenn auf dem Rechner kein ungespeichertes Dokument offen ist.

## Nicht getestet

- Selbst-Update unter Windows mit echtem Neustart (`--force-run`); im Build geprüft ist nur die stille Installation.

- Windows mit angeschlossenem Rechner (die Verbindung ohne USB-Reset ist am Mac getestet, siehe „Windows“)
- Abziehen des Kabels während einer Aufnahme
- Seitensortierer mit Dokumenten aus sehr alten Versionen (vor TIMLP0400) und mit Prüfungsmodus-Dokumenten
- Aufnahme bei minimiertem Fenster
