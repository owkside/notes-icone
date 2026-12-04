# « Mémo » a une copie de secours en Latin-1 (é = octet E9 seul) : invalide en UTF-8.
printf 'Mémo actuel\n' > "$NOTES/Mémo.txt"
printf 'ancien m\xe9mo\n' > "$NOTES/.sauvegardes/Mémo.txt"
