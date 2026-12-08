# Nspire Datei-Manager

Eigene App zum Verwalten von TI-Nspire-Dateien (`.tns` usw.) auf dem Computer, gedacht für den
**TI-Nspire CX II-T CAS**. Die Oberfläche ist an die alte *TI-Nspire Computer Link Software* angelehnt.

Die Verbindung zum Rechner selbst übernimmt weiterhin die TI-Nspire CX CAS Schüler-Software.
Diese App kümmert sich um das Ordnen der Dateien auf dem Computer.

## Funktionen

- Startet im TI-Ordner `Dokumente/TI-Nspire CX`; anderer Arbeitsordner über „Ordner wählen“
- Ordnerbaum, Dateiliste mit Name, Typ, Größe, Datum; Sortieren und Suchen
- Verschieben per Ziehen und Ablegen (⌥ gedrückt = kopieren), Ausschneiden/Kopieren/Einfügen, Duplizieren
- Neuer Ordner, Umbenennen (F2), Löschen in den Papierkorb
- Importieren (auch per Ziehen aus dem Finder) und Exportieren
- Doppelklick öffnet `.tns`-Dateien in der TI-Nspire-Software

## Aufbau

| Datei | Inhalt |
|---|---|
| `src/index.html` | Komplette Oberfläche (HTML/CSS/JS). Läuft im Browser auch im Demo-Modus. |
| `src/main.swift` | Native macOS-Hülle (WKWebView) mit den Dateibefehlen |
| `build.sh` | Baut `build/Nspire Datei-Manager.app` |
| `tools/` | App-Symbol und Selbsttest |

## Mac-App bauen

Benötigt die Xcode Command Line Tools (`xcode-select --install`).

```bash
./build.sh
open "build/Nspire Datei-Manager.app"
```
