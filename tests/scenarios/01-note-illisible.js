// Ouvrir une note illisible puis fermer le menu ne doit ni la vider ni la supprimer.
const illisible = b._dir.get_child('Illisible.txt');
const mtime = () => {
    try {
        return illisible.query_info('time::modified', 0, null).get_modification_date_time().to_unix();
    } catch (e) {
        return -1;
    }
};
const mtimeAvant = mtime();
const taille = () => {
    try {
        return illisible.query_info('standard::size', 0, null).get_size();
    } catch (e) {
        return -1;   // fichier supprimé
    }
};
step(0, () => b.menu.open());
step(1500, () => {
    const note = b._notes.find(n => n.title === 'Illisible');
    check(note !== undefined, 'la note illisible apparaît dans la liste');
    b._openNote(illisible);
});
step(1500, () => {
    check(!b._editorItem.visible, "l'éditeur ne s'ouvre pas sur une note illisible");
    check(notifs.some(n => /illisible/i.test(n)), `l'utilisateur est prévenu (${notifs.join(' / ') || 'aucune notification'})`);
    b.menu.close();
});
step(1500, () => {
    check(taille() === 35, `le fichier n'est ni vidé ni supprimé (taille : ${taille()} octets, attendu 35)`);
    check(mtime() === mtimeAvant, 'le fichier n\'a pas été réécrit (date de modification inchangée)');
    b.menu.open();
});
step(1500, () => {
    const libelles = b._listBox.get_children().flatMap(r => r.get_children())
        .flatMap(c => c.get_child?.()?.get_children?.() ?? []).map(l => l.text ?? '');
    check(libelles.some(t => /illisible/i.test(t)), `la liste la signale comme illisible (${libelles.join(' / ')})`);
    const ligne = b._listBox.get_children().find(r => r.get_children()[0]?.accessible_name === 'Illisible');
    const actions = ligne ? ligne.get_children().slice(1).map(c => c.accessible_name) : ['ligne introuvable'];
    check(actions.length === 0, `ni Renommer ni Corbeille sur une note illisible (${actions.join(', ') || 'aucun bouton'})`);
    const lisible = b._listBox.get_children().find(r => r.get_children()[0]?.accessible_name === 'Lisible');
    check(lisible && lisible.get_children().length === 3, 'une note lisible garde ses deux boutons');
    // Témoin : la note lisible s'ouvre toujours normalement
    b._openNote(b._dir.get_child('Lisible.txt'));
});
step(1500, () => {
    check(b._editorItem.visible && b._entry.get_text() === 'Texte lisible\n', 'une note lisible s\'ouvre normalement');
    fin();
});
