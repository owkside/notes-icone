// Les liens symboliques ne sont jamais suivis : ni lus, ni affichés, ni écrits, ni remplacés.
const dir = b._dir;
const dehors = dir.get_parent().get_parent().get_child('dehors.txt');
const lire = f => new TextDecoder().decode(f.load_contents(null)[1]);
const estLien = f => f.query_info('standard::type', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null)
    .get_file_type() === Gio.FileType.SYMBOLIC_LINK;
const ligne = titre => b._listBox.get_children().find(r => r.get_children()[0]?.accessible_name === titre);
const textes = r => (r?.get_children()[0]?.get_child()?.get_children() ?? []).map(l => l.text);
step(0, () => b.menu.open());
step(1500, () => {
    const lien = b._notes.find(n => n.title === 'Lien');
    check(lien && lien.error && lien.content === '', 'la note-lien est listée sans son contenu');
    check(textes(ligne('Lien')).some(t => /Lien symbolique/.test(t)), `la liste dit pourquoi (${textes(ligne('Lien')).join(' / ')})`);
    check(ligne('Lien')?.get_children().length === 1, 'ni Renommer ni Corbeille sur un lien');
    b._search.set_text('secret');
});
step(800, () => {
    check(b._shown.length === 0, `la recherche ne trouve pas le contenu du fichier extérieur (${b._shown.map(n => n.title).join(', ')})`);
    b._search.set_text('');
    b._openNote(dir.get_child('Lien.txt'));
});
step(1500, () => {
    check(!b._editorItem.visible, "l'éditeur ne s'ouvre pas sur un lien");
    check(notifs.some(n => /Lien symbolique/.test(n)), `l'utilisateur est prévenu (${notifs.join(' / ') || 'aucune'})`);
    notifs.length = 0;
    b._openNote(dir.get_child('Normale.txt'));
});
step(1500, () => b._restore());
step(1500, () => {
    check(b._entry.get_text() === 'Normale\n', '« Restaurer » refuse une copie de secours qui est un lien');
    check(notifs.some(n => /^Copie de secours non restaurée/.test(n)), `refus signalé (${notifs.join(' / ') || 'aucune'})`);
    b._showList();
});
step(1500, () => b._renameNote(dir.get_child('Divers.txt'), 'Cassé'));
step(1500, () => {
    check(dir.get_child('Cassé (2).txt').query_exists(null), 'un lien cassé garde son nom : la note devient « Cassé (2) »');
    check(estLien(dir.get_child('Lien.txt')) && estLien(dir.get_child('Cassé.txt')) &&
        estLien(dir.get_child('.sauvegardes').get_child('Normale.txt')), 'les trois liens sont toujours des liens');
    check(lire(dehors) === 'secret hors du dossier\n', "le fichier extérieur n'a pas changé");
    fin();
});
