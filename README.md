# autosave

[![Release](https://img.shields.io/github/v/release/franck-paul/autosave)](https://github.com/franck-paul/autosave/releases)
[![Date](https://img.shields.io/github/release-date/franck-paul/autosave)](https://github.com/franck-paul/autosave/releases)
[![Issues](https://img.shields.io/github/issues/franck-paul/autosave)](https://github.com/franck-paul/autosave/issues)
[![Licence](https://img.shields.io/github/license/franck-paul/autosave)](https://github.com/franck-paul/autosave/blob/main/LICENSE)

## Présentation

Enregistre automatiquement les billets et pages pendant leur édition dans l’administration de Dotclear.

## Fonctionnement

- Actif sur les formulaires d’édition de billet et de page.
- La sauvegarde locale dans le `localStorage` du navigateur et la sauvegarde distante sont configurables indépendamment.
- Si elle est activée, la sauvegarde distante déclenche un enregistrement réel de l’entrée (action `save` du formulaire), comme un enregistrement manuel, au délai configuré.
- Si la sauvegarde locale est activée, un brouillon est conservé dans le navigateur à chaque modification. En cas de coupure réseau, d’erreur ou de session expirée, ce brouillon est conservé et une nouvelle tentative distante est faite au retour de la connexion si la sauvegarde distante est aussi activée.
- Sans sauvegarde locale, les modifications ne sont pas récupérables après la fermeture de la page si une sauvegarde serveur n’a pas abouti. Le `localStorage` est propre au navigateur et n’est pas synchronisé entre appareils.
- Si un brouillon local plus récent est détecté (ou s’il entre en conflit avec la version chargée depuis le serveur), l’utilisateur peut choisir de le restaurer ou de l’abandonner.
- Pour une nouvelle entrée (avant le premier enregistrement manuel), aucune sauvegarde distante automatique n’est lancée afin d’éviter les doublons ; le brouillon local est tout de même conservé si cette option est activée.

## Réglages

Préférences utilisateur :

- Activer/désactiver la sauvegarde locale dans ce navigateur.
- Activer/désactiver séparément la sauvegarde automatique sur le serveur.
- Délai entre deux sauvegardes serveur (en secondes, 30 par défaut, minimum 5).

## Conception

L'IA OpenCode a été mise à contribution pour reprendre et valider la logique du script autosave.js
