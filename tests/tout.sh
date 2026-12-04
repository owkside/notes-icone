#!/usr/bin/env bash
# Lance la vérification de syntaxe puis tous les scénarios du banc d'essai.
cd "$(dirname "$0")/.."
./tests/verifier-syntaxe.sh || exit 1
echec=0
for s in tests/scenarios/*.js; do
  ./tests/banc.sh "${s%.js}" || echec=1
done
[ $echec = 0 ] && echo "== Tous les scénarios sont passés." || echo "== AU MOINS UN SCÉNARIO A ÉCHOUÉ."
exit $echec
