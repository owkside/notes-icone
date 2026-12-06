// Notes Icône : une icône dans la barre du haut, une liste de notes, une note = un fichier .txt.
// SPDX-License-Identifier: GPL-2.0-or-later

import St from 'gi://St';
import Clutter from 'gi://Clutter';
import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import Pango from 'gi://Pango';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

// Lectures et écritures en arrière-plan : le Shell ne se fige jamais sur le disque
Gio._promisify(Gio.File.prototype, 'load_contents_async');
Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');
Gio._promisify(Gio.File.prototype, 'enumerate_children_async');
Gio._promisify(Gio.File.prototype, 'query_info_async');
Gio._promisify(Gio.File.prototype, 'make_directory_async');
Gio._promisify(Gio.File.prototype, 'move_async');
Gio._promisify(Gio.File.prototype, 'trash_async');
Gio._promisify(Gio.File.prototype, 'delete_async');
Gio._promisify(Gio.File.prototype, 'replace_async');
Gio._promisify(Gio.File.prototype, 'set_attributes_async', 'set_attributes_finish');
Gio._promisify(Gio.OutputStream.prototype, 'close_async');
Gio._promisify(Gio.FileEnumerator.prototype, 'next_files_async');
Gio._promisify(Gio.FileEnumerator.prototype, 'close_async');

const SAVE_DELAY_MS = 500;
// Notes privées : seul l'utilisateur peut lire ses dossiers et ses fichiers
const DIR_MODE = 0o700;
const FILE_MODE = 0o600;
// PRIVATE : le fichier est créé directement en 0600, sans instant en 644
const WRITE_FLAGS = Gio.FileCreateFlags.REPLACE_DESTINATION | Gio.FileCreateFlags.PRIVATE;
const BLINK_MS = 600;
const NAME_MAX = 40;
// Taille maximale d'une note ouverte dans l'éditeur : 65 534 octets d'UTF-8 (~64 Ko,
// une trentaine de pages). C'est la capacité du champ de texte de Clutter (mesurée sous
// GNOME 51 : au-delà, le texte affiché est COUPÉ, et le sauvegarder perdrait la fin).
const MAX_NOTE_BYTES = 65534;
const DEFAULT_NAME = 'Nouvelle note';
// « Nettoyer » garde 5 copies : .sauvegardes/<nom>.txt (la plus récente, celle de
// « Restaurer »), puis .sauvegardes/anciennes/<nom>/2.txt … 5.txt
const HISTORY_SIZE = 5;
const DEFAULT_RE = /^Nouvelle note( \(\d+\))?\.txt$/;
const TECHNICAL_RE = /^note-\d+\.txt$/;

const NotesButton = GObject.registerClass(
class NotesButton extends PanelMenu.Button {
    _init(dataDir) {
        super._init(0.5, 'Notes', false);

        // Une note = un fichier .txt dans notes/ ; copies de secours dans notes/.sauvegardes/
        this._dataDir = Gio.File.new_for_path(dataDir);
        this._dir = this._dataDir.get_child('notes');
        this._backupDir = this._dir.get_child('.sauvegardes');

        this._cancellable = new Gio.Cancellable();
        this._writeQueue = Promise.resolve();
        this._sources = new Set();
        this._laters = new Set();
        this._fitQueued = false;
        this._baseHeight = 0;
        this._extraHeight = 0;      // marges + bordures du champ (haut et bas)
        this._lastCursor = -1;      // dernière position connue du curseur
        this._followCursor = false; // la vue doit revenir sur le curseur
        this._destroyed = false;

        this._file = null;          // note ouverte (null = liste affichée), toujours lue sans erreur
        this._opening = null;       // note en cours de lecture (la dernière demandée gagne)
        this._failing = new Set();  // chemins dont la dernière écriture a échoué
        this._savedText = null;     // texte de la note ouverte, tel qu'il est sur le disque
        this._atLimit = false;      // la note ouverte remplit le champ de texte (64 Ko)
        this._statusText = '';
        this._hovered = false;
        this._loading = false;
        this._renaming = null;   // fonction qui termine le renommage en cours
        this._saveId = 0;
        this._blinkId = 0;
        this._dragging = false;
        this._notes = [];
        this._shown = [];
        this._firstRow = null;

        this.add_child(new St.Icon({
            icon_name: 'document-edit-symbolic',
            style_class: 'system-status-icon',
        }));

        this._buildList();
        this._buildEditor();

        this._ready = this._prepare().catch(e => this._logError('préparation', e));

        // À l'ouverture : toujours la liste. À la fermeture : sauvegarde.
        this._openId = this.menu.connect('open-state-changed', (_menu, isOpen) => {
            if (isOpen) {
                this._showList();
            } else {
                this._dragging = false;
                this._leaveNote().catch(e => this._logError('fermeture', e));
            }
        });
    }

    // ---------- Outils ----------

    _logError(what, e) {
        if (!e?.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
            console.error(`notes-icone: ${what} impossible : ${e?.message ?? e}`);
    }

    // Petite tâche différée, retirée proprement si l'extension est désactivée avant
    _later(callback) {
        const id = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._sources.delete(id);
            if (!this._destroyed)
                callback();
            return GLib.SOURCE_REMOVE;
        });
        this._sources.add(id);
    }

    // Tâche à faire juste avant le prochain affichage (la mise en page est alors à jour)
    _beforeRedraw(callback) {
        const laters = global.compositor.get_laters();
        const id = laters.add(Meta.LaterType.BEFORE_REDRAW, () => {
            this._laters.delete(id);
            if (!this._destroyed)
                callback();
            return GLib.SOURCE_REMOVE;
        });
        this._laters.add(id);
    }

    // Absent : false. Toute autre erreur (droits, disque) est journalisée et le fichier
    // est supposé présent : on ne crée, n'écrase ni ne supprime rien sur un doute.
    // Un lien symbolique compte comme présent, même s'il est cassé (lien non suivi).
    async _exists(file) {
        try {
            await file.query_info_async('standard::type', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,
                GLib.PRIORITY_DEFAULT, this._cancellable);
            return true;
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                return false;
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                throw e;
            this._logError(`accès à ${file.get_path()}`, e);
            return true;
        }
    }

    // Taille sur le disque, ou -1 si elle ne peut pas être lue
    async _diskSize(file) {
        try {
            const info = await file.query_info_async('standard::size', Gio.FileQueryInfoFlags.NONE,
                GLib.PRIORITY_DEFAULT, this._cancellable);
            return info.get_size();
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                throw e;
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                this._logError(`taille de ${file.get_path()}`, e);
            return -1;
        }
    }

    // Dossier créé s'il manque, en 0700 (un dossier existant garde ses droits :
    // _fixModes les corrige au démarrage)
    async _mkdir(dir) {
        try {
            await dir.make_directory_async(GLib.PRIORITY_DEFAULT, this._cancellable);
        } catch (e) {
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
                throw e;
            return;
        }
        await this._setMode(dir, DIR_MODE);
    }

    async _setMode(file, mode) {
        const info = new Gio.FileInfo();
        info.set_attribute_uint32('unix::mode', mode);
        await file.set_attributes_async(info, Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,
            GLib.PRIORITY_DEFAULT, this._cancellable);
    }

    // Droits des fichiers déjà présents (anciennes versions), dans tout le dossier de
    // l'extension : le groupe et les autres perdent tout accès (644 → 600, 755 → 700).
    // Aucun droit n'est AJOUTÉ (une note volontairement illisible le reste).
    // Les liens symboliques ne sont pas suivis. Aucun fichier n'est lu, déplacé ni modifié.
    async _fixModes(dir) {
        await this._fixMode(dir, DIR_MODE);
        const enumerator = await dir.enumerate_children_async(
            'standard::name,standard::type,unix::mode', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,
            GLib.PRIORITY_DEFAULT, this._cancellable);
        const subdirs = [];
        for (;;) {
            const infos = await enumerator.next_files_async(50, GLib.PRIORITY_DEFAULT,
                this._cancellable);
            if (infos.length === 0)
                break;
            for (const info of infos) {
                const child = dir.get_child(info.get_name());
                const type = info.get_file_type();
                if (type === Gio.FileType.DIRECTORY)
                    subdirs.push(child);
                else if (type === Gio.FileType.REGULAR)
                    await this._fixMode(child, FILE_MODE, info);
            }
        }
        await enumerator.close_async(GLib.PRIORITY_DEFAULT, null);
        for (const subdir of subdirs)
            await this._fixModes(subdir);
    }

    async _fixMode(file, mode, info = null) {
        try {
            info ??= await file.query_info_async('unix::mode', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,
                GLib.PRIORITY_DEFAULT, this._cancellable);
            const current = info.get_attribute_uint32('unix::mode') & 0o7777;
            const wanted = current & mode;
            if (current !== wanted)
                await this._setMode(file, wanted);
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                throw e;
            this._logError(`droits de ${file.get_path()}`, e);
        }
    }

    // Fichier de l'ancien format (v1). null s'il est absent ; toute autre erreur est levée.
    async _read(file) {
        try {
            const [bytes] = await file.load_contents_async(this._cancellable);
            return new TextDecoder().decode(bytes);
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                return null;
            throw e;
        }
    }

    // Lecture d'une note. Ne renvoie jamais un texte vide à la place d'une erreur :
    // {text} si la lecture a réussi, sinon {error, label} (le fichier ne doit alors pas être touché).
    // entry : {type, size} déjà connus par _enumerate (sinon ils sont lus ici).
    async _readNote(file, entry = null) {
        // Type et taille lus SANS suivre les liens, AVANT de lire le contenu
        if (!entry) {
            try {
                const info = await file.query_info_async('standard::type,standard::size',
                    Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, GLib.PRIORITY_DEFAULT, this._cancellable);
                entry = {type: info.get_file_type(), size: info.get_size()};
            } catch (e) {
                if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    throw e;
                return {error: e.message ?? String(e), label: 'Illisible'};
            }
        }
        // Un lien symbolique pourrait mener hors du dossier des notes : jamais suivi
        if (entry.type === Gio.FileType.SYMBOLIC_LINK) {
            return {
                error: "C'est un lien symbolique vers un autre fichier : il n'est ni ouvert ni suivi, " +
                    "pour que l'extension n'affiche ni ne modifie jamais un fichier hors du dossier des notes.",
                label: 'Lien symbolique',
            };
        }
        if (entry.type !== Gio.FileType.REGULAR)
            return {error: "Ce n'est pas un fichier texte ordinaire.", label: 'Pas un fichier'};
        // Taille vérifiée AVANT de lire : un fichier énorme n'est jamais chargé
        if (entry.size > MAX_NOTE_BYTES)
            return this._tooBig(entry.size);
        let bytes;
        try {
            [bytes] = await file.load_contents_async(this._cancellable);
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                throw e;
            return {error: e.message ?? String(e), label: 'Illisible'};
        }
        if (bytes.length > MAX_NOTE_BYTES)   // le fichier a grossi entre-temps
            return this._tooBig(bytes.length);
        try {
            // Décodage strict : un octet invalide ne doit pas devenir « � » puis être réécrit
            return {text: new TextDecoder('utf-8', {fatal: true}).decode(bytes)};
        } catch (_e) {
            return {
                error: "Le fichier n'est pas en UTF-8 (par exemple Latin-1 ou Windows-1252). " +
                    "L'ouvrir ici le convertirait et abîmerait les caractères accentués.",
                label: 'Pas en UTF-8',
            };
        }
    }

    _tooBig(size) {
        return {
            error: `Elle fait ${this._kilo(size)}, au-delà de la limite de 64 Ko du champ de texte ` +
                "de GNOME : l'ouvrir ici couperait la fin de la note. Ouvrez-la avec un éditeur de " +
                'texte (bouton Dossier).',
            label: 'Trop grosse',
        };
    }

    _kilo(bytes) {
        return bytes >= 1024 * 1024
            ? `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`
            : `${Math.ceil(bytes / 1024)} Ko`;
    }

    _notify(title, body) {
        Main.notify(title, body);
    }

    _titleOf(file) {
        return file.get_basename().replace(/\.txt$/, '');
    }

    // Écritures mises en file : jamais deux écritures du même fichier dans le désordre.
    // Pas d'annulation possible : une écriture lancée va toujours au bout.
    // Renvoie une promesse : null si le fichier est écrit, sinon l'erreur (jamais d'exception).
    _writeFile(file, content) {
        const data = new TextEncoder().encode(content);
        const result = this._writeQueue.then(async () => {
            try {
                if (data.length > 0) {
                    await file.replace_contents_bytes_async(new GLib.Bytes(data), null, false,
                        WRITE_FLAGS, null);
                } else {
                    // Contenu vide : GLib refuse un tampon vide, on crée donc un fichier vide
                    const stream = await file.replace_async(null, false,
                        WRITE_FLAGS, GLib.PRIORITY_DEFAULT, null);
                    await stream.close_async(GLib.PRIORITY_DEFAULT, null);
                }
                return null;
            } catch (e) {
                return e;
            }
        });
        this._writeQueue = result;
        return result;
    }

    // Écriture d'une note : l'utilisateur est prévenu si elle échoue.
    // Renvoie une promesse : true si le fichier est écrit, false sinon (jamais d'exception).
    async _write(file, content) {
        const error = await this._writeFile(file, content);
        if (error)
            this._logError('sauvegarde', error);
        this._writeDone(file, error);
        return !error;
    }

    // Copie de secours d'une note avant de l'effacer ou de la remplacer. Le dossier des
    // copies est recréé s'il a disparu. Avec rotate, la copie précédente est d'abord
    // décalée dans l'historique (voir HISTORY_SIZE).
    // Renvoie null si la copie est écrite, sinon l'erreur.
    async _writeBackup(file, content, {rotate = false} = {}) {
        try {
            await this._mkdir(this._backupDir);
            if (rotate)
                await this._rotateBackups(file);
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                throw e;
            this._logError('copie de secours', e);
            return e;
        }
        const error = await this._writeFile(this._backupFileFor(file), content);
        if (error)
            this._logError('copie de secours', error);
        return error;
    }

    // Prévient l'utilisateur au premier échec d'écriture d'un fichier (pas à chaque
    // frappe), puis quand l'écriture remarche.
    _writeDone(file, error) {
        const key = file.get_path();
        const title = this._titleOf(file);
        if (error && !this._failing.has(key)) {
            this._failing.add(key);
            this._notify(`Note non sauvegardée : « ${title} »`,
                `L'écriture a échoué (disque plein ? dossier en lecture seule ?).\n${error.message ?? error}\n` +
                'Le texte reste affiché ; en quittant la note, il sera copié dans le presse-papiers.');
        } else if (!error && this._failing.delete(key)) {
            this._notify(`Sauvegarde rétablie : « ${title} »`, 'La note est de nouveau enregistrée sur le disque.');
        }
        this._updateStatus();
    }

    // Texte permanent de la barre d'outils (remplacé par le nom d'un bouton au survol)
    _updateStatus() {
        // Après disable() les widgets sont détruits : une sauvegarde qui se termine
        // ensuite ne doit plus y toucher
        if (this._destroyed)
            return;
        if (this._file && this._failing.has(this._file.get_path()))
            this._statusText = '⚠ Non sauvegardée';
        else if (this._file && this._atLimit)
            this._statusText = '⚠ Limite de 64 Ko atteinte';
        else
            this._statusText = '';
        if (!this._hovered)
            this._toolbarLabel.text = this._statusText;
    }

    _backupFileFor(file) {
        return this._backupDir.get_child(file.get_basename());
    }

    // Dossier des copies plus anciennes d'une note : .sauvegardes/anciennes/<nom>/
    _olderDirFor(file) {
        return this._backupDir.get_child('anciennes').get_child(this._titleOf(file));
    }

    // Décale l'historique : 4 → 5, 3 → 4, 2 → 3, la plus récente → 2. La 5e part à la
    // corbeille du système (récupérable), elle n'est jamais effacée.
    async _rotateBackups(file) {
        const latest = this._backupFileFor(file);
        if (!(await this._exists(latest)))
            return;
        const older = this._olderDirFor(file);
        await this._mkdir(older.get_parent());
        await this._mkdir(older);
        const slot = i => older.get_child(`${i}.txt`);
        if (await this._exists(slot(HISTORY_SIZE)))
            await this._trash(slot(HISTORY_SIZE));
        for (let i = HISTORY_SIZE - 1; i >= 2; i--) {
            if (await this._exists(slot(i)))
                await slot(i).move_async(slot(i + 1), Gio.FileCopyFlags.NONE, GLib.PRIORITY_DEFAULT, null, null);
        }
        await latest.move_async(slot(2), Gio.FileCopyFlags.NONE, GLib.PRIORITY_DEFAULT, null, null);
    }

    _firstLine(text) {
        return (text ?? '').split('\n').map(l => l.trim()).find(l => l.length > 0) ?? '';
    }

    // ---------- Préparation et reprise de l'ancien format ----------

    async _prepare() {
        await this._mkdir(this._dataDir);
        const isNew = !(await this._exists(this._dir));
        await this._mkdir(this._dir);
        await this._mkdir(this._backupDir);
        try {
            await this._fixModes(this._dataDir);
        } catch (e) {
            if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                throw e;
            this._logError('correction des droits', e);   // les notes restent utilisables
        }

        // Ancienne version à note unique : la note devient la première de la liste
        if (isNew) {
            try {
                const old = await this._read(this._dataDir.get_child('notes.txt'));
                if (old && old.trim() !== '')
                    await this._write(this._dir.get_child('note-1.txt'), old);
                const oldBackup = await this._read(this._dataDir.get_child('notes-sauvegarde.txt'));
                if (oldBackup)
                    await this._write(this._backupDir.get_child('note-1.txt'), oldBackup);
            } catch (e) {
                if (e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                    throw e;
                // Les anciens fichiers ne sont pas touchés : la reprise pourra être refaite à la main
                this._logError("reprise de l'ancien notes.txt", e);
            }
        }

        // Fichiers à nom technique (note-123.txt) : ils prennent le nom de leur 1re ligne
        for (const entry of await this._enumerate(this._dir)) {
            if (!TECHNICAL_RE.test(entry.name))
                continue;
            const file = this._dir.get_child(entry.name);
            const {text, error} = await this._readNote(file, entry);
            if (error)
                continue;   // illisible : on ne la renomme pas d'après un contenu inconnu
            // Au démarrage, aucune copie de secours n'est déplacée : une note qui en a
            // garde son nom technique
            if (await this._exists(this._backupFileFor(file)) || await this._exists(this._olderDirFor(file)))
                continue;
            const name = this._cleanName(this._firstLine(text)) || 'Note';
            await this._renameNote(file, name);
        }
    }

    // Fichiers et liens symboliques du dossier (les liens ne sont PAS suivis : leur type
    // reste SYMBOLIC_LINK, et _readNote refuse de les lire)
    async _enumerate(dir) {
        const entries = [];
        const enumerator = await dir.enumerate_children_async(
            'standard::name,standard::type,standard::size,time::modified', Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS,
            GLib.PRIORITY_DEFAULT, this._cancellable);
        for (;;) {
            const infos = await enumerator.next_files_async(50, GLib.PRIORITY_DEFAULT,
                this._cancellable);
            if (infos.length === 0)
                break;
            for (const info of infos) {
                const type = info.get_file_type();
                if (type === Gio.FileType.REGULAR || type === Gio.FileType.SYMBOLIC_LINK)
                    entries.push({name: info.get_name(), type, size: info.get_size(), modified: info.get_modification_date_time()});
            }
        }
        await enumerator.close_async(GLib.PRIORITY_DEFAULT, null);
        return entries;
    }

    // ---------- Liste des notes ----------

    _buildList() {
        this._listItem = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
        const column = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'notes-icone-list-column',
            x_expand: true,
        });

        // En-tête : recherche + bouton nouvelle note
        const header = new St.BoxLayout({style_class: 'notes-icone-list-header', x_expand: true});
        this._search = new St.Entry({
            style_class: 'notes-icone-search',
            hint_text: 'Rechercher une note…',
            can_focus: true,
            x_expand: true,
            primary_icon: new St.Icon({icon_name: 'edit-find-symbolic', icon_size: 14}),
        });
        const searchText = this._search.clutter_text;
        searchText.connect('text-changed', () => this._renderRows());
        // Entrée : sous GNOME 51 la touche n'arrive pas jusqu'à key-press-event, on passe par activate
        searchText.connect('activate', () => {
            if (this._shown.length > 0)
                this._openNote(this._shown[0].file);
        });
        searchText.connect('key-press-event', (_actor, event) => {
            const key = event.get_key_symbol();
            if (key === Clutter.KEY_Down) {
                this._firstRow?.grab_key_focus();
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        header.add_child(this._search);

        const addButton = new St.Button({
            style_class: 'button notes-icone-button',
            accessible_name: 'Nouvelle note',
            can_focus: true,
            child: new St.Icon({icon_name: 'list-add-symbolic', icon_size: 16}),
        });
        addButton.connect('clicked', () => this._newNote());
        header.add_child(addButton);
        column.add_child(header);

        // Liste à hauteur fixe : barre de défilement visible et molette dès qu'elle déborde
        this._listScroll = new St.ScrollView({
            style_class: 'notes-icone-list-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: false,
            enable_mouse_scrolling: true,
            x_expand: true,
        });
        this._listBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'notes-icone-list-box',
            x_expand: true,
        });
        this._listScroll.set_child(this._listBox);
        column.add_child(this._listScroll);

        this._listItem.add_child(column);
        this.menu.addMenuItem(this._listItem);
    }

    async _showList() {
        try {
            await this._leaveNote();
            if (this._destroyed)
                return;
            this._listItem.visible = true;
            this._editorItem.visible = false;
            this._toolbarItem.visible = false;

            if (this._search.get_text() !== '')
                this._search.set_text('');
            this._renderRows();   // liste déjà connue, affichée tout de suite
            this._listScroll.vadjustment.value = 0;
            this._later(() => this._search.clutter_text.grab_key_focus());

            await this._refreshNotes();
        } catch (e) {
            this._logError('affichage de la liste', e);
        }
    }

    async _refreshNotes() {
        await this._ready;
        const notes = [];
        for (const entry of await this._enumerate(this._dir)) {
            if (!entry.name.endsWith('.txt'))
                continue;
            const file = this._dir.get_child(entry.name);
            const {text, error, label} = await this._readNote(file, entry);
            notes.push({
                file,
                title: entry.name.slice(0, -4),
                content: text ?? '',
                error,
                errorLabel: label,
                date: this._formatDate(entry.modified),
                time: entry.modified ? entry.modified.to_unix() : 0,
            });
        }
        if (this._destroyed)
            return;
        this._notes = notes.sort((a, b) => b.time - a.time);
        if (this._listItem.visible && !this._renaming)
            this._renderRows();
    }

    _renderRows() {
        this._listBox.destroy_all_children();
        this._firstRow = null;

        const query = this._normalize(this._search.get_text().trim());
        this._shown = this._notes.filter(note => query === '' ||
            this._normalize(note.title).includes(query) ||
            this._normalize(note.content).includes(query));

        if (this._shown.length === 0) {
            this._listBox.add_child(new St.Label({
                text: query === ''
                    ? 'Aucune note. Clique sur + pour en créer une.'
                    : 'Aucune note ne correspond.',
                style_class: 'notes-icone-empty',
            }));
        }
        for (const note of this._shown)
            this._listBox.add_child(this._makeRow(note));
    }

    // Recherche insensible aux majuscules et aux accents
    _normalize(text) {
        return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    }

    _makeRow(note) {
        const row = new St.BoxLayout({style_class: 'notes-icone-row', x_expand: true});

        const open = new St.Button({
            style_class: 'button notes-icone-row-button',
            can_focus: true,
            x_expand: true,
            accessible_name: note.title,
        });
        const texts = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, x_expand: true});
        const title = new St.Label({text: note.title, style_class: 'notes-icone-row-title'});
        title.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        texts.add_child(title);
        if (note.error) {
            // Jamais affichée comme vide : on dit qu'elle est illisible et qu'on n'y touche pas
            texts.add_child(new St.Label({
                text: `⚠ ${note.errorLabel} : ni ouverte ni modifiée`,
                style_class: 'notes-icone-row-date notes-icone-row-error',
            }));
        } else {
            texts.add_child(new St.Label({text: note.date, style_class: 'notes-icone-row-date'}));
        }
        open.set_child(texts);
        open.connect('clicked', () => this._openNote(note.file));
        row.add_child(open);

        // Note illisible : ni renommée ni supprimée d'ici (bouton Dossier pour s'en occuper)
        if (!note.error) {
            row.add_child(this._makeRowButton('document-edit-symbolic', 'Renommer',
                () => this._startRename(row, note)));
            const remove = this._makeRowButton('user-trash-symbolic', 'Mettre à la corbeille',
                () => this._deleteNote(note.file));
            remove.add_style_class_name('notes-icone-row-delete');
            row.add_child(remove);
        }

        if (!this._firstRow)
            this._firstRow = open;
        return row;
    }

    _makeRowButton(iconName, label, callback) {
        const button = new St.Button({
            style_class: 'button notes-icone-row-action',
            accessible_name: label,
            can_focus: true,
            y_align: Clutter.ActorAlign.CENTER,
            child: new St.Icon({icon_name: iconName, icon_size: 14}),
        });
        button.connect('clicked', callback);
        return button;
    }

    // Renommer : la ligne devient un champ. Entrée ou clic ailleurs valide, Échap annule.
    _startRename(row, note) {
        this._renaming?.(true);   // un renommage déjà en cours est validé d'abord
        row.destroy_all_children();
        const entry = new St.Entry({
            style_class: 'notes-icone-rename',
            text: note.title,
            can_focus: true,
            x_expand: true,
        });
        row.add_child(entry);
        const text = entry.clutter_text;
        let done = false;
        // Un clic n'importe où dans le menu hors du champ valide le nouveau nom
        // (le champ ne perd pas le focus tout seul quand on clique à côté)
        this._renameClickId = this.menu.actor.connect('captured-event', (_actor, event) => {
            const type = event.type();
            if (type !== Clutter.EventType.BUTTON_PRESS && type !== Clutter.EventType.TOUCH_BEGIN)
                return Clutter.EVENT_PROPAGATE;
            const source = global.stage.get_event_actor(event);
            if (!source || !entry.contains(source))
                finish(true);
            return Clutter.EVENT_PROPAGATE;   // le clic fait aussi son effet normal
        });
        const finish = async apply => {
            if (done)
                return;
            done = true;
            const newName = entry.get_text();
            this._stopRenameWatch();
            this._renaming = null;
            try {
                if (apply)
                    await this._renameNote(note.file, newName);
                await this._refreshNotes();
                // Si une note a été ouverte entre-temps, on ne touche ni à la liste ni au focus
                if (!this._destroyed && this._listItem.visible && !this._renaming) {
                    this._renderRows();
                    this._search.clutter_text.grab_key_focus();
                }
            } catch (e) {
                this._logError('renommage', e);
            }
        };
        this._renaming = finish;
        // Entrée : sous GNOME 51 la touche n'arrive pas jusqu'à key-press-event, on passe par activate
        text.connect('activate', () => finish(true));
        text.connect('key-press-event', (_actor, event) => {
            const key = event.get_key_symbol();
            if (key === Clutter.KEY_Escape) {
                finish(false);
                return Clutter.EVENT_STOP;
            }
            return Clutter.EVENT_PROPAGATE;
        });
        text.connect('key-focus-out', () => this._later(() => finish(true)));
        this._later(() => {
            text.grab_key_focus();
            text.set_selection(0, -1);
        });
    }

    _stopRenameWatch() {
        if (this._renameClickId) {
            this.menu.actor.disconnect(this._renameClickId);
            this._renameClickId = 0;
        }
    }

    // Nom de fichier propre à partir d'un texte libre
    _cleanName(text) {
        let name = (text ?? '').replace(/[/\\\n\r\t]/g, ' ').replace(/\s+/g, ' ').trim();
        name = name.replace(/^\.+/, '').replace(/\.txt$/i, '').trim();
        const chars = [...name];
        if (chars.length > NAME_MAX)
            name = chars.slice(0, NAME_MAX).join('').trim();
        return name;
    }

    // Fichier libre pour ce nom : « Courses.txt », sinon « Courses (2).txt »…
    async _uniqueFile(name, except = null) {
        let candidate = this._dir.get_child(`${name}.txt`);
        for (let i = 2; !(except && candidate.equal(except)) && await this._nameTaken(candidate); i++)
            candidate = this._dir.get_child(`${name} (${i}).txt`);
        return candidate;
    }

    // Un nom est pris par une note, ou par des copies de secours restées sans leur note
    // (anciennes versions, ou corbeille qui a échoué) : une nouvelle note de ce nom
    // pourrait sinon « restaurer » l'ancien texte. Ces copies ne sont jamais déplacées.
    async _nameTaken(file) {
        return await this._exists(file) ||
            await this._exists(this._backupFileFor(file)) ||
            await this._exists(this._olderDirFor(file));
    }

    async _renameNote(file, newName) {
        const name = this._cleanName(newName);
        if (!name || `${name}.txt` === file.get_basename())
            return file;
        const target = await this._uniqueFile(name, file);
        await this._writeQueue;   // une sauvegarde en cours se termine avant le déplacement
        await file.move_async(target, Gio.FileCopyFlags.NONE, GLib.PRIORITY_DEFAULT, null, null);
        // Les copies de secours suivent la note (le nom cible est libre : _nameTaken)
        const backup = this._backupFileFor(file);
        if (await this._exists(backup)) {
            await backup.move_async(this._backupFileFor(target), Gio.FileCopyFlags.NONE,
                GLib.PRIORITY_DEFAULT, null, null);
        }
        const older = this._olderDirFor(file);
        if (await this._exists(older)) {
            await older.move_async(this._olderDirFor(target), Gio.FileCopyFlags.NONE,
                GLib.PRIORITY_DEFAULT, null, null);
        }
        return target;
    }

    _formatDate(dateTime) {
        if (!dateTime)
            return '';
        const local = dateTime.to_local();
        const now = GLib.DateTime.new_now_local();
        const sameDay = (a, b) => a.get_year() === b.get_year() &&
            a.get_day_of_year() === b.get_day_of_year();
        if (sameDay(local, now))
            return `Aujourd'hui, ${local.format('%H:%M')}`;
        if (sameDay(local, now.add_days(-1)))
            return `Hier, ${local.format('%H:%M')}`;
        return local.get_year() === now.get_year()
            ? local.format('%-d %B')
            : local.format('%-d %B %Y');
    }

    async _newNote() {
        try {
            await this._ready;
            const file = await this._uniqueFile(DEFAULT_NAME);
            if (await this._write(file, ''))   // sinon l'échec vient d'être signalé
                await this._openNote(file);
        } catch (e) {
            this._logError('création de la note', e);
        }
    }

    // Corbeille du système : la note reste récupérable
    async _trash(file) {
        await file.trash_async(GLib.PRIORITY_DEFAULT, null);
    }

    async _deleteNote(file) {
        const title = this._titleOf(file);
        try {
            await this._trash(file);
        } catch (e) {
            this._logError('suppression', e);
            this._notify(`Note non supprimée : « ${title} »`,
                `La mise à la corbeille a échoué ; la note et ses copies de secours restent en place. ${e.message ?? e}`);
            return;
        }
        // Ses copies de secours la suivent dans la corbeille du système
        for (const copy of [this._backupFileFor(file), this._olderDirFor(file)]) {
            try {
                if (await this._exists(copy))
                    await this._trash(copy);
            } catch (e) {
                this._logError('mise à la corbeille de la copie de secours', e);
                this._notify(`Copie de secours de « ${title} » restée en place`,
                    'La note est à la corbeille, mais pas sa copie de secours (dossier .sauvegardes). ' +
                    `Une nouvelle note de ce nom s'appellera « ${title} (2) ». ${e.message ?? e}`);
            }
        }
        try {
            await this._refreshNotes();
        } catch (e) {
            this._logError('affichage de la liste', e);
        }
    }

    // ---------- Note ouverte ----------

    _buildEditor() {
        this._editorItem = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});

        this._scroll = new St.ScrollView({
            style_class: 'notes-icone-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            overlay_scrollbars: true,
            x_expand: true,
            y_expand: true,
        });

        // Texte indicatif maison : celui de St.Entry serait centré verticalement
        this._hint = new St.Label({text: 'Écris ici…', style_class: 'hint-text'});
        this._entry = new St.Entry({
            style_class: 'notes-icone-entry',
            hint_actor: this._hint,
            can_focus: true,
            x_expand: true,
        });

        const text = this._entry.clutter_text;
        text.set_single_line_mode(false);
        text.set_activatable(false);   // Entrée = nouvelle ligne
        text.set_line_wrap(true);

        // St.Entry centre le texte verticalement : on lui donne toute la hauteur du champ
        this._entry.connect('style-changed', () => this._fillEntryHeight());

        // St.ScrollView n'accepte qu'un enfant "scrollable" : on enveloppe le champ
        const box = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            reactive: true,
        });
        box.add_child(this._entry);

        // Clic ou sélection commencés hors du texte : le curseur va en fin de texte
        box.connect('button-press-event', (_actor, event) => this._onOutsidePress(event));
        box.connect('motion-event', (_actor, event) => this._onOutsideMotion(event));
        box.connect('button-release-event', () => this._onOutsideRelease());
        text.connect('button-press-event', (_actor, event) => {
            const [, y] = this._toTextCoords(event);
            const [, layoutHeight] = text.get_layout().get_pixel_size();
            return y >= layoutHeight ? this._onOutsidePress(event) : Clutter.EVENT_PROPAGATE;
        });
        // Entrée = nouvelle ligne. Sous GNOME 51 la touche n'arrive plus seule jusqu'au texte :
        // on l'insère nous-mêmes (Ctrl+Entrée reste libre)
        text.connect('key-press-event', (_actor, event) => {
            const key = event.get_key_symbol();
            if (key !== Clutter.KEY_Return && key !== Clutter.KEY_KP_Enter &&
                key !== Clutter.KEY_ISO_Enter)
                return Clutter.EVENT_PROPAGATE;
            if (event.get_state() & Clutter.ModifierType.CONTROL_MASK)
                return Clutter.EVENT_PROPAGATE;
            const bound = text.get_selection_bound();
            if (bound !== -1 && bound !== text.get_cursor_position())
                text.delete_selection();
            const position = text.get_cursor_position();
            text.insert_text('\n', position);
            return Clutter.EVENT_STOP;
        });
        // Le champ grandit avec le texte, la vue suit le curseur
        text.connect('notify::width', () => this._queueFit());
        text.connect('key-focus-in', () => this._restartBlink());
        text.connect('key-focus-out', () => this._stopBlink());
        text.connect('cursor-changed', () => {
            if (text.has_key_focus())
                this._restartBlink();
            // La vue ne suit le curseur que s'il a vraiment bougé :
            // sinon elle reviendrait dessus pendant qu'on fait défiler à la molette
            const position = text.get_cursor_position();
            if (position !== this._lastCursor) {
                this._lastCursor = position;
                this._followCursor = true;
            }
            this._queueFit();
        });
        text.connect('text-changed', () => {
            this._followCursor = true;
            this._queueFit();
            // À la limite, Clutter refuse les caractères en plus sans rien dire : on l'affiche
            const atLimit = text.get_text().length * 3 >= MAX_NOTE_BYTES &&   // calcul exact seulement près de la limite
                new TextEncoder().encode(text.get_text()).length >= MAX_NOTE_BYTES - 4;
            if (atLimit !== this._atLimit) {
                this._atLimit = atLimit;
                this._updateStatus();
            }
            if (!this._loading)
                this._scheduleSave();
        });
        // Molette et pavé tactile : on fait défiler nous-mêmes, sans dépendre du champ
        this._scroll.connect('scroll-event', (_actor, event) => this._onScroll(event));
        this._scroll.set_child(box);
        this._editorItem.add_child(this._scroll);
        this.menu.addMenuItem(this._editorItem);

        // Barre d'outils : gauche retour/nettoyer/restaurer, centre copier/coller, droite libellé + dossier
        this._toolbarItem = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
        const toolbar = new St.BoxLayout({style_class: 'notes-icone-toolbar', x_expand: true});
        toolbar.layout_manager.homogeneous = true;
        this._toolbarLabel = new St.Label({
            style_class: 'notes-icone-toolbar-label',
            y_align: Clutter.ActorAlign.CENTER,
        });
        toolbar.add_child(this._makeGroup(Clutter.ActorAlign.START, [
            this._makeButton('go-previous-symbolic', 'Mes notes', () => this._showList()),
            this._makeButton('edit-clear-all-symbolic', 'Nettoyer', () => this._clear()),
            this._makeButton('edit-undo-symbolic', 'Restaurer', () => this._restore()),
        ]));
        toolbar.add_child(this._makeGroup(Clutter.ActorAlign.CENTER, [
            this._makeButton('edit-copy-symbolic', 'Copier tout', () => this._copy()),
            this._makeButton('edit-paste-symbolic', 'Coller', () => this._paste()),
        ]));
        toolbar.add_child(this._makeGroup(Clutter.ActorAlign.END, [
            this._toolbarLabel,
            this._makeButton('folder-open-symbolic', 'Dossier', () => this._openFolder()),
        ]));
        this._toolbarItem.add_child(toolbar);
        this.menu.addMenuItem(this._toolbarItem);
    }

    async _openNote(file) {
        try {
            await this._leaveNote();
            // La note ne devient « ouverte » (donc modifiable) qu'une fois lue sans erreur
            this._opening = file;
            const {text: content, error, label} = await this._readNote(file);
            if (this._destroyed || this._opening !== file)
                return;   // une autre note a été choisie entre-temps
            this._opening = null;
            if (error) {
                this._notify(`Note non ouverte (${label}) : « ${this._titleOf(file)} »`,
                    `Elle n'a pas été ouverte et ne sera ni modifiée ni supprimée.\n${error}`);
                if (this._listItem.visible && !this._renaming)
                    this._renderRows();
                return;
            }
            this._file = file;
            this._savedText = content;   // ce qui est sur le disque : rien à réécrire tant que c'est pareil
            this._loading = true;
            this._entry.set_text(content);
            this._loading = false;

            this._listItem.visible = false;
            this._editorItem.visible = true;
            this._toolbarItem.visible = true;
            this._hovered = false;
            this._updateStatus();

            this._later(() => {
                const clutterText = this._entry.clutter_text;
                clutterText.grab_key_focus();
                const end = this._charCount();
                clutterText.set_cursor_position(end);
                clutterText.set_selection_bound(end);
            });
        } catch (e) {
            this._logError('ouverture de la note', e);
        }
    }

    async _leaveNote() {
        const file = this._file;
        if (!file)
            return;
        this._file = null;
        this._stopBlink();
        this._cancelSave();
        const content = this._entry.get_text();
        if (!(await this._saveIfChanged(file, content))) {
            // Rien n'est enregistré : on ne renomme ni ne supprime, et le texte n'est pas perdu
            St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, content);
            this._notify(`Texte de « ${this._titleOf(file)} » copié dans le presse-papiers`,
                "La note n'a pas pu être enregistrée : collez ce texte ailleurs pour le garder.");
            return;
        }

        if (content.trim() === '' && !(await this._exists(this._backupFileFor(file)))) {
            // Une note restée vide ne s'ajoute pas à la liste. On ne supprime que si le
            // fichier est réellement vide sur le disque (l'écriture a pu échouer).
            if (await this._diskSize(file) === 0) {
                try {
                    await file.delete_async(GLib.PRIORITY_DEFAULT, null);
                } catch (e) {
                    if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))   // déjà absente : rien à faire
                        this._logError('suppression de la note vide', e);
                }
            }
        } else if (DEFAULT_RE.test(file.get_basename())) {
            // Nouvelle note pas encore renommée : elle prend sa première ligne comme nom
            await this._renameNote(file, this._firstLine(content));
        }
    }

    _toTextCoords(event) {
        const [stageX, stageY] = event.get_coords();
        const [, x, y] = this._entry.clutter_text.transform_stage_point(stageX, stageY);
        return [x, y];
    }

    _charCount() {
        // Clutter compte en caractères (points de code), pas en unités UTF-16
        return [...this._entry.clutter_text.get_text()].length;
    }

    _onOutsidePress(event) {
        if (event.get_button() !== Clutter.BUTTON_PRIMARY)
            return Clutter.EVENT_PROPAGATE;

        const text = this._entry.clutter_text;
        const end = this._charCount();
        text.grab_key_focus();
        text.set_cursor_position(end);
        text.set_selection_bound(end);
        this._dragging = true;
        return Clutter.EVENT_STOP;
    }

    _onOutsideMotion(event) {
        if (!this._dragging)
            return Clutter.EVENT_PROPAGATE;

        const text = this._entry.clutter_text;
        const [x, y] = this._toTextCoords(event);
        const [, layoutHeight] = text.get_layout().get_pixel_size();
        let position;
        if (y < 0)
            position = 0;
        else if (y >= layoutHeight)
            position = this._charCount();
        else
            position = text.coords_to_position(Math.max(0, x), y);

        // La borne de sélection reste au point de départ, seul le curseur suit la souris
        text.set_cursor_position(position);
        return Clutter.EVENT_STOP;
    }

    _onOutsideRelease() {
        if (!this._dragging)
            return Clutter.EVENT_PROPAGATE;
        this._dragging = false;
        return Clutter.EVENT_STOP;
    }

    _restartBlink() {
        this._stopBlink();
        const text = this._entry.clutter_text;
        text.cursor_visible = true;
        this._blinkId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, BLINK_MS, () => {
            // La sélection n'est dessinée que si le curseur est visible
            const hasSelection = text.get_selection_bound() !== text.get_cursor_position();
            text.cursor_visible = hasSelection || !text.cursor_visible;
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopBlink() {
        if (this._blinkId) {
            GLib.source_remove(this._blinkId);
            this._blinkId = 0;
        }
    }

    _fillEntryHeight() {
        const node = this._entry.get_theme_node();
        const extra = [St.Side.TOP, St.Side.BOTTOM].reduce((sum, side) =>
            sum + node.get_padding(side) + node.get_border_width(side), 0);
        const height = Math.max(0, node.get_length('min-height') - extra);
        this._baseHeight = height;
        this._extraHeight = extra;
        // Hauteur minimale ET naturelle : sous GNOME 51, St.Entry alloue le texte d'aide à sa
        // hauteur naturelle puis le centre ; avec toute la hauteur, il reste en haut à gauche
        this._hint.min_height = height;
        this._hint.natural_height = height;
        this._queueFit();
    }

    _queueFit() {
        if (this._fitQueued)
            return;
        this._fitQueued = true;
        this._beforeRedraw(() => {
            this._fitQueued = false;
            this._fitText();
        });
    }

    // St.Entry ne prend pas la hauteur d'un texte qui passe à la ligne : on la lui donne
    _fitText() {
        const text = this._entry.clutter_text;
        if (text.width <= 0)
            return;
        const [, layoutHeight] = text.get_layout().get_pixel_size();
        const wanted = Math.ceil(Math.max(this._baseHeight, layoutHeight));
        if (Math.abs(text.min_height - wanted) >= 1) {
            // Hauteur minimale ET naturelle : sous GNOME 51, une hauteur naturelle plus petite
            // que la minimale fait planter tout le Shell à la mise en page
            const entryHeight = wanted + this._extraHeight;
            text.min_height = wanted;
            text.natural_height = wanted;
            // St.Entry ne reprend pas cette hauteur à son compte : on la lui donne aussi
            this._entry.min_height = entryHeight;
            this._entry.natural_height = entryHeight;
            this._queueFit();   // on refait le point une fois la nouvelle hauteur appliquée
            return;
        }
        if (this._followCursor) {
            this._followCursor = false;
            this._scrollToCursor();
        }
    }

    _onScroll(event) {
        if (event.get_flags() & Clutter.EventFlags.FLAG_POINTER_EMULATED)
            return Clutter.EVENT_STOP;
        const adjustment = this._scroll.vadjustment;
        let delta;
        switch (event.get_scroll_direction()) {
        case Clutter.ScrollDirection.UP:
            delta = -1;
            break;
        case Clutter.ScrollDirection.DOWN:
            delta = 1;
            break;
        case Clutter.ScrollDirection.SMOOTH:
            [, delta] = event.get_scroll_delta();
            break;
        default:
            return Clutter.EVENT_PROPAGATE;
        }
        const step = Math.pow(adjustment.page_size, 2 / 3);
        const max = Math.max(adjustment.lower, adjustment.upper - adjustment.page_size);
        adjustment.value = Math.min(max, Math.max(adjustment.lower, adjustment.value + delta * step));
        return Clutter.EVENT_STOP;
    }

    _scrollToCursor() {
        const text = this._entry.clutter_text;
        if (!text.has_key_focus())
            return;
        const [ok, , y, lineHeight] = text.position_to_coords(text.get_cursor_position());
        if (!ok)
            return;
        const adjustment = this._scroll.vadjustment;
        const margin = 8;
        const top = this._entry.y + text.y + y;
        const bottom = top + lineHeight;
        if (top - margin < adjustment.value)
            adjustment.value = Math.max(adjustment.lower, top - margin);
        else if (bottom + margin > adjustment.value + adjustment.page_size)
            adjustment.value = Math.min(adjustment.upper - adjustment.page_size, bottom + margin - adjustment.page_size);
    }

    _makeGroup(xAlign, buttons) {
        const group = new St.BoxLayout({
            style_class: 'notes-icone-group',
            x_expand: true,
            x_align: xAlign,
        });
        buttons.forEach(button => group.add_child(button));
        return group;
    }

    _makeButton(iconName, label, callback) {
        const button = new St.Button({
            style_class: 'button notes-icone-button',
            accessible_name: label,
            can_focus: true,
            track_hover: true,
            child: new St.Icon({icon_name: iconName, icon_size: 16}),
        });
        button.connect('clicked', callback);
        button.connect('notify::hover', () => {
            this._hovered = button.hover;
            this._toolbarLabel.text = button.hover ? label : this._statusText;
        });
        return button;
    }

    async _openFolder() {
        try {
            await this._ready;
            this._saveNow();
            Gio.AppInfo.launch_default_for_uri(this._dir.get_uri(),
                global.create_app_launch_context(0, -1));
            this.menu.close();
        } catch (e) {
            this._logError('ouverture du dossier', e);
        }
    }

    _copy() {
        St.Clipboard.get_default().set_text(St.ClipboardType.CLIPBOARD, this._entry.get_text());
    }

    _paste() {
        St.Clipboard.get_default().get_text(St.ClipboardType.CLIPBOARD, (_clip, text) => {
            if (!text || this._destroyed)
                return;
            const clutterText = this._entry.clutter_text;
            clutterText.insert_text(text, clutterText.get_cursor_position());
            clutterText.grab_key_focus();
        });
    }

    // Le texte n'est effacé qu'une fois sa copie de secours écrite sur le disque
    async _clear() {
        const file = this._file;
        if (!file)
            return;
        try {
            const current = this._entry.get_text();
            if (current) {
                const error = await this._writeBackup(file, current, {rotate: true});
                if (error) {
                    this._notify(`Note non nettoyée : « ${this._titleOf(file)} »`,
                        "La copie de secours n'a pas pu être écrite, le texte n'a donc pas été effacé. " +
                        `${error.message ?? error}`);
                    return;
                }
                // Note fermée ou texte modifié pendant l'écriture : la copie ne correspond plus
                if (this._file !== file || this._entry.get_text() !== current)
                    return;
            }
            this._entry.set_text('');
            this._entry.clutter_text.grab_key_focus();
        } catch (e) {
            this._logError('nettoyage', e);
        }
    }

    async _restore() {
        const file = this._file;
        if (!file)
            return;
        try {
            // Échange la note et sa sauvegarde : rien n'est perdu, on peut revenir en arrière
            const backupFile = this._backupFileFor(file);
            if (!(await this._exists(backupFile)))
                return;   // rien à restaurer
            // Même lecture que les notes : UTF-8 strict, taille limitée
            const {text: backup, error: readError} = await this._readNote(backupFile);
            if (readError) {
                this._notify(`Copie de secours non restaurée : « ${this._titleOf(file)} »`,
                    `La copie n'a pas pu être lue, la note n'a pas été changée. ${readError}`);
                return;
            }
            if (this._file !== file)
                return;
            const current = this._entry.get_text();
            if (current) {
                // Le texte actuel n'est remplacé qu'une fois mis à l'abri dans la copie
                const error = await this._writeBackup(file, current);
                if (error) {
                    this._notify(`Note non restaurée : « ${this._titleOf(file)} »`,
                        "Le texte actuel n'a pas pu être mis dans la copie de secours, il n'a donc pas été remplacé. " +
                        `${error.message ?? error}`);
                    return;
                }
                if (this._file !== file || this._entry.get_text() !== current) {
                    // Note fermée ou modifiée entre-temps : la copie reprend son ancien texte
                    await this._writeBackup(file, backup);
                    return;
                }
            }
            this._entry.set_text(backup);
            this._entry.clutter_text.grab_key_focus();
        } catch (e) {
            this._logError('restauration', e);
        }
    }

    _scheduleSave() {
        this._cancelSave();
        this._saveId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SAVE_DELAY_MS, () => {
            this._saveId = 0;
            this._saveNow();
            return GLib.SOURCE_REMOVE;
        });
    }

    _cancelSave() {
        if (this._saveId) {
            GLib.source_remove(this._saveId);
            this._saveId = 0;
        }
    }

    _saveNow() {
        this._cancelSave();
        if (this._file)
            this._saveIfChanged(this._file, this._entry.get_text());
    }

    // N'écrit que si le texte diffère de ce qui est sur le disque (ou si la dernière
    // écriture a échoué). Renvoie une promesse : true si le disque est à jour.
    async _saveIfChanged(file, text) {
        if (text === this._savedText && !this._failing.has(file.get_path()))
            return true;
        const ok = await this._write(file, text);
        if (ok && this._file === file)
            this._savedText = text;
        return ok;
    }

    destroy() {
        // Dernière sauvegarde si besoin (elle se termine même après la désactivation)
        if (this._file) {
            this._saveIfChanged(this._file, this._entry.get_text());
            this._file = null;
        }
        this._destroyed = true;
        this._stopRenameWatch();
        this._cancellable.cancel();
        this._cancelSave();
        this._stopBlink();
        for (const id of this._sources)
            GLib.source_remove(id);
        this._sources.clear();
        const laters = global.compositor.get_laters();
        for (const id of this._laters)
            laters.remove(id);
        this._laters.clear();
        if (this._openId) {
            this.menu.disconnect(this._openId);
            this._openId = 0;
        }
        super.destroy();
    }
});

export default class NotesIconeExtension extends Extension {
    enable() {
        const dataDir = GLib.build_filenamev([GLib.get_user_data_dir(), 'notes-icone']);
        this._button = new NotesButton(dataDir);
        Main.panel.addToStatusArea(this.uuid, this._button);
    }

    disable() {
        this._button?.destroy();
        this._button = null;
    }
}
