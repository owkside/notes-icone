// « Restaurer » lit la copie en UTF-8 strict : une copie invalide n'est ni décodée
// avec des « � » ni écrite dans la note.
const dir = b._dir;
const note = dir.get_child('Mémo.txt');
const copie = dir.get_child('.sauvegardes').get_child('Mémo.txt');
const octets = f => f.load_contents(null)[1];
const avant = octets(copie);
step(0, () => b.menu.open());
step(1500, () => b._openNote(note));
step(1500, () => b._restore());
step(1500, () => {
    check(b._entry.get_text() === 'Mémo actuel\n', `le texte de la note n'a pas changé (« ${b._entry.get_text().trim()} »)`);
    check(new TextDecoder().decode(octets(note)) === 'Mémo actuel\n', 'la note sur le disque est intacte');
    const apres = octets(copie);
    check(apres.length === avant.length && apres.every((x, i) => x === avant[i]), 'la copie est intacte, octet pour octet');
    check(notifs.some(n => /^Copie de secours non restaurée : « Mémo »/.test(n) && /UTF-8/.test(n)),
        `l'utilisateur est prévenu (${notifs.join(' / ') || 'aucune'})`);
    fin();
});
