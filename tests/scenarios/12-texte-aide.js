// Le texte d'aide « Écris ici… » est en haut du champ, à la place du texte tapé,
// et pas centré verticalement (défaut constaté sous GNOME 51).
const y = a => a.get_transformed_position()[1];
step(0, () => b.menu.open());
step(1000, () => b._newNote());
step(1500, () => {
    const hint = b._hint, text = b._entry.clutter_text;
    check(hint.mapped && hint.text === 'Écris ici…', 'le texte d\'aide est affiché dans une note vide');
    const ecart = Math.round(y(hint.clutter_text) - y(text));
    check(Math.abs(ecart) <= 2, `il est en haut du champ (écart avec la 1re ligne : ${ecart} px)`);
    check(hint.height >= b._baseHeight - 1, `il occupe toute la hauteur du champ (${Math.round(hint.height)} px sur ${Math.round(b._baseHeight)})`);
    const [hx] = hint.get_transformed_position(), [tx] = text.get_transformed_position();
    check(hx - tx >= 0 && hx - tx <= 12, `il est à gauche, juste après le curseur (${Math.round(hx - tx)} px)`);
    b._entry.set_text('du texte');
});
step(800, () => {
    check(!b._hint.visible || !b._hint.mapped, 'il disparaît dès qu\'on tape');
    fin();
});
