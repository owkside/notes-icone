// Supprimer une note envoie aussi ses copies de secours à la corbeille du système.
// Les copies déjà présentes (orphelines, archives) ne sont jamais déplacées.
const dir = b._dir;
const sauv = dir.get_child('.sauvegardes');
const archives = sauv.get_child('archives');
const corbeille = Gio.File.new_for_path(GLib.build_filenamev([dir.get_parent().get_parent().get_path(), 'fausse-corbeille']));
corbeille.make_directory_with_parents(null);
const jetes = [];   // chemins d'origine, dans l'ordre
// La vraie corbeille ne marche pas sous /tmp : on la remplace pour le test
b._trash = async file => {
    const rel = sauv.get_relative_path(file) ?? dir.get_relative_path(file);
    if (rel === 'Bloquée.txt' || (sauv.get_relative_path(file) === 'Tenace.txt'))
        throw new Error('corbeille indisponible (simulé)');
    await file.move_async(corbeille.get_child(`${jetes.length}-${file.get_basename()}`), 0, 0, null, null);
    jetes.push(file.get_path());
};
const existe = f => f.query_exists(null);
const lire = f => new TextDecoder().decode(f.load_contents(null)[1]);
const archive = archives.get_child('Vieille — supprimée le 2026-11-28 à 00h20.txt');
step(0, () => b.menu.open());
step(1500, () => {
    check(existe(sauv.get_child('Orpheline.txt')) && existe(archive) && lire(archive) === 'archive v12\n',
        'au démarrage, ni la copie orpheline ni les archives ne bougent');
    b._deleteNote(dir.get_child('Recette.txt'));
});
step(1500, () => {
    check(!existe(dir.get_child('Recette.txt')) && !existe(sauv.get_child('Recette.txt')) &&
        !existe(sauv.get_child('anciennes').get_child('Recette')),
        'la note, sa copie et son historique quittent le dossier');
    check(jetes.length === 3 && jetes[0].endsWith('/notes/Recette.txt') &&
        jetes[1].endsWith('/.sauvegardes/Recette.txt') && jetes[2].endsWith('/anciennes/Recette'),
        `tous les trois sont dans la corbeille (${jetes.map(p => p.split('/notes/')[1]).join(', ')})`);
    check(lire(corbeille.get_child('1-Recette.txt')) === 'ancien texte effacé de Recette\n', 'la copie est intacte dans la corbeille');
    const e = archives.enumerate_children('standard::name', 0, null);
    let n = 0;
    while (e.next_file(null)) n++;
    check(n === 1, `rien de nouveau dans archives/ (${n} fichier)`);
    b._newNote();
});
step(1500, () => b._entry.set_text('Recette\nnouvelle version\n'));
step(1500, () => b._showList());
step(1500, () => {
    check(existe(dir.get_child('Recette.txt')), 'une nouvelle note peut reprendre le nom libéré');
    b._openNote(dir.get_child('Recette.txt'));
});
step(1500, () => b._restore());
step(1500, () => {
    check(b._entry.get_text() === 'Recette\nnouvelle version\n', `« Restaurer » ne ramène pas l'ancien texte (« ${b._entry.get_text().trim()} »)`);
    b._showList();
});
step(1500, () => b._renameNote(dir.get_child('Divers.txt'), 'Orpheline'));
step(1500, () => {
    check(existe(dir.get_child('Orpheline (2).txt')) && !existe(dir.get_child('Orpheline.txt')),
        'le nom d\'une copie orpheline reste réservé : la note devient « Orpheline (2) »');
    check(existe(sauv.get_child('Orpheline.txt')) && lire(sauv.get_child('Orpheline.txt')) === 'vieux texte orphelin\n',
        "la copie orpheline n'a pas bougé");
    b._deleteNote(dir.get_child('Bloquée.txt'));
});
step(1500, () => {
    check(existe(dir.get_child('Bloquée.txt')) && existe(sauv.get_child('Bloquée.txt')),
        'si la corbeille échoue, ni la note ni sa copie ne bougent');
    check(notifs.some(n => /^Note non supprimée : « Bloquée »/.test(n)), `échec de suppression signalé (${notifs.join(' / ') || 'aucune'})`);
    notifs.length = 0;
    b._deleteNote(dir.get_child('Tenace.txt'));
});
step(1500, () => {
    check(!existe(dir.get_child('Tenace.txt')) && existe(sauv.get_child('Tenace.txt')),
        'copie refusée par la corbeille : la note part, la copie reste');
    check(notifs.some(n => /Copie de secours de « Tenace » restée en place/.test(n) && /Tenace \(2\)/.test(n)),
        `échec signalé (${notifs.join(' / ') || 'aucune'})`);
    fin();
});
