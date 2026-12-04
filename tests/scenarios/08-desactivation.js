// disable() juste après une frappe : le texte est enregistré, et la sauvegarde qui se
// termine après la désactivation ne touche plus aux widgets détruits (journal propre).
const note = b._dir.get_child('Journal.txt');
const lire = f => new TextDecoder().decode(f.load_contents(null)[1]);
const journal = _out.get_parent().get_child('shell.log');
let debut = 0;
step(0, () => b.menu.open());
step(1500, () => b._openNote(note));
step(1500, () => {
    debut = lire(journal).length;
    b._entry.set_text('Tapé juste avant la désactivation\n');
    this.disable();
});
step(1500, () => {
    check(lire(note) === 'Tapé juste avant la désactivation\n', 'le texte est enregistré à la désactivation');
    const apres = lire(journal).slice(debut);
    check(!/already disposed|CLUTTER_IS_TEXT/.test(apres),
        `aucun accès à un widget détruit dans le journal${/disposed/.test(apres) ? ' :\n' + apres : ''}`);
    fin();
});
