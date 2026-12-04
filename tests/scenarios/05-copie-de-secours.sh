# « Recette » avec sa copie de secours et un historique (anciennes/Recette/2.txt) ;
# une copie orpheline « Orpheline » et une archive d'une ancienne version : jamais déplacées ;
# « Bloquée » : sa mise à la corbeille échouera ; « Tenace » : seule sa copie refusera.
printf 'Recette\nversion actuelle\n' > "$NOTES/Recette.txt"
printf 'ancien texte effacé de Recette\n' > "$NOTES/.sauvegardes/Recette.txt"
mkdir -p "$NOTES/.sauvegardes/anciennes/Recette" "$NOTES/.sauvegardes/archives"
printf 'texte encore plus ancien\n' > "$NOTES/.sauvegardes/anciennes/Recette/2.txt"
printf 'vieux texte orphelin\n' > "$NOTES/.sauvegardes/Orpheline.txt"
printf 'archive v12\n' > "$NOTES/.sauvegardes/archives/Vieille — supprimée le 2026-11-28 à 00h20.txt"
printf 'Bloquée\n' > "$NOTES/Bloquée.txt"
printf 'copie de Bloquée\n' > "$NOTES/.sauvegardes/Bloquée.txt"
printf 'Tenace\n' > "$NOTES/Tenace.txt"
printf 'copie de Tenace\n' > "$NOTES/.sauvegardes/Tenace.txt"
printf 'Divers\n' > "$NOTES/Divers.txt"
