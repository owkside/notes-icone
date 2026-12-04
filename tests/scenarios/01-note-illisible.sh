# Une note lisible, et une note dont la lecture échoue (droits retirés : 000).
printf 'Texte lisible\n' > "$NOTES/Lisible.txt"
printf 'Contenu précieux à ne pas perdre\n' > "$NOTES/Illisible.txt"   # 35 octets (é et à : 2 octets)
chmod 000 "$NOTES/Illisible.txt"
