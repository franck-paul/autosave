<?php

/**
 * @brief autosave, a plugin for Dotclear 2
 *
 * @package Dotclear
 * @subpackage Plugins
 *
 * @author Franck Paul and contributors
 *
 * @copyright Franck Paul contact@open-time.net
 * @copyright GPL-2.0 https://www.gnu.org/licenses/gpl-2.0.html
 */

declare(strict_types=1);

namespace Dotclear\Plugin\autosave;

use Dotclear\App;
use Dotclear\Helper\Html\Form\Checkbox;
use Dotclear\Helper\Html\Form\Fieldset;
use Dotclear\Helper\Html\Form\Label;
use Dotclear\Helper\Html\Form\Legend;
use Dotclear\Helper\Html\Form\Note;
use Dotclear\Helper\Html\Form\Number;
use Dotclear\Helper\Html\Form\Para;
use Exception;

class BackendBehaviors
{
    public static function jsLoad(): string
    {
        // Get and store user's prefs for plugin options
        $prefs        = App::auth()->prefs()->get('interface');
        $localEnabled = $prefs->getBool('autosave', false);
        // Keep the historical behavior for users who have not saved the new
        // independent remote-save preference yet.
        $remoteEnabled = $prefs->getBool('autosave_remote') ?? $localEnabled;
        if (!$localEnabled && !$remoteEnabled) {
            return '';
        }

        $delay = $prefs->getInt('autosave_delay', false);
        if ($delay < 5) {
            $delay = 30;
        }

        return
            App::backend()->page()->jsJson('autosave', [
                'enabled' => true,
                'local'   => $localEnabled,
                'remote'  => $remoteEnabled,
                'delay'   => $delay,
                'blog'    => App::blog()->id(),
                'msg'     => [
                    'waiting'        => __('Autosave: waiting for first save...'),
                    'saved'          => __('Autosave: last save at %s'),
                    'saving'         => __('Autosave: saving...'),
                    'localSaved'     => __('Autosave: local draft saved in this browser.'),
                    'network'        => __('Autosave: network error, changes kept locally and will be retried.'),
                    'networkNoLocal' => __('Autosave: network error; changes will be retried.'),
                    'restored'       => __('Autosave: local draft restored.'),
                    'found'          => __('Autosave: unsaved local draft found (%s).'),
                    'restore'        => __('Restore local version'),
                    'discard'        => __('Keep server version'),
                    'conflict'       => __('Autosave: local draft conflicts with the current server version. Review before restoring.'),
                    'expired'        => __('Autosave: session expired, local draft kept.'),
                    'expiredNoLocal' => __('Autosave: session expired; changes are not stored locally.'),
                    'error'          => __('Autosave: save failed, local draft kept.'),
                    'errorNoLocal'   => __('Autosave: save failed; changes are not stored locally.'),
                ],
            ]) .
            My::jsLoad('autosave.js');
    }

    public static function adminBeforeUserOptionsUpdate(): string
    {
        // Get and store user's prefs for plugin options
        try {
            $delay = isset($_POST['autosave_delay']) && is_numeric($_POST['autosave_delay']) ? (int) $_POST['autosave_delay'] : 30;
            if ($delay < 5) {
                $delay = 30; // seconds
            }
            if ($delay > 9999) {
                $delay = 9999;
            }

            $prefs = App::auth()->prefs()->get('interface');
            $prefs->put('autosave', !empty($_POST['autosave_active']), App::userWorkspace()::WS_BOOL);
            $prefs->put('autosave_remote', !empty($_POST['autosave_remote_active']), App::userWorkspace()::WS_BOOL);
            $prefs->put('autosave_delay', $delay, App::userWorkspace()::WS_INT);
        } catch (Exception $exception) {
            App::error()->add($exception->getMessage());
        }

        return '';
    }

    public static function adminPreferencesForm(): string
    {
        // Add fieldset for plugin options

        $prefs         = App::auth()->prefs()->get('interface');
        $localEnabled  = $prefs->getBool('autosave', false);
        $remoteEnabled = $prefs->getBool('autosave_remote') ?? $localEnabled;
        $delay         = $prefs->getInt('autosave_delay', false);
        if ($delay < 5) {
            $delay = 30;
        }

        echo (new Fieldset('autosave'))
            ->legend((new Legend(__('Autosave'))))
            ->fields([
                (new Para())->items([
                    (new Checkbox('autosave_active', $localEnabled))
                        ->value(1)
                        ->label(
                            (new Label(__('Save local draft in this browser while editing'), Label::INSIDE_TEXT_AFTER))
                        ),
                ]),
                (new Para())->items([
                    (new Checkbox('autosave_remote_active', $remoteEnabled))
                        ->value(1)
                        ->label(
                            (new Label(__('Automatically save changes to the server'), Label::INSIDE_TEXT_AFTER))
                        ),
                ]),
                (new Para())->items([
                    (new Number('autosave_delay', 5, 9_999, $delay))
                        ->default(30)
                        ->label((new Label(__('Save every (in seconds, default: 30):'), Label::INSIDE_TEXT_BEFORE))),
                ]),
                (new Note())
                    ->class('form-note')
                    ->text(__('This interval is used only for saving to the server; drafts saved locally are saved continuously.')),
            ])
            ->render();

        return '';
    }
}
