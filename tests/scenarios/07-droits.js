// Dossiers en 0700, fichiers en 0600 : corrigés au démarrage, puis gardés à chaque écriture.
const dir = b._dir;
const sauv = dir.get_child('.sauvegardes');
const mode = f => f.query_info('unix::mode', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, null)
    .get_attribute_uint32('unix::mode') & 0o7777;
const oct = m => m.toString(8);
const lire = f => new TextDecoder().decode(f.load_contents(null)[1]);
const dehors = dir.get_parent().get_parent().get_child('dehors.txt');
step(0, () => b.menu.open());
step(1500, () => {
    for (const d of [dir.get_parent(), dir, sauv, sauv.get_child('archives')])
        check(mode(d) === 0o700, `dossier ${d.get_basename()} en 700 (${oct(mode(d))})`);
    for (const f of [dir.get_child('Ancienne.txt'), sauv.get_child('Ancienne.txt'),
        sauv.get_child('archives').get_child('Vieille — supprimée.txt'), dir.get_parent().get_child('notes.txt')])
        check(mode(f) === 0o600, `fichier ${f.get_basename()} en 600 (${oct(mode(f))})`);
    check(mode(dir.get_child('Verrouillée.txt')) === 0o400, `aucun droit ajouté : 444 → 400 (${oct(mode(dir.get_child('Verrouillée.txt')))})`);
    check(mode(dehors) === 0o644 && lire(dehors) === 'dehors\n', "la cible d'un lien symbolique n'est pas touchée");
    check(lire(sauv.get_child('archives').get_child('Vieille — supprimée.txt')) === 'archive\n', 'les archives restent en place');
    b._openNote(dir.get_child('Ancienne.txt'));
});
step(1500, () => b._entry.set_text('Ancienne\nmodifiée\n'));
step(1500, () => {
    check(mode(dir.get_child('Ancienne.txt')) === 0o600, `après sauvegarde : toujours 600 (${oct(mode(dir.get_child('Ancienne.txt')))})`);
    b._clear();
});
step(1500, () => {
    check(mode(sauv.get_child('Ancienne.txt')) === 0o600, `copie de secours en 600 (${oct(mode(sauv.get_child('Ancienne.txt')))})`);
    b._showList();
});
step(1500, () => b._newNote());
step(1500, () => {
    const f = b._file;
    check(f && mode(f) === 0o600, `nouvelle note créée en 600 (${f ? oct(mode(f)) : 'pas de note'})`);
    b._entry.set_text('Toute neuve\n');
});
step(1500, () => b._showList());
step(1500, () => {
    const f = dir.get_child('Toute neuve.txt');
    check(f.query_exists(null) && mode(f) === 0o600, 'renommée en quittant : toujours 600');
    // Dossier créé par l'extension : directement en 700
    b._mkdir(sauv.get_child('neuf')).then(() =>
        check(mode(sauv.get_child('neuf')) === 0o700, `dossier créé en 700 (${oct(mode(sauv.get_child('neuf')))})`));
    fin();
});
