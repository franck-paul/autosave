/*global dotclear */
'use strict';

/**
 * Autosaves Dotclear's post and page editor form.
 *
 * Existing entries can be saved by submitting the regular edit form in the
 * background. Local draft storage and remote saving are independently
 * configurable. New entries are never submitted in the background, avoiding
 * accidental duplicates.
 */
dotclear.ready(() => {
  // Configuration is normally emitted before this script. Keep an early copy
  // because Dotclear's data helpers may not be ready by the time they are read.
  const parseConfig = (value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return null;
    }
    if (value.enabled === false) {
      return null;
    }
    return value;
  };

  const readConfigNow = () => {
    const direct = parseConfig(dotclear?.data?.autosave);
    if (direct) {
      return direct;
    }

    const el = document.getElementById('autosave-data');
    if (el?.textContent) {
      try {
        const data = parseConfig(JSON.parse(el.textContent));
        if (data) {
          return data;
        }
      } catch {
        // ignore
      }
    }

    return null;
  };

  const earlyConfig = readConfigNow();

  // Retry the supported configuration sources if the early read found none.
  const getConfig = () => {
    const early = parseConfig(earlyConfig);
    if (early) {
      return early;
    }

    const direct = parseConfig(dotclear?.data?.autosave);
    if (direct) {
      return direct;
    }

    const el = document.getElementById('autosave-data');
    if (el?.textContent) {
      try {
        const data = parseConfig(JSON.parse(el.textContent));
        if (data) {
          return data;
        }
      } catch {
        // ignore
      }
    }

    if (typeof dotclear?.getData === 'function') {
      try {
        const data = parseConfig(
          dotclear.getData('autosave', false, false),
        );
        if (data) {
          return data;
        }
      } catch {
        // ignore
      }
    }

    return null;
  };

  const init = () => {
    const config = getConfig();
    if (!config) {
      return;
    }

    // This plugin is loaded in the backend, but only operates on the entry form.
    const form = document.getElementById('entry-form');
    if (!(form instanceof HTMLFormElement)) {
      return;
    }

    const postIdField = form.querySelector('#id');
    const postId =
      postIdField instanceof HTMLInputElement ? postIdField.value.trim() : '';
    const localEnabled = config.local !== false;
    const remoteEnabled = config.remote !== false;
    // Creating an entry remotely can produce duplicates; wait for its first
    // manual save before enabling background submissions.
    const canRemoteSave = postId !== '' && remoteEnabled;
    const configuredDelay = Number(config.delay || 30);
    const delay = Math.max(
      5,
      Number.isFinite(configuredDelay) ? configuredDelay : 30,
    ) * 1000;
    const search = new URLSearchParams(globalThis.location.search);
    const type = String(
      config.type || (search.get('p') === 'pages' ? 'page' : 'post'),
    );
    const blog = String(
      config.blog || dotclear?.data?.blog_id || '',
    );
    const key = [
      'dc.autosave',
      blog,
      type,
      postId || 'new',
      globalThis.location.pathname,
    ].join(':');
    // The pre-save key lets the local-only draft for a new entry be identified
    // and removed once the entry has an ID.
    const newKey = [
      'dc.autosave',
      blog,
      type,
      'new',
      globalThis.location.pathname,
    ].join(':');

    const messages = Object.assign(
      {
        waiting: 'Autosave: waiting for first save...',
        saved: 'Autosave: last save at %s',
        saving: 'Autosave: saving...',
        localSaved: 'Autosave: local draft saved in this browser.',
        network:
          'Autosave: network error, changes kept locally and will be retried.',
        networkNoLocal: 'Autosave: network error; changes will be retried.',
        restored: 'Autosave: local draft restored.',
        found: 'Autosave: unsaved local draft found (%s).',
        restore: 'Restore local version',
        discard: 'Keep server version',
        conflict:
          'Autosave: local draft conflicts with the current server version. Review before restoring.',
        expired: 'Autosave: session expired, local draft kept.',
        expiredNoLocal:
          'Autosave: session expired; changes are not stored locally.',
        error: 'Autosave: save failed, local draft kept.',
        errorNoLocal: 'Autosave: save failed; changes are not stored locally.',
      },
      config.msg || {},
    );

    // `base` is the canonical snapshot last considered saved. `queued` records
    // edits made while a remote request is in flight; `applyingDraft` prevents
    // programmatic restoration from being mistaken for user input.
    const state = {
      timer: null,
      saving: false,
      queued: false,
      dirty: false,
      base: '',
      applyingDraft: 0,
    };

    const nowText = () => new Date().toLocaleTimeString();
    const format = (tpl, value) => String(tpl).replace('%s', value);

    const status = (() => {
      let node = document.getElementById('autosave-status');

      const ensureNode = () => {
        if (node instanceof HTMLElement && node.isConnected) {
          return node;
        }
        node = document.getElementById('autosave-status');
        if (!(node instanceof HTMLElement)) {
          node = document.createElement('p');
          node.id = 'autosave-status';
        }
        const anchor =
          document.querySelector('#content h2') ||
          document.querySelector('#content h1');
        if (anchor?.parentNode) {
          anchor.parentNode.insertBefore(node, anchor.nextSibling);
        } else if (form.parentNode) {
          form.parentNode.insertBefore(node, form);
        } else {
          document.body.appendChild(node);
        }
        return node;
      };

      return {
        set(text, kind) {
          const value = String(text ?? '').trim();
          if (value === '') {
            if (node instanceof HTMLElement) {
              node.remove();
            }
            return;
          }

          const el = ensureNode();
          el.textContent = value;
          el.classList.remove('warning', 'error', 'success', 'info');
          if (['warning', 'error', 'success', 'info'].includes(kind)) {
            el.classList.add(kind);
          }
        },
        get node() {
          return node instanceof HTMLElement && node.isConnected ? node : null;
        },
      };
    })();

    const actionBar = (() => {
      const bar = document.createElement('p');
      bar.className = 'autosave-actions';
      bar.hidden = true;
      bar.style.display = 'none';
      const restore = document.createElement('button');
      restore.type = 'button';
      restore.className = 'button submit';
      restore.textContent = messages.restore;
      const discard = document.createElement('button');
      discard.type = 'button';
      discard.className = 'button';
      discard.textContent = messages.discard;
      bar.append(restore, document.createTextNode(' '), discard);

      const attach = () => {
        const anchor =
          status.node ||
          document.querySelector('#content h2') ||
          document.querySelector('#content h1') ||
          form;
        if (anchor?.parentNode && bar.parentNode !== anchor.parentNode) {
          anchor.after(bar);
        } else if (!bar.isConnected && form.parentNode) {
          form.parentNode.insertBefore(bar, form);
        }
      };

      return {
        bar,
        restore,
        discard,
        show() {
          attach();
          bar.hidden = false;
          bar.style.display = '';
        },
        hide() {
          bar.hidden = true;
          bar.style.display = 'none';
        },
      };
    })();

    // Storage failures (for example quota or privacy restrictions) must not
    // prevent the editor from being used. Records are scoped by the key above.
    const storage = {
      read(k) {
        if (!localEnabled) return null;
        const storageKey = k || key;
        try {
          const raw = globalThis.localStorage?.getItem(storageKey);
          if (!raw) return null;
          const data = JSON.parse(raw);
          return data && typeof data === 'object' ? data : null;
        } catch {
          return null;
        }
      },
      write(value, k) {
        if (!localEnabled) return;
        const storageKey = k || key;
        try {
          globalThis.localStorage?.setItem(storageKey, JSON.stringify(value));
        } catch {
          // Ignore quota/privacy errors.
        }
      },
      remove(k) {
        const storageKey = k || key;
        try {
          globalThis.localStorage?.removeItem(storageKey);
        } catch {
          // Ignore.
        }
      },
    };

    const isIgnorableField = (el) => {
      if (!(el instanceof HTMLElement)) return true;
      if (el.classList.contains('autosave-ignore')) return true;
      const name = el.getAttribute('name') || '';
      if (!name) return true;
      if (name === 'save' || name === 'submit') return true;
      if (el instanceof HTMLInputElement) {
        const fieldType = (el.type || '').toLowerCase();
        if (
          ['file', 'submit', 'button', 'image', 'reset', 'password'].includes(
            fieldType,
          )
        )
          return true;
      }
      return el.disabled;
    };

    const syncEditors = () => {
      // During draft application, CKEditor may still be loading restored content.
      if (state.applyingDraft > 0) {
        return;
      }
      dotclear?.syncLegacyPostEditors?.();
      try {
        const ck = globalThis.CKEDITOR;
        if (ck?.instances) {
          for (const instName of Object.keys(ck.instances)) {
            ck.instances[instName]?.updateElement?.();
          }
        }
      } catch {
        // ignore
      }
    };

    const fieldEntries = () => {
      // Serialize successful, named controls in a stable order so equivalent
      // form states produce the same snapshot regardless of DOM field order.
      syncEditors();
      const entries = [];
      const elements = form.querySelectorAll('input, select, textarea');
      for (const el of elements) {
        if (isIgnorableField(el)) continue;
        const name = el.getAttribute('name');
        if (!name) continue;
        if (el instanceof HTMLInputElement) {
          const fieldType = (el.type || '').toLowerCase();
          if (fieldType === 'checkbox' || fieldType === 'radio') {
            if (el.checked) entries.push([name, el.value]);
            continue;
          }
          entries.push([name, el.value]);
          continue;
        }
        if (el instanceof HTMLSelectElement) {
          if (el.multiple) {
            for (const option of el.options) {
              if (option.selected) entries.push([name, option.value]);
            }
          } else {
            entries.push([name, el.value]);
          }
          continue;
        }
        if (el instanceof HTMLTextAreaElement) {
          entries.push([name, el.value]);
        }
      }
      entries.sort((a, b) =>
        a[0] === b[0]
          ? String(a[1]).localeCompare(String(b[1]))
          : a[0].localeCompare(b[0]),
      );
      return entries;
    };

    const snapshot = () => JSON.stringify(fieldEntries());
    const hash = (text) => {
      let h = 2_166_136_261;
      for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 16_777_619);
      }
      return (h >>> 0).toString(16);
    };

    const getDraftPayload = () => {
      // Keep repeated names as arrays (checkbox groups and multiple selects).
      const formData = {};
      for (const [name, value] of fieldEntries()) {
        if (Object.hasOwn(formData, name)) {
          const current = formData[name];
          if (Array.isArray(current)) current.push(value);
          else formData[name] = [current, value];
        } else {
          formData[name] = value;
        }
      }
      return formData;
    };

    const applyDraft = (data) => {
      if (!data || typeof data !== 'object') return;
      state.applyingDraft += 1;
      try {
        for (const [name, value] of Object.entries(data)) {
          // Session/CSRF tokens must come from the currently loaded server form.
          if (name === 'xd_check' || name === 'dcc') continue;
          const values = Array.isArray(value)
            ? value.map(String)
            : [String(value)];
          const selector = `[name="${CSS.escape(name)}"]`;
          const fields = form.querySelectorAll(selector);
          if (!fields.length) continue;
          for (const field of fields) {
            if (!(field instanceof HTMLElement) || isIgnorableField(field))
              continue;
            if (field instanceof HTMLInputElement) {
              const fieldType = (field.type || '').toLowerCase();
              if (fieldType === 'checkbox' || fieldType === 'radio') {
                field.checked = values.includes(field.value);
              } else {
                field.value = values[0] ?? '';
                field.dispatchEvent(new Event('input', { bubbles: true }));
                field.dispatchEvent(new Event('change', { bubbles: true }));
              }
              continue;
            }
            if (field instanceof HTMLTextAreaElement) {
              field.value = values[0] ?? '';
              field.dispatchEvent(new Event('input', { bubbles: true }));
              field.dispatchEvent(new Event('change', { bubbles: true }));
              continue;
            }
            if (field instanceof HTMLSelectElement) {
              if (field.multiple) {
                for (const option of field.options)
                  option.selected = values.includes(option.value);
              } else {
                field.value = values[0] ?? '';
              }
              field.dispatchEvent(new Event('change', { bubbles: true }));
            }
          }
        }

        // Sync restored content back to rich editors; their updates can be
        // asynchronous, so the guard remains active briefly after setData().
        try {
          const ck = globalThis.CKEDITOR;
          if (ck?.instances) {
            for (const instName of Object.keys(ck.instances)) {
              const inst = ck.instances[instName];
              const el = document.getElementById(instName);
              if (inst && el instanceof HTMLTextAreaElement)
                inst.setData(el.value);
            }
          }
        } catch {
          // ignore
        }
      } finally {
        // Keep the guard active while editors apply async changes, then compare
        // the settled form with the saved baseline.
        globalThis.setTimeout(() => {
          state.applyingDraft = Math.max(0, state.applyingDraft - 1);
          if (state.applyingDraft !== 0 || state.saving || state.queued) {
            return;
          }
          const settle = () => {
            if (state.saving || state.queued || state.applyingDraft > 0) {
              return;
            }
            syncEditors();
            state.dirty = snapshot() !== state.base;
            if (!state.dirty) {
              clearDirtyState();
            }
            // If dirty, the normal save flow will confirm and clear dirty state.
          };
          settle();
          // Save may still be in flight when draft guard was released.
          globalThis.setTimeout(settle, 500);
          globalThis.setTimeout(settle, 1500);
          globalThis.setTimeout(settle, 3000);
        }, 1500);
      }
    };

    const alignConfirmClose = () => {
      const page = dotclear?.confirmClosePage;
      if (!page) {
        return false;
      }

      // Update only this form's reference snapshot: rebuilding the whole map
      // can recapture stale intermediate editor state in other forms.
      const setSnapshot = () => {
        if (
          page.forms_snapshots instanceof Map &&
          typeof page.getFormKey === 'function' &&
          typeof page.getFormSnapshot === 'function'
        ) {
          page.forms_snapshots.set(
            page.getFormKey(form),
            page.getFormSnapshot(form),
          );
        }
      };
      syncEditors();
      setSnapshot();
      if (typeof page.resetForms === 'function') {
        page.resetForms(form.id || null);
      }
      syncEditors();
      setSnapshot();
      if (page.dirty_class) {
        form.classList.remove(page.dirty_class);
      }
      // confirm-close also treats CodeMirror's cm_dirty class as unsaved changes.
      for (const el of form.querySelectorAll('textarea.cm_dirty')) {
        el.classList.remove('cm_dirty');
      }
      page.form_submit = false;
      return (
        typeof page.hasUnsavedChanges !== 'function' ||
        !page.hasUnsavedChanges()
      );
    };

    const resetSavedEditors = () => {
      const ck = globalThis.CKEDITOR;
      if (!ck?.instances) {
        return;
      }
      for (const instName of Object.keys(ck.instances)) {
        const editor = ck.instances[instName];
        const element = editor?.element?.$;
        if (
          element instanceof HTMLElement &&
          form.contains(element) &&
          typeof editor.resetDirty === 'function'
        ) {
          try {
            editor.resetDirty();
          } catch (error) {
            console.error('Autosave could not reset CKEditor dirty state.', error);
          }
        }
      }
    };

    const clearDirtyState = () => {
      // Clear the local copy only after accepting the current form as the new
      // baseline, then keep confirm-close's snapshot aligned with editor state.
      state.base = snapshot();
      state.dirty = false;
      clearLocal();

      const align = () => {
        if (
          state.saving ||
          state.queued ||
          state.applyingDraft > 0 ||
          state.dirty
        ) {
          return;
        }
        // Content is confirmed saved: accept the current DOM, including editor
        // normalization that may have happened after the server response.
        state.base = snapshot();
        state.dirty = false;
        alignConfirmClose();
      };

      align();
      // confirm-close captures its initial snapshot at load + 1s; editors may settle async.
      globalThis.addEventListener('load', align, { once: true });
      for (const delay of [150, 400, 800, 1200, 1600, 2000, 3000, 4500, 6000]) {
        globalThis.setTimeout(align, delay);
      }
    };

    const saveLocal = (pending) => {
      if (!localEnabled) return null;
      // `baseHash` distinguishes a local edit based on this server version from
      // one that may conflict with a newer version; `snapshotHash` detects an
      // unchanged draft on the next page load.
      const snap = snapshot();
      const record = {
        v: 1,
        savedAt: Date.now(),
        postId,
        type,
        url: globalThis.location.href,
        baseHash: hash(state.base),
        snapshotHash: hash(snap),
        pending: Boolean(pending),
        form: getDraftPayload(),
      };
      storage.write(record);
      return record;
    };

    const clearLocal = (k) => {
      storage.remove(k || key);
    };

    const isOffline = () =>
      globalThis.navigator && globalThis.navigator.onLine === false;

    const setStatusWaiting = () => {
      if (!postId && remoteEnabled) {
        status.set(messages.waiting, 'info');
      } else {
        status.set('', 'info');
      }
    };

    const showDraftPrompt = (record, reason) => {
      const when = record?.savedAt
        ? new Date(record.savedAt).toLocaleString()
        : '';
      const msg =
        reason === 'conflict'
          ? messages.conflict
          : format(messages.found, when);
      status.set(msg, 'warning');
      actionBar.show();
      actionBar.restore.onclick = () => {
        // Restoring is an explicit user choice. Preserve the local record until
        // a remote save succeeds, or keep it as a local-only draft.
        applyDraft(record.form);
        actionBar.hide();

        const current = snapshot();
        state.dirty = current !== state.base;

        if (!state.dirty) {
          clearLocal();
          clearDirtyState();
          status.set(messages.restored, 'success');
          return;
        }

        // Keep local draft until remote save succeeds (or while offline).
        saveLocal(canRemoteSave && (isOffline() || state.saving));

        if (!canRemoteSave) {
          status.set(messages.restored, 'success');
          return;
        }

        if (isOffline()) {
          status.set(
            localEnabled ? messages.network : messages.networkNoLocal,
            'warning',
          );
          return;
        }

        status.set(messages.saving, 'info');
        if (state.saving) {
          state.queued = true;
        } else {
          void send();
        }
      };
      actionBar.discard.onclick = () => {
        clearLocal();
        actionBar.hide();
        if (canRemoteSave) {
          status.set('', 'info');
        } else {
          setStatusWaiting();
        }
      };
    };

    const send = async () => {
      if (!canRemoteSave || state.saving) {
        return;
      }
      const snap = snapshot();
      if (snap === state.base) {
        state.dirty = false;
        clearLocal();
        clearDirtyState();
        return;
      }
      if (isOffline()) {
        saveLocal(true);
        state.dirty = true;
        status.set(
          localEnabled ? messages.network : messages.networkNoLocal,
          'warning',
        );
        return;
      }

      state.saving = true;
      status.set(messages.saving, 'info');
      let savedOk = false;

      // Submit the same named fields as the editor form and retain its current
      // session tokens; do not serialize the draft's stale token values.
      const body = new FormData();
      for (const [name, value] of fieldEntries()) {
        body.append(name, value);
      }
      body.set('save', 'save');

      const controller = new AbortController();
      const timeout = globalThis.setTimeout(() => controller.abort(), 30_000);

      try {
        const response = await fetch(form.action || globalThis.location.href, {
          method: (form.method || 'POST').toUpperCase(),
          body,
          credentials: 'same-origin',
          signal: controller.signal,
          redirect: 'follow',
        });

        const text = await response.text();
        // The edit endpoint returns rendered HTML rather than a dedicated
        // autosave response. Detect authentication redirects and rendered
        // error pages before treating the submission as successful.
        const redirectedToAuth =
          /process=Auth|\/admin\/auth|name=["']user_pwd["']/.test(
            response.url,
          ) || /name=["']user_pwd["']/.test(text);
        const hasForm =
          text.includes('id="entry-form"') || text.includes("id='entry-form'");
        const hasError =
          /class="[^"]*\b(error|dc-error|message\s+error)\b[^"]*"/.test(text) ||
          /class="error"/.test(text);

        if (!response.ok || redirectedToAuth) {
          saveLocal(true);
          state.dirty = true;
          status.set(
            redirectedToAuth
              ? localEnabled
                ? messages.expired
                : messages.expiredNoLocal
              : localEnabled
                ? messages.network
                : messages.networkNoLocal,
            redirectedToAuth ? 'error' : 'warning',
          );
          return;
        }

        if (hasError || !hasForm) {
          saveLocal(true);
          state.dirty = true;
          status.set(
            hasError
              ? localEnabled
                ? messages.error
                : messages.errorNoLocal
              : localEnabled
                ? messages.network
                : messages.networkNoLocal,
            'warning',
          );
          return;
        }

        state.base = snap;
        // Rich editors do not always emit form-level input/change events. Check
        // again after the request so edits made in flight are not marked saved.
        state.dirty = snapshot() !== snap;
        if (state.dirty) {
          saveLocal(true);
          state.queued = true;
        } else {
          clearLocal();
          resetSavedEditors();
        }
        if (postId) clearLocal(newKey);
        savedOk = true;
        status.set(format(messages.saved, nowText()), 'success');
      } catch {
        saveLocal(true);
        state.dirty = true;
        status.set(
          localEnabled ? messages.network : messages.networkNoLocal,
          'warning',
        );
      } finally {
        globalThis.clearTimeout(timeout);
        state.saving = false;
        if (state.queued) {
          state.queued = false;
          void send();
        } else if (savedOk) {
          clearDirtyState();
        }
      }
    };

    const schedule = () => {
      if (state.timer) {
        globalThis.clearTimeout(state.timer);
      }
      state.timer = globalThis.setTimeout(async () => {
        state.timer = null;
        try {
          await send();
        } catch {
          // Keep scheduler alive.
        }
        schedule();
      }, delay);
    };

    const onChange = () => {
      if (state.applyingDraft > 0) {
        return;
      }

      const current = snapshot();
      state.dirty = current !== state.base;
      if (state.dirty) {
        // Persist each observed edit locally; remote work is deferred to the
        // timer, except when an earlier request must be followed by a save.
        saveLocal(canRemoteSave && (isOffline() || state.saving));
        if (!postId && remoteEnabled) {
          status.set(messages.waiting, 'info');
        } else if (localEnabled && !remoteEnabled) {
          status.set(messages.localSaved, 'info');
        }
        if (state.saving) {
          state.queued = true;
        }
        return;
      }
      const existingDraft = storage.read();
      if (existingDraft && !existingDraft.pending) {
        clearLocal();
      }
    };

    // Establish the server-rendered form as the baseline before looking for a
    // local draft. A saved ID also makes any pre-save draft obsolete.
    state.base = snapshot();
    if (postId) {
      // A real post id means old "new entry" draft is irrelevant.
      clearLocal(newKey);
    } else {
      setStatusWaiting();
    }

    const existing = storage.read();
    if (existing?.form && typeof existing.form === 'object') {
      const samePost = String(existing.postId || '') === postId;
      const currentHash = hash(state.base);
      const draftDiffers =
        Boolean(existing.snapshotHash) && existing.snapshotHash !== currentHash;
      const baseMatches = existing.baseHash === currentHash;

      if (samePost && draftDiffers) {
        if (existing.pending) {
          showDraftPrompt(existing, baseMatches ? 'pending' : 'conflict');
        } else if (baseMatches) {
          showDraftPrompt(existing, 'draft');
        } else {
          showDraftPrompt(existing, 'conflict');
        }
      } else if (samePost && !draftDiffers) {
        clearLocal();
      }
    }

    form.addEventListener('input', onChange);
    form.addEventListener('change', onChange);

    const boundEditors = new WeakSet();
    const bindEditorChanges = (editor) => {
      const element = editor?.element?.$;
      if (
        !editor ||
        boundEditors.has(editor) ||
        !(element instanceof HTMLElement) ||
        !form.contains(element) ||
        typeof editor.on !== 'function'
      ) {
        return;
      }
      boundEditors.add(editor);
      editor.on('change', onChange);
    };

    const ck = globalThis.CKEDITOR;
    if (ck) {
      for (const instName of Object.keys(ck.instances || {})) {
        bindEditorChanges(ck.instances[instName]);
      }
      ck.on?.('instanceReady', (event) => {
        bindEditorChanges(event.editor);
      });
    }

    globalThis.addEventListener('online', () => {
      if (canRemoteSave && state.dirty) {
        const snap = snapshot();
        if (snap !== state.base) {
          state.dirty = true;
          void send();
        }
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && state.dirty) {
        saveLocal(canRemoteSave && (isOffline() || state.saving));
      }
    });

    if (!canRemoteSave) {
      // Do not schedule requests for new entries or when remote saving is off.
      return;
    }

    // Retry a pending local save immediately only when it was based on the
    // exact form version currently loaded from the server.
    if (
      existing?.pending &&
      String(existing.postId || '') === postId &&
      existing.baseHash === hash(state.base)
    ) {
      state.dirty = snapshot() !== state.base;
      if (state.dirty && !isOffline()) {
        void send();
      } else if (state.dirty) {
        status.set(messages.network, 'warning');
      }
    }

    schedule();
  };

  init();
});
