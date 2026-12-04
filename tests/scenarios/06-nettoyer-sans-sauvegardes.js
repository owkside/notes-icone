// « Nettoyer » et « Restaurer » n'effacent jamais un texte dont la copie de secours
// n'a pas pu être écrite.
const dir = b._dir;
const sauv = dir.get_child('.sauvegardes');
const note = dir.get_child('Précieux.txt');
const lire = f => new TextDecoder().decode(f.load_contents(null)[1]);
const vider = d => {
    const e = d.enumerate_children('standard::name', 0, null);
    for (let i = e.next_file(null); i; i = e.next_file(null))
        d.get_child(i.get_name()).delete(null);
    d.delete(null);
};
step(0, () => b.menu.open());
step(1500, () => b._openNote(note));
step(1500, () => {
    // 1) Dossier .sauvegardes/ absent : il est recréé, la copie est écrite, puis le texte effacé
    vider(sauv);
    b._clear();
});
step(1500, () => {
    check(sauv.query_exists(null), 'le dossier .sauvegardes/ absent est recréé');
    check(sauv.get_child('Précieux.txt').query_exists(null) &&
        lire(sauv.get_child('Précieux.txt')) === 'Texte précieux\nligne 2\n', 'la copie de secours contient le texte effacé');
    check(b._entry.get_text() === '' && lire(note) === '', 'la note est nettoyée');
    b._restore();
});
step(1500, () => {
    check(lire(note) === 'Texte précieux\nligne 2\n', '« Restaurer » ramène le texte');
    // 2) Copie impossible : .sauvegardes est un fichier, pas un dossier
    vider(sauv);
    sauv.replace_contents(new TextEncoder().encode('pas un dossier\n'), null, false, 0, null);
    notifs.length = 0;
    b._clear();
});
step(1500, () => {
    check(b._entry.get_text() === 'Texte précieux\nligne 2\n', `le texte reste dans le champ (« ${b._entry.get_text().trim()} »)`);
    check(lire(note) === 'Texte précieux\nligne 2\n', 'le texte reste sur le disque');
    check(notifs.some(n => /^Note non nettoyée : « Précieux »/.test(n) && /n'a donc pas été effacé/.test(n)),
        `notification claire (${notifs.join(' / ') || 'aucune'})`);
    check(!notifs.some(n => /reste affiché|non sauvegardée/i.test(n)), 'pas de message trompeur');
    // 3) « Restaurer » : la copie existe mais ne peut pas être réécrite (dossier en lecture seule)
    sauv.delete(null);
    sauv.make_directory(null);
    sauv.get_child('Précieux.txt').replace_contents(new TextEncoder().encode('ancienne version\n'), null, false, 0, null);
    sauv.set_attribute_uint32('unix::mode', 0o555, 0, null);
    notifs.length = 0;
    b._restore();
});
step(1500, () => {
    check(b._entry.get_text() === 'Texte précieux\nligne 2\n' && lire(note) === 'Texte précieux\nligne 2\n',
        "« Restaurer » ne remplace pas le texte si la copie ne peut pas être écrite");
    check(lire(sauv.get_child('Précieux.txt')) === 'ancienne version\n', 'la copie de secours est intacte');
    check(notifs.some(n => /^Note non restaurée/.test(n)), `notification claire (${notifs.join(' / ') || 'aucune'})`);
    sauv.set_attribute_uint32('unix::mode', 0o755, 0, null);
    fin();
});
