/*global dotclear */
'use strict';

dotclear.ready(() => {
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

  // Capture config early: JSON script tag is emitted just before this script.
  const earlyConfig = readConfigNow();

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

    const form = document.getElementById('entry-form');
    if (!(form instanceof HTMLFormElement)) {
      return;
    }

    const postIdField = form.querySelector('#id');
    const postId =
      postIdField instanceof HTMLInputElement ? postIdField.value.trim() : '';
    const canRemoteSave = postId !== '';
    const delay = Math.max(5, Number(config.delay || 30)) * 1000;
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
        network:
          'Autosave: network error, changes kept locally and will be retried.',
        restored: 'Autosave: local draft restored.',
        found: 'Autosave: unsaved local draft found (%s).',
        restore: 'Restore local version',
        discard: 'Keep server version',
        conflict:
          'Autosave: local draft conflicts with the current server version. Review before restoring.',
        expired: 'Autosave: session expired, local draft kept.',
        error: 'Autosave: save failed, local draft kept.',
      },
      config.msg || {},
    );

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
      restore.className = 'button';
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

    const storage = {
      read(k) {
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
          if (name === 'xd_check' || name === 'dcc') continue; // keep current session token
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

        // Sync restored content back to rich editors.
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
        // Keep guard active while editors apply async changes.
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

      // Update only this form's reference snapshot (getCurrentForms() rebuilds
      // the whole map and can recapture stale intermediate editor state).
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

    const clearDirtyState = () => {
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
        // Content is confirmed saved: accept the current DOM (including editor normalization).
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
      if (!canRemoteSave) {
        status.set(messages.waiting, 'info');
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
        saveLocal(isOffline() || state.saving);

        if (!canRemoteSave) {
          status.set(messages.restored, 'success');
          return;
        }

        if (isOffline()) {
          status.set(messages.network, 'warning');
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
        status.set(messages.network, 'warning');
        return;
      }

      state.saving = true;
      status.set(messages.saving, 'info');
      let savedOk = false;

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
            redirectedToAuth ? messages.expired : messages.network,
            redirectedToAuth ? 'error' : 'warning',
          );
          return;
        }

        if (hasError || !hasForm) {
          saveLocal(true);
          state.dirty = true;
          status.set(hasError ? messages.error : messages.network, 'warning');
          return;
        }

        state.base = snap;
        state.dirty = false;
        clearLocal();
        if (postId) clearLocal(newKey);
        savedOk = true;
        status.set(format(messages.saved, nowText()), 'success');
      } catch {
        saveLocal(true);
        state.dirty = true;
        status.set(messages.network, 'warning');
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
        saveLocal(isOffline() || state.saving);
        if (!canRemoteSave) {
          status.set(messages.waiting, 'info');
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

    // Initial state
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

    globalThis.addEventListener('online', () => {
      const record = storage.read();
      if (record?.pending) {
        const snap = snapshot();
        if (snap !== state.base) {
          state.dirty = true;
          void send();
        }
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        const snap = snapshot();
        if (snap !== state.base) {
          saveLocal(isOffline() || state.saving);
        }
      }
    });

    if (!canRemoteSave) {
      // New entry: keep local draft only, no remote autosave to avoid duplicate creation.
      return;
    }

    // If there is a pending draft matching current base, try now.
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
