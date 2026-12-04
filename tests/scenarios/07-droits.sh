# Notes créées par une ancienne version, avec des droits trop ouverts (644 / 755),
# et un lien symbolique vers un fichier extérieur (ses droits ne doivent pas changer).
umask 022
printf 'Ancienne\n' > "$NOTES/Ancienne.txt"
printf 'copie\n' > "$NOTES/.sauvegardes/Ancienne.txt"
mkdir -p "$NOTES/.sauvegardes/archives"
printf 'archive\n' > "$NOTES/.sauvegardes/archives/Vieille — supprimée.txt"
printf 'ancien format\n' > "$NOTES/../notes.txt"
printf 'dehors\n' > "$NOTES/../../dehors.txt"
chmod 644 "$NOTES/../../dehors.txt"
ln -s ../../dehors.txt "$NOTES/Lien.txt"
chmod 755 "$NOTES" "$NOTES/.." "$NOTES/.sauvegardes" "$NOTES/.sauvegardes/archives"
printf 'lecture seule\n' > "$NOTES/Verrouillée.txt"
chmod 444 "$NOTES/Verrouillée.txt"
