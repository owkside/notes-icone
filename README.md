# Notes Icône

> **English summary.** Notes Icône is a GNOME Shell extension: an icon in the top bar opens
> your list of notes, each one a plain `.txt` file saved automatically. It targets
> **GNOME Shell 51** and its interface is **in French only**. It was created with the help
> of an AI (Claude, by Anthropic) and tested by its author. See [Installation](#installation).

![La liste des notes](captures/liste.png) ![Une note ouverte](captures/note.png)

Extension GNOME Shell : une icône dans la barre du haut ouvre la liste de vos notes.
Un clic sur une note l'ouvre ; le texte est enregistré automatiquement.

> Extension créée avec l'aide d'une IA (Claude, d'Anthropic), testée par son auteur et auditée avec l'aide de l'IA.
> Elle n'est **pas publiée sur extensions.gnome.org** : elle s'installe à la main (voir plus bas).

## Fonctions

- Liste des notes, de la plus récente à la plus ancienne, avec recherche
  (titre et contenu, sans tenir compte des majuscules ni des accents).
- **+** crée une note ; elle prend sa première ligne comme nom en la quittant.
- Par note : renommer, mettre à la corbeille.
- Dans une note : retour à la liste, **Nettoyer** (efface le texte après en avoir fait
  une copie de secours), **Restaurer** (échange le texte et la dernière copie),
  copier tout, coller, ouvrir le dossier des notes.
- Une note = un simple fichier texte `.txt` (UTF-8), lisible par n'importe quel éditeur.

## Installation

Version testée : **GNOME Shell 51** (Fedora 45, Wayland).

### Depuis une version publiée (le plus simple)

1. Téléchargez `notes-icone@owkside.github.io.shell-extension.zip` depuis la page
   [Releases](https://github.com/owkside/notes-icone/releases/latest).
2. Installez-le (adaptez le chemin si le zip est ailleurs) :

   ```sh
   gnome-extensions install --force ~/Téléchargements/notes-icone@owkside.github.io.shell-extension.zip
   ```

3. Déconnectez-vous puis reconnectez-vous (nécessaire sous Wayland).
4. Activez l'extension :

   ```sh
   gnome-extensions enable notes-icone@owkside.github.io
   ```

### Depuis le code source

```sh
git clone https://github.com/owkside/notes-icone.git
cd notes-icone
./outils/fabriquer-zip.sh
gnome-extensions install --force dist/notes-icone@owkside.github.io.shell-extension.zip
```

Puis déconnexion, reconnexion et `gnome-extensions enable`, comme ci-dessus.

## Où sont les notes

| Quoi | Où |
|---|---|
| Notes | `~/.local/share/notes-icone/notes/<titre>.txt` |
| Copie la plus récente (« Nettoyer ») | `notes/.sauvegardes/<titre>.txt` |
| 4 copies plus anciennes | `notes/.sauvegardes/anciennes/<titre>/2.txt` … `5.txt` |

Les dossiers sont en `700` et les fichiers en `600` : seul votre compte peut les lire.
Au démarrage, l'extension retire aussi les droits du groupe et des autres sur les fichiers
déjà présents (elle n'en ajoute jamais).

## Ce qui est supprimé, et quand

| Action | Ce qui se passe |
|---|---|
| Mettre une note à la corbeille | La note **et** ses copies de secours vont dans la corbeille du système (récupérables depuis Fichiers). |
| Nettoyer | Le texte devient une copie de secours, puis le champ est vidé. Si la copie ne peut pas être écrite, rien n'est effacé. 5 copies sont gardées par note ; la 6e plus ancienne part à la corbeille. |
| Restaurer | Échange le texte et la copie la plus récente : rien n'est perdu. |
| Quitter une note restée vide | Le fichier vide est supprimé (il n'y a rien à garder). |
| Vider la corbeille du système | Suppression définitive. |

## Limites

- Une note ne peut pas dépasser **64 Ko** (65 534 octets, environ 30 pages ; un caractère
  accentué compte pour 2 octets). Cette limite vient de GNOME : le champ de texte de Clutter
  ne garde pas davantage et couperait la fin. L'extension refuse donc d'ouvrir une note plus
  grosse : elle est signalée dans la liste (ouvrez-la avec un éditeur de texte, bouton Dossier).
- Un fichier qui n'est pas en UTF-8 n'est pas ouvert, pour ne pas abîmer ses accents.
- Un lien symbolique placé dans le dossier des notes est signalé dans la liste, mais n'est
  jamais suivi : ni ouvert, ni cherché, ni renommé, ni mis à la corbeille.
- Pas d'annulation (Ctrl+Z) : un texte effacé à la main sans « Nettoyer » n'a pas de copie.
- Le texte est enregistré 500 ms après la dernière frappe, et en quittant la note.
- Interface en français uniquement.

## Tests

`tests/tout.sh` vérifie la syntaxe puis lance chaque scénario de `tests/scenarios/` dans un
GNOME Shell sans écran (`gnome-shell --headless`), avec des notes factices dans un dossier
temporaire : vos vraies notes et l'extension installée ne sont jamais touchées.

## Licence

Copyright © 2026 owkside.
Distribuée sous licence **GNU GPL version 2 ou ultérieure** (GPL-2.0-or-later) :
voir [LICENSE](LICENSE).
