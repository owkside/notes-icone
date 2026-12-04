// Au-delà de 65 534 octets (capacité du champ de texte de GNOME), une note n'est ni ouverte
// ni modifiée (elle serait coupée) ; en dessous, elle s'ouvre en entier.
const gros = b._dir.get_child('Gros.txt');
const info = f => f.query_info('standard::size,time::modified', 0, null);
const avant = info(gros);
step(0, () => b.menu.open());
step(2000, () => b._openNote(gros));
step(2000, () => {
    check(!b._editorItem.visible, "la note de 70 000 octets n'est pas ouverte dans l'éditeur");
    check(notifs.some(n => /trop grosse/i.test(n) && /64 Ko/.test(n)), `l'utilisateur est prévenu avec la limite (${notifs.join(' / ') || 'aucune notification'})`);
    b.menu.close();
});
step(1500, () => {
    const apres = info(gros);
    check(apres.get_size() === avant.get_size() &&
        apres.get_modification_date_time().to_unix() === avant.get_modification_date_time().to_unix(),
        'la note de 70 000 octets est intacte (taille et date inchangées)');
    b.menu.open();
});
step(2000, () => {
    const libelles = b._listBox.get_children().flatMap(r => r.get_children())
        .flatMap(c => c.get_child?.()?.get_children?.() ?? []).map(l => l.text ?? '');
    check(libelles.some(t => /trop grosse/i.test(t)), `la liste la signale (${libelles.filter(Boolean).join(' / ')})`);
    b._openNote(b._dir.get_child('Moyenne.txt'));
});
step(3000, () => {
    const attendu = new TextDecoder().decode(b._dir.get_child('Moyenne.txt').load_contents(null)[1]);
    check(b._editorItem.visible && b._entry.get_text() === attendu,
        `une note de 60 000 octets avec accents s'ouvre en entier (${new TextEncoder().encode(b._entry.get_text()).length} octets affichés)`);
    b._openNote(b._dir.get_child('Pleine.txt'));
});
step(1500, () => {
    const t = b._entry.clutter_text;
    t.insert_text('123456789', t.get_text().length);   // dépasse la limite
});
step(1500, () => {
    check(/limite/i.test(b._toolbarLabel.text), `avertissement de limite dans la barre (« ${b._toolbarLabel.text} »)`);
    fin();
});
