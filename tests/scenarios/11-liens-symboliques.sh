# Un fichier hors du dossier des notes, et des liens symboliques qui y mènent :
# « Lien » (note), « Cassé » (lien vers rien), et la copie de secours de « Normale ».
printf 'secret hors du dossier\n' > "$NOTES/../../dehors.txt"
ln -s ../../dehors.txt "$NOTES/Lien.txt"
ln -s ../../inexistant.txt "$NOTES/Cassé.txt"
printf 'Normale\n' > "$NOTES/Normale.txt"
ln -s ../../../dehors.txt "$NOTES/.sauvegardes/Normale.txt"
printf 'Divers\n' > "$NOTES/Divers.txt"
