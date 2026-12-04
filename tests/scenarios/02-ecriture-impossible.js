// Écriture impossible (dossier en lecture seule, même chemin de code qu'un disque plein) :
// l'utilisateur doit être prévenu, et rien ne doit être perdu ni supprimé.
const dir = b._dir;
const note = dir.get_child('Projet.txt');
const lire = () => new TextDecoder().decode(note.load_contents(null)[1]);
const droits = mode => dir.set_attribute_uint32('unix::mode', mode, 0, null);
let pressePapiers = null;
let avant = 0;
step(0, () => b.menu.open());
step(1500, () => b._openNote(note));
step(1500, () => {
    droits(0o555);   // lecture seule
    b._entry.set_text('Version tapée, pas encore sauvegardée\n');
});
step(1500, () => {
    check(notifs.some(n => /non sauvegardée/i.test(n)), `notification d'échec (${notifs.join(' / ') || 'aucune'})`);
    check(/non sauvegardée/i.test(b._toolbarLabel.text), `état affiché dans la barre (« ${b._toolbarLabel.text} »)`);
    avant = notifs.length;
    b._entry.set_text('Version tapée, encore modifiée\n');
});
step(1500, () => {
    check(notifs.length === avant, 'pas de nouvelle notification à chaque frappe');
    b._showList();
});
step(1500, () => {
    St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (_c, t) => { pressePapiers = t; });
    check(note.query_exists(null) && lire() === 'Version sur le disque\n', 'le fichier existe toujours avec son ancien contenu');
});
step(1000, () => {
    check(pressePapiers === 'Version tapée, encore modifiée\n', `texte non sauvegardé copié dans le presse-papiers (« ${pressePapiers} »)`);
    droits(0o755);   // le problème est résolu
    b._openNote(note);
});
step(1500, () => {
    b._entry.set_text('Version finale\n');
});
step(1500, () => {
    check(lire() === 'Version finale\n', 'la sauvegarde reprend une fois le problème résolu');
    check(notifs.some(n => /rétablie/i.test(n)), 'notification « sauvegarde rétablie »');
    fin();
});
