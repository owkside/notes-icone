# « Liste » : note normale, sans copie. Deux notes à nom technique (ancien format) :
# note-5 a une copie de secours (elle garde son nom), note-6 n'en a pas (renommée).
printf 'v0\n' > "$NOTES/Liste.txt"
printf 'Technique avec copie\n' > "$NOTES/note-5.txt"
printf 'copie de note-5\n' > "$NOTES/.sauvegardes/note-5.txt"
printf 'Technique sans copie\n' > "$NOTES/note-6.txt"
