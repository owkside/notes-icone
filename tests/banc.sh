#!/usr/bin/env bash
# Banc d'essai : lance un GNOME Shell sans écran avec une COPIE de src/ et des notes
# factices. Rien n'est lu ni écrit dans ~/.local/share/notes-icone ni dans
# l'extension installée : XDG_DATA_HOME pointe vers un dossier neuf sous /tmp/notes-test/.
#
#   ./tests/banc.sh tests/scenarios/01-note-illisible
#
# Un scénario = deux fichiers :
#   <nom>.sh : prépare les notes factices dans $NOTES (variable fournie)
#   <nom>.js : étapes exécutées dans le Shell ; il dispose de b (le bouton),
#              step(ms, fn), log(texte), check(condition, texte), notifs (notifications reçues)
#              et termine par fin().
# Résultat : lignes OK / ECHEC ; code de sortie 1 s'il y a un ECHEC.
set -euo pipefail
cd "$(dirname "$0")/.."
SCEN=${1:?usage: tests/banc.sh tests/scenarios/<nom>}
RUN=/tmp/notes-test/run-$(date +%s%N)       # dossier neuf à chaque essai, rien n'est effacé
DATA=$RUN/data
EXT=$DATA/gnome-shell/extensions/notes-icone@owkside.github.io
export NOTES=$DATA/notes-icone/notes
mkdir -p "$EXT" "$NOTES/.sauvegardes" "$RUN/config"
cp src/* "$EXT/"
bash "$SCEN.sh"

# Le scénario est inséré dans enable(), juste après l'ajout du bouton dans la barre.
python3 -I - "$EXT/extension.js" "$SCEN.js" "$RUN/resultats.txt" <<'PY'
import sys, json
ext, scen, out = sys.argv[1:]
code = open(ext).read()
anchor = "Main.panel.addToStatusArea(this.uuid, this._button);"
assert code.count(anchor) == 1, "point d'insertion introuvable"
harness = """
        const _out = Gio.File.new_for_path(%s);
        const _lines = [];
        const log = m => {
            _lines.push(String(m));
            _out.replace_contents(new TextEncoder().encode(_lines.join('\\n') + '\\n'), null, false, 0, null);
        };
        const check = (ok, what) => log((ok ? 'OK     ' : 'ECHEC  ') + what);
        const b = this._button;
        const notifs = [];
        b._notify = (title, body) => notifs.push(`${title} | ${body}`);
        let _t = 0;
        const step = (ms, fn) => {
            _t += ms;
            GLib.timeout_add(GLib.PRIORITY_DEFAULT, _t, () => {
                Promise.resolve().then(fn).catch(e => log('ECHEC  exception : ' + e + '\\n' + e.stack));
                return GLib.SOURCE_REMOVE;
            });
        };
        const fin = () => step(500, () => global.context.terminate());
        step(7000, () => {});   // le Shell finit de démarrer
""" % json.dumps(out)
code = code.replace(anchor, anchor + harness + open(scen).read(), 1)
open(ext, 'w').write(code)
PY

XDG_DATA_HOME=$DATA XDG_CONFIG_HOME=$RUN/config timeout 90 dbus-run-session -- bash -c '
  gsettings set org.gnome.shell disable-user-extensions false
  gsettings set org.gnome.shell enabled-extensions "[\"notes-icone@owkside.github.io\"]"
  gnome-shell --headless --virtual-monitor 1280x800 --wayland-display "ni-$$"' > "$RUN/shell.log" 2>&1 || true

echo "== $(basename "$SCEN")  (dossier : $RUN)"
if [ ! -s "$RUN/resultats.txt" ]; then
  echo "ECHEC  aucun résultat (voir $RUN/shell.log)"
  grep -iE "notes-icone|JS ERROR|SyntaxError" "$RUN/shell.log" | head -20 || true
  exit 1
fi
cat "$RUN/resultats.txt"
grep -iE "notes-icone.*(impossible|error)|JS ERROR" "$RUN/shell.log" | sed 's/^/  journal : /' | head -10 || true
! grep -q '^ECHEC' "$RUN/resultats.txt"
