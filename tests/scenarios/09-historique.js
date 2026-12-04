// « Nettoyer » garde les 5 dernières copies ; au-delà, la plus ancienne va à la corbeille.
const dir = b._dir;
const sauv = dir.get_child('.sauvegardes');
const corbeille = Gio.File.new_for_path(GLib.build_filenamev([dir.get_parent().get_parent().get_path(), 'fausse-corbeille']));
corbeille.make_directory_with_parents(null);
const jetes = [];
b._trash = async file => {
    const dest = corbeille.get_child(`${jetes.length}-${file.get_basename()}`);
    await file.move_async(dest, 0, 0, null, null);
    jetes.push(dest);
};
const existe = f => f.query_exists(null);
const lire = f => existe(f) ? new TextDecoder().decode(f.load_contents(null)[1]) : '(absent)';
const historique = nom => {
    const a = sauv.get_child('anciennes').get_child(nom);
    return [lire(sauv.get_child(`${nom}.txt`)), ...[2, 3, 4, 5].map(i => lire(a.get_child(`${i}.txt`)))];
};
step(0, () => {
    check(existe(dir.get_child('note-5.txt')) && lire(sauv.get_child('note-5.txt')) === 'copie de note-5\n',
        'au démarrage, une note technique qui a une copie garde son nom (copie non déplacée)');
    check(!existe(dir.get_child('note-6.txt')) && existe(dir.get_child('Technique sans copie.txt')),
        'une note technique sans copie prend le nom de sa 1re ligne');
    b.menu.open();
});
step(1500, () => b._openNote(dir.get_child('Liste.txt')));
for (let v = 1; v <= 7; v++) {
    step(700, () => b._entry.set_text(`v${v}\n`));
    step(700, () => b._clear());
}
step(1500, () => {
    const h = historique('Liste');
    check(h.join('') === 'v7\nv6\nv5\nv4\nv3\n', `5 copies, de la plus récente à la plus ancienne (${h.map(t => t.trim()).join(', ')})`);
    check(jetes.length === 2 && lire(jetes[0]) === 'v1\n' && lire(jetes[1]) === 'v2\n',
        `les plus anciennes sont dans la corbeille, pas effacées (${jetes.map(f => lire(f).trim()).join(', ')})`);
    b._restore();
});
step(1500, () => {
    check(b._entry.get_text() === 'v7\n', '« Restaurer » ramène la copie la plus récente');
    check(lire(sauv.get_child('Liste.txt')) === 'v7\n', 'champ vide au moment de « Restaurer » : la copie est gardée telle quelle');
    b._showList();
});
step(1500, () => b._renameNote(dir.get_child('Liste.txt'), 'Courses'));
step(1500, () => {
    const h = historique('Courses');
    check(existe(dir.get_child('Courses.txt')) && h[1] === 'v6\n' && h[4] === 'v3\n' &&
        !existe(sauv.get_child('anciennes').get_child('Liste')),
        `renommer : l'historique suit la note (${h.map(t => t.trim()).join(', ')})`);
    fin();
});
