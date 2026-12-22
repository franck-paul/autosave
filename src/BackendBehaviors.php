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
use Dotclear\Helper\Html\Form\Number;
use Dotclear\Helper\Html\Form\Para;
use Exception;

class BackendBehaviors
{
    public static function jsLoad(): string
    {
        // Get and store user's prefs for plugin options
        $enabled = App::auth()->prefs()->get('interface')->getBool('autosave', false);
        if (!$enabled) {
            return '';
        }

        $delay = App::auth()->prefs()->get('interface')->getInt('autosave_delay', false);
        if ($delay < 5) {
            $delay = 30;
        }

        return
            App::backend()->page()->jsJson('autosave', [
                'enabled' => true,
                'delay'   => $delay,
                'blog'    => App::blog()->id(),
                'msg'     => [
                    'waiting'  => __('Autosave: waiting for first save...'),
                    'saved'    => __('Autosave: last save at %s'),
                    'saving'   => __('Autosave: saving...'),
                    'network'  => __('Autosave: network error, changes kept locally and will be retried.'),
                    'restored' => __('Autosave: local draft restored.'),
                    'found'    => __('Autosave: unsaved local draft found (%s).'),
                    'restore'  => __('Restore local version'),
                    'discard'  => __('Keep server version'),
                    'conflict' => __('Autosave: local draft conflicts with the current server version. Review before restoring.'),
                    'expired'  => __('Autosave: session expired, local draft kept.'),
                    'error'    => __('Autosave: save failed, local draft kept.'),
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

            App::auth()->prefs()->get('interface')->put('autosave', !empty($_POST['autosave_active']), App::userWorkspace()::WS_BOOL);
            App::auth()->prefs()->get('interface')->put('autosave_delay', $delay, App::userWorkspace()::WS_INT);
        } catch (Exception $exception) {
            App::error()->add($exception->getMessage());
        }

        return '';
    }

    public static function adminPreferencesForm(): string
    {
        // Add fieldset for plugin options

        $delay = App::auth()->prefs()->get('interface')->getInt('autosave_delay', false);
        if ($delay < 5) {
            $delay = 30;
        }

        echo (new Fieldset('autosave'))
            ->legend((new Legend(__('Autosave'))))
            ->fields([
                (new Para())->items([
                    (new Checkbox('autosave_active', App::auth()->prefs()->get('interface')->getBool('autosave', false)))
                        ->value(1)
                        ->label((new Label(__('Autosave entry during edition'), Label::INSIDE_TEXT_AFTER))),
                ]),
                (new Para())->items([
                    (new Number('autosave_delay', 5, 9_999, $delay))
                        ->default(30)
                        ->label((new Label(__('Save every (in seconds, default: 30):'), Label::INSIDE_TEXT_BEFORE))),
                ]),
            ])
            ->render();

        return '';
    }
}
