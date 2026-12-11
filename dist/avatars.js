// Per-profile editable avatars synced with Supabase cloud accounts (with localStorage cache).
((root) => {
  const members = ['wakengwapo', 'kdumangas', 'cheshe', 'joemme', 'guest'];
  const STORAGE_KEY = 'blue-maruya-avatars:v1';
  const MAX_DATA_URL_LENGTH = 140000;
  const VALID_DATA_URL = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

  const profileLabels = {
    wakengwapo: 'Waken',
    kdumangas: 'Kristine',
    cheshe: 'Cheshe',
    joemme: 'Joemme',
    guest: 'Guest'
  };

  function isValidAvatar(value) {
    return typeof value === 'string' && value.length > 32 && value.length <= MAX_DATA_URL_LENGTH && VALID_DATA_URL.test(value);
  }

  function registerAccount(username, label) {
    if (typeof username !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,29}$/.test(username)) return;
    if (!members.includes(username)) members.push(username);
    if (typeof label === 'string' && label.trim()) profileLabels[username] = label.trim().slice(0, 40);
  }

  function create(storage) {
    function readAll() {
      try {
        const parsed = JSON.parse(storage.getItem(STORAGE_KEY) || '{}');
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        const clean = {};
        for (const username of members) {
          if (isValidAvatar(parsed[username])) clean[username] = parsed[username];
        }
        return clean;
      } catch {
        return {};
      }
    }

    function writeAll(map) {
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(map));
        return true;
      } catch {
        return false;
      }
    }

    function get(username) {
      if (!members.includes(username)) return null;
      return readAll()[username] || null;
    }

    function set(username, dataUrl) {
      if (!members.includes(username) || !isValidAvatar(dataUrl)) return false;
      const map = readAll();
      map[username] = dataUrl;
      return writeAll(map);
    }

    function remove(username) {
      if (!members.includes(username)) return false;
      const map = readAll();
      delete map[username];
      return writeAll(map);
    }

    return { members, isValidAvatar, registerAccount, readAll, get, set, remove };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { create, members, isValidAvatar };
    return;
  }

  const store = create({
    getItem: key => root.localStorage.getItem(key),
    setItem: (key, value) => root.localStorage.setItem(key, value)
  });

  function applyAvatarToElement(el, username, customUrl) {
    if (!el) return;
    if (customUrl) {
      el.style.setProperty('--custom-avatar', `url("${customUrl}")`);
      el.dataset.hasCustomAvatar = 'true';
    } else {
      el.style.removeProperty('--custom-avatar');
      delete el.dataset.hasCustomAvatar;
    }
  }

  function applyAll() {
    const map = store.readAll();

    document.querySelectorAll('[data-profile-target]').forEach(card => {
      const username = card.dataset.profileTarget;
      const art = card.querySelector('.profile-art');
      if (!art) return;
      const custom = map[username] || null;
      let img = art.querySelector('.profile-custom-img');
      if (custom) {
        if (!img) {
          img = document.createElement('img');
          img.className = 'profile-custom-img';
          img.alt = '';
          art.append(img);
        }
        if (img.src !== custom) img.src = custom;
        art.dataset.hasCustomAvatar = 'true';
      } else {
        if (img) img.remove();
        delete art.dataset.hasCustomAvatar;
      }
    });

    document.querySelectorAll('[data-avatar]').forEach(el => {
      const username = el.dataset.avatar;
      applyAvatarToElement(el, username, map[username] || null);
    });
  }

  async function saveAvatarToCloud(dataUrl) {
    const response = await fetch('/api/auth', {
      method: 'PATCH',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'avatar', avatar: dataUrl || null })
    });
    const text = await response.text();
    let data = {};
    if (text) { try { data = JSON.parse(text); } catch {} }
    if (!response.ok) throw new Error(data.error || 'Could not sync avatar to cloud.');
    return data;
  }

  function syncProfiles(profiles) {
    if (!Array.isArray(profiles)) return;
    const map = store.readAll();
    let changed = false;
    for (const profile of profiles) {
      if (!profile?.username) continue;
      registerAccount(profile.username, profile.displayName);
      if (isValidAvatar(profile.avatar)) {
        if (map[profile.username] !== profile.avatar) {
          map[profile.username] = profile.avatar;
          changed = true;
        }
      } else if (profile.avatar === null && map[profile.username]) {
        delete map[profile.username];
        changed = true;
      }
    }
    if (changed) {
      try { root.localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch {}
    }
    applyAll();
  }

  function processImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file || !String(file.type || '').startsWith('image/')) {
        reject(new Error('Please choose an image file (JPG, PNG, or WebP).'));
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        reject(new Error('Please pick an image smaller than 15 MB.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read that image. Try another file.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('This image format could not be loaded. Try JPG, PNG, or WebP.'));
        img.onload = () => {
          const size = 256;
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Image processing is not supported in this browser.'));
            return;
          }
          const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
          const sx = Math.max(0, ((img.naturalWidth || img.width) - minSide) / 2);
          const sy = Math.max(0, ((img.naturalHeight || img.height) - minSide) / 2);
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

          let dataUrl = canvas.toDataURL('image/jpeg', 0.84);
          if (dataUrl.length > MAX_DATA_URL_LENGTH) {
            dataUrl = canvas.toDataURL('image/jpeg', 0.68);
          }
          if (!isValidAvatar(dataUrl)) {
            reject(new Error('Processed image is too large. Try a simpler image.'));
            return;
          }
          resolve(dataUrl);
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  let activeUser = null;

  function initEditor() {
    const dialog = document.querySelector('#avatarDialog');
    const preview = document.querySelector('#avatarPreview');
    const nameEl = document.querySelector('#avatarProfileName');
    const fileInput = document.querySelector('#avatarFileInput');
    const uploadBtn = document.querySelector('#avatarUploadBtn');
    const resetBtn = document.querySelector('#avatarResetBtn');
    const closeBtn = document.querySelector('#closeAvatarDialog');
    const dropZone = document.querySelector('#avatarDropZone');
    const statusEl = document.querySelector('#avatarDialogMessage');

    if (!dialog || !preview || !fileInput) return;

    function setStatus(text = '', error = false) {
      if (!statusEl) return;
      statusEl.textContent = text;
      statusEl.classList.toggle('is-error', error);
    }

    function syncDialog() {
      if (!activeUser) return;
      const custom = store.get(activeUser);
      preview.dataset.avatar = activeUser;
      applyAvatarToElement(preview, activeUser, custom);
      const current = root.memberAuth?.currentMember?.();
      const label = (current?.username === activeUser && current.displayName) || profileLabels[activeUser] || activeUser;
      if (nameEl) nameEl.textContent = label;
      if (resetBtn) resetBtn.hidden = !custom;
    }

    function closeDialog() {
      dialog.close();
      if (!document.querySelector('dialog[open]')) {
        document.body.classList.remove('dialog-open');
      }
      fileInput.value = '';
      setStatus('');
    }

    async function handleFile(file) {
      if (!activeUser || !file) return;
      setStatus('Uploading profile photo…');
      try {
        const dataUrl = await processImageFile(file);
        registerAccount(activeUser);
        if (!store.set(activeUser, dataUrl)) {
          throw new Error('Could not save on this device (storage may be full).');
        }
        applyAll();
        syncDialog();
        try {
          await saveAvatarToCloud(dataUrl);
          setStatus('Profile photo saved to your cloud account!');
        } catch {
          setStatus('Saved on this device (cloud sync will retry next time).');
        }
        root.dispatchEvent(new CustomEvent('avatar:updated', { detail: { username: activeUser, avatar: dataUrl } }));
      } catch (error) {
        setStatus(error.message || 'Could not update avatar.', true);
      } finally {
        fileInput.value = '';
      }
    }

    uploadBtn?.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) handleFile(file);
    });

    resetBtn?.addEventListener('click', async () => {
      if (!activeUser) return;
      store.remove(activeUser);
      applyAll();
      syncDialog();
      setStatus('Restoring default avatar…');
      try {
        await saveAvatarToCloud(null);
        setStatus('Restored default avatar.');
      } catch {
        setStatus('Restored default avatar on this device.');
      }
      root.dispatchEvent(new CustomEvent('avatar:updated', { detail: { username: activeUser, avatar: null } }));
    });

    dropZone?.addEventListener('click', () => fileInput.click());
    dropZone?.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        fileInput.click();
      }
    });
    ['dragenter', 'dragover'].forEach(type => {
      dropZone?.addEventListener(type, event => {
        event.preventDefault();
        dropZone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach(type => {
      dropZone?.addEventListener(type, event => {
        event.preventDefault();
        dropZone.classList.remove('is-dragover');
      });
    });
    dropZone?.addEventListener('drop', event => {
      const file = event.dataTransfer?.files?.[0];
      if (file) handleFile(file);
    });

    closeBtn?.addEventListener('click', closeDialog);
    dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
    dialog.addEventListener('click', event => {
      const rect = dialog.getBoundingClientRect();
      if (
        event.target === dialog &&
        (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)
      ) {
        closeDialog();
      }
    });

    document.addEventListener('click', event => {
      const trigger = event.target.closest('[data-edit-avatar]');
      if (!trigger) return;
      event.preventDefault();
      event.stopPropagation();
      if (!root.memberAuth?.isAuthenticated?.()) return;
      const targetUser = root.memberAuth.currentMember()?.username;
      if (targetUser) {
        registerAccount(targetUser, root.memberAuth.currentMember()?.displayName);
        openEditor(targetUser);
      }
    });

    function openEditor(username) {
      if (!root.memberAuth?.isAuthenticated?.()) return;
      const signedInUser = root.memberAuth.currentMember()?.username;
      if (!username || username !== signedInUser) return;
      registerAccount(username, root.memberAuth.currentMember()?.displayName);
      activeUser = username;
      setStatus('');
      syncDialog();
      if (!dialog.open) dialog.showModal();
      document.body.classList.add('dialog-open');
    }

    root.profileAvatars.openEditor = openEditor;
  }

  root.profileAvatars = {
    registerAccount,
    syncProfiles,
    get: store.get,
    set: (username, dataUrl) => {
      registerAccount(username);
      const ok = store.set(username, dataUrl);
      if (ok) applyAll();
      return ok;
    },
    remove: username => {
      const ok = store.remove(username);
      if (ok) applyAll();
      return ok;
    },
    applyAll,
    openEditor: () => {}
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { initEditor(); applyAll(); });
  } else {
    initEditor();
    applyAll();
  }
})(typeof window !== 'undefined' ? window : globalThis);
