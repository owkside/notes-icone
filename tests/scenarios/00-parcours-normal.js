// Parcours normal : rien ne doit avoir changé pour l'utilisateur.
const existe = nom => b._dir.get_child(nom).query_exists(null);
const lire = nom => new TextDecoder().decode(b._dir.get_child(nom).load_contents(null)[1]);
step(0, () => b.menu.open());
step(1500, () => {
    check(b._notes.length === 1 && b._notes[0].title === 'Courses', 'la note existante est listée');
    b._newNote();   // nouvelle note laissée vide
});
step(1500, () => {
    check(b._editorItem.visible && existe('Nouvelle note.txt'), 'une nouvelle note vide est créée et ouverte');
    b._showList();
});
step(1500, () => {
    check(!existe('Nouvelle note.txt'), 'une nouvelle note restée vide disparaît en revenant à la liste');
    b._newNote();
});
step(1500, () => {
    b._entry.set_text('Idées\nune idée');
});
step(1500, () => b._showList());
step(1500, () => {
    check(existe('Idées.txt') && lire('Idées.txt') === 'Idées\nune idée', 'une nouvelle note écrite prend le nom de sa 1re ligne');
    b._openNote(b._dir.get_child('Courses.txt'));
});
step(1500, () => {
    check(b._entry.get_text() === 'Courses\nlait\n', 'le texte d\'une note existante est affiché');
    b._entry.set_text('Courses\nlait\npain\n');
});
step(1500, () => {
    check(lire('Courses.txt') === 'Courses\nlait\npain\n', 'la modification est sauvegardée automatiquement (500 ms)');
    b.menu.close();
});
step(1500, () => b.menu.open());
step(1500, () => {
    const note = b._notes.find(n => n.title === 'Courses');
    b._renameNote(note.file, 'Liste de courses');
});
step(1500, () => {
    check(existe('Liste de courses.txt') && !existe('Courses.txt'), 'le renommage déplace le fichier');
    fin();
});
