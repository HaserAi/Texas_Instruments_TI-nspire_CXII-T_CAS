#!/bin/bash
# Testet die Brücke der fertigen App mit einem Wegwerf-Ordner (echte Dateien bleiben unberührt).
set -euo pipefail
cd "$(dirname "$0")/.."
T=$(mktemp -d)
mkdir -p "$T/Mathe" "$T/Physik"
printf 'a' > "$T/Mathe/Funktionen.tns"; printf 'bb' > "$T/Notizen.tns"
export NSPIRE_SELFTEST_ROOT="$T"
export NSPIRE_SELFTEST_JS='
  const R = (await api("root")).path, out = [];
  const names = async p => (await api("list", {path:p})).map(i => i.name + (i.dir ? "/" + i.count : "")).sort().join(",");
  out.push("root=" + await names(R));
  const nf = await api("mkdir", {parent:R, name:"Neuer Ordner"});
  const rn = await api("rename", {path:nf, name:"Vorlagen"});
  await api("move", {paths:[R + "/Notizen.tns"], dest:rn});
  await api("copy", {paths:[R + "/Mathe/Funktionen.tns"], dest:R + "/Mathe"});
  await api("importData", {dest:R + "/Physik", name:"neu.tns", data:btoa("hallo")});
  out.push("after=" + await names(R) + " | Vorlagen=" + await names(rn) + " | Mathe=" + await names(R + "/Mathe") + " | Physik=" + await names(R + "/Physik"));
  try { await api("move", {paths:[R + "/Mathe"], dest:R + "/Mathe"}); out.push("self-move NOT blocked"); } catch (e) { out.push("self-move blocked: " + e.message); }
  try { await api("list", {path:"/etc"}); out.push("outside NOT blocked"); } catch (e) { out.push("outside blocked: " + e.message); }
  return out.join("\n");'
"build/Nspire Datei-Manager.app/Contents/MacOS/NspireDateiManager"
rm -rf "$T"
