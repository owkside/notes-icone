#!/usr/bin/env bash
# Fabrique le zip installable de la version actuelle de src/, dans dist/.
#
#   ./outils/fabriquer-zip.sh
#
# Puis, pour l'installer (déconnexion/reconnexion nécessaire sous Wayland) :
#   gnome-extensions install --force dist/<uuid>.shell-extension.zip
#   gnome-extensions enable <uuid>
#
# Le script ne touche ni à l'extension installée ni aux notes.
set -euo pipefail
cd "$(dirname "$0")/.."

./tests/verifier-syntaxe.sh

mkdir -p dist
gnome-extensions pack src \
  --extra-source=stylesheet-dark.css \
  --extra-source=stylesheet-light.css \
  --out-dir=dist --force

uuid=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["uuid"])' src/metadata.json)
zip="dist/$uuid.shell-extension.zip"
echo "Zip : $zip"
python3 -I -c 'import zipfile,sys; [print("  " + n) for n in zipfile.ZipFile(sys.argv[1]).namelist()]' "$zip"
