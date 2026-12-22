# autosave

[![Release](https://img.shields.io/github/v/release/franck-paul/autosave)](https://github.com/franck-paul/autosave/releases)
[![Date](https://img.shields.io/github/release-date/franck-paul/autosave)](https://github.com/franck-paul/autosave/releases)
[![Issues](https://img.shields.io/github/issues/franck-paul/autosave)](https://github.com/franck-paul/autosave/issues)
[![Licence](https://img.shields.io/github/license/franck-paul/autosave)](https://github.com/franck-paul/autosave/blob/main/LICENSE)

## Présentation

Enregistre automatiquement les billets et pages pendant leur édition dans l’administration de Dotclear.

## Fonctionnement

- Actif sur les formulaires d’édition de billet et de page (quand l’entrée possède déjà un identifiant).
- La sauvegarde distante déclenche un enregistrement réel de l’entrée (action `save` du formulaire), comme un enregistrement manuel.
- Un brouillon local est conservé dans le `localStorage` du navigateur à chaque modification.
- En cas de coupure réseau, d’erreur ou de session expirée, le brouillon local est conservé et une nouvelle tentative est faite automatiquement au retour de la connexion.
- Si un brouillon local plus récent est détecté (ou s’il entre en conflit avec la version chargée depuis le serveur), l’utilisateur peut choisir de le restaurer ou de l’abandonner.
- Pour une nouvelle entrée (avant le premier enregistrement manuel), aucune sauvegarde distante automatique n’est lancée afin d’éviter les doublons ; le brouillon local est tout de même conservé.

## Réglages

Préférence utilisateur (options utilisateur) :

- Activer/désactiver la sauvegarde automatique.
- Délai entre deux sauvegardes (en secondes, 30 par défaut, minimum 5).
