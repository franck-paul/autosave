<?php
declare(strict_types=1);

/**
 * @package Dotclear
 *
 * @copyright Olivier Meunier & Association Dotclear
 */
#
# DOT NOT MODIFY THIS FILE !
#

use Dotclear\Helper\L10n;

L10n::$locales['Autosave'] = 'Sauvegarde automatique';
L10n::$locales['Autosave entry during edition'] = 'Enregistrement automatique pendant l\'édition';
L10n::$locales['Autosave: waiting for first save...'] = 'Sauvegarde automatique : en attente d\'un premier enregistrement...';
L10n::$locales['Autosave: last save at %s'] = 'Sauvegarde automatique : dernier enregistrement à %s';
L10n::$locales['Autosave: saving...'] = 'Sauvegarde automatique : enregistrement en cours...';
L10n::$locales['Autosave: local draft saved in this browser.'] = 'Sauvegarde automatique : brouillon local enregistré dans ce navigateur.';
L10n::$locales['Autosave: network error, changes kept locally and will be retried.'] = 'Sauvegarde automatique : erreur réseau, les modifications ont été enregistrées localement et la tentative sera renouvelée.';
L10n::$locales['Autosave: network error; changes will be retried.'] = 'Sauvegarde automatique : erreur réseau ; les modifications seront renvoyées.';
L10n::$locales['Autosave: local draft restored.'] = 'Sauvegarde automatique : brouillon local restauré.';
L10n::$locales['Autosave: unsaved local draft found (%s).'] = 'Sauvegarde automatique : brouillon local non enregistré détecté (%s).';
L10n::$locales['Restore local version'] = 'Restaurer la version locale';
L10n::$locales['Keep server version'] = 'Conserver la version du serveur';
L10n::$locales['Autosave: local draft conflicts with the current server version. Review before restoring.'] = 'Sauvegarde automatique : le brouillon local est en conflit avec la version actuelle du serveur. Vérifiez avant de restaurer.';
L10n::$locales['Autosave: session expired, local draft kept.'] = 'Sauvegarde automatique : session expirée, brouillon local conservé.';
L10n::$locales['Autosave: session expired; changes are not stored locally.'] = 'Sauvegarde automatique : la session a expiré ; les modifications ne sont pas enregistrées localement.';
L10n::$locales['Autosave: save failed, local draft kept.'] = 'Sauvegarde automatique : échec de l\'enregistrement, brouillon local conservé.';
L10n::$locales['Autosave: save failed; changes are not stored locally.'] = 'Sauvegarde automatique : échec de l\'enregistrement ; les modifications ne sont pas enregistrées localement.';
L10n::$locales['Save local draft in this browser while editing'] = 'Enregistrer le brouillon local dans le navigateur pendant la modification';
L10n::$locales['Automatically save changes to the server'] = 'Enregistrer automatiquement les modifications sur le serveur';
L10n::$locales['Save every (in seconds, default: 30):'] = 'Enregistrer toutes les (en secondes, 30 par défaut) :';
L10n::$locales['This interval is used only for saving to the server; drafts saved locally are saved continuously.'] = 'Cet intervalle ne s\'applique qu\'à l\'enregistrement sur le serveur ; les brouillons enregistrés localement sont sauvegardés en continu.';
