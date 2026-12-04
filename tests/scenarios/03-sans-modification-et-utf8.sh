# Une note UTF-8 normale, et une note en Latin-1 (« café » avec é = octet E9).
printf 'Stable\nne pas réécrire\n' > "$NOTES/Stable.txt"
printf 'caf\xe9 cr\xe8me\n' > "$NOTES/Latin1.txt"   # 12 octets, invalide en UTF-8
