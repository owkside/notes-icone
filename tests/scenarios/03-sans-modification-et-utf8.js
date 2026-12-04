// Ouvrir puis refermer sans rien changer ne réécrit pas la note ;
// un fichier qui n'est pas en UTF-8 n'est ni ouvert ni modifié.
const stable = b._dir.get_child('Stable.txt');
const latin1 = b._dir.get_child('Latin1.txt');
const mtime = f => f.query_info('time::modified', 0, null).get_modification_date_time().to_unix();
const octets = f => [...f.load_contents(null)[1]].join(',');
const latin1Avant = octets(latin1);
const stableAvant = mtime(stable);
step(0, () => b.menu.open());
step(1500, () => b._openNote(stable));
step(1500, () => {
    check(b._editorItem.visible && b._entry.get_text() === 'Stable\nne pas réécrire\n', 'la note UTF-8 s\'ouvre');
    b._showList();
});
step(1500, () => {
    check(mtime(stable) === stableAvant, 'ouverte puis refermée sans changement : pas réécrite (date inchangée)');
    b._openNote(latin1);
});
step(1500, () => {
    check(!b._editorItem.visible, "le fichier Latin-1 n'est pas ouvert dans l'éditeur");
    check(notifs.some(n => /UTF-8/.test(n)), `l'utilisateur est prévenu (${notifs.join(' / ') || 'aucune notification'})`);
    b.menu.close();
});
step(1500, () => {
    check(octets(latin1) === latin1Avant, 'le fichier Latin-1 est intact, octet pour octet');
    b.menu.open();
});
step(1500, () => {
    const libelles = b._listBox.get_children().flatMap(r => r.get_children())
        .flatMap(c => c.get_child?.()?.get_children?.() ?? []).map(l => l.text ?? '');
    check(libelles.some(t => /UTF-8/.test(t)), `la liste dit pourquoi elle n'est pas ouverte (${libelles.filter(Boolean).join(' / ')})`);
    fin();
});
