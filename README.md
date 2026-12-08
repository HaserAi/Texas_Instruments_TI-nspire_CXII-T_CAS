# Nspire Datei-Manager

Eigene App für **macOS und Windows**, mit der du TI-Nspire-Dateien (`.tns` usw.) auf dem Computer verwaltest.
Gedacht für den **TI-Nspire CX II-T CAS**. Die Oberfläche ist an die alte *TI-Nspire Computer Link Software* angelehnt.

Die Verbindung zum Rechner übernimmt weiterhin die TI-Nspire CX CAS Schüler-Software.
Diese App kümmert sich um das Ordnen der Dateien auf dem Computer.

## Installieren

Die Installer findest du unter **[Releases](../../releases)**:

| System | Datei |
|---|---|
| Mac mit Apple-Chip (M1–M4) | `Nspire-Datei-Manager-<version>-mac-arm64.dmg` |
| Mac mit Intel-Chip | `Nspire-Datei-Manager-<version>-mac-x64.dmg` |
| Windows 10/11 | `Nspire-Datei-Manager-<version>-win-x64.exe` |

**Mac:** DMG öffnen und die App in den Ordner „Programme“ ziehen. Die App ist nicht bei Apple registriert,
deshalb blockiert macOS sie beim ersten Start: *Systemeinstellungen → Datenschutz & Sicherheit → „Dennoch öffnen“*.

**Windows:** Installer starten. Erscheint „Der Computer wurde durch Windows geschützt“, auf
*„Weitere Informationen“ → „Trotzdem ausführen“* klicken. Danach gibt es eine Verknüpfung im Startmenü und auf dem Desktop.

## Funktionen

- Startet im TI-Ordner `Dokumente/TI-Nspire CX`; anderer Arbeitsordner über „Ordner wählen“
- Ordnerbaum, Dateiliste mit Name, Typ, Größe, Datum; Sortieren und Suchen
- Verschieben per Ziehen und Ablegen (Mac: ⌥, Windows: Strg gedrückt = kopieren)
- Ausschneiden/Kopieren/Einfügen, Duplizieren, Neuer Ordner, Umbenennen (F2)
- Löschen in den Papierkorb
- Importieren (auch Dateien und Ordner per Ziehen aus Finder/Explorer) und Exportieren
- Doppelklick öffnet `.tns`-Dateien in der TI-Nspire-Software

## Entwickeln

Benötigt [Node.js](https://nodejs.org) 20 oder neuer.

```bash
npm install
npm start            # App starten
npm test             # Selbsttest der Dateibefehle mit einem Wegwerf-Ordner
npm run dist:mac     # DMGs bauen (nur auf einem Mac)
npm run dist:win     # Windows-Installer bauen (am besten auf Windows)
```

| Datei | Inhalt |
|---|---|
| `src/index.html` | Komplette Oberfläche (HTML/CSS/JS). Im Browser geöffnet läuft sie im Demo-Modus. |
| `electron/main.js` | Dateibefehle (Auflisten, Verschieben, Kopieren, Papierkorb …) und Fenster |
| `electron/preload.js` | Sichere Verbindung zwischen Oberfläche und Dateibefehlen |
| `.github/workflows/build.yml` | Baut die Installer automatisch auf GitHub |

## Neue Version veröffentlichen

Version in `package.json` erhöhen, dann:

```bash
git tag v1.0.1
git push origin v1.0.1
```

GitHub baut dann die Installer für Mac und Windows und legt ein neues Release an.
