#!/usr/bin/env bash
# Vérifie la syntaxe de src/extension.js avec gjs (node n'est pas nécessaire).
# Le module n'est PAS exécuté : les imports sont retirés et le code est seulement
# compilé par le moteur JavaScript de GNOME (SpiderMonkey).
set -euo pipefail
cd "$(dirname "$0")/.."
src=$(sed -E -e 's/^import .*$//' -e 's/^export default class/class/' src/extension.js)
SRC="$src" gjs -c '
const code = imports.gi.GLib.getenv("SRC");
try {
    new Function(code);   // compile sans exécuter
    print("Syntaxe OK : src/extension.js");
} catch (e) {
    printerr(`Erreur de syntaxe : ${e.message} (ligne ${e.lineNumber})`);
    imports.system.exit(1);
}'
