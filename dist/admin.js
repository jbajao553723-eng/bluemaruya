// Waken-only Admin Panel for managing club members, passwords, avatars, and login lockouts.
(() => {
  const dialog = document.querySelector('#adminDialog');
  const openBtn = document.querySelector('#adminButton');
  const closeBtn = document.querySelector('#closeAdmin');
  const statusBadge = document.querySelector('#adminDbBadge');
  const memberList = document.querySelector('#adminMemberList');
  const lockoutList = document.querySelector('#adminLockoutList');
  const clearLockoutsBtn = document.querySelector('#adminClearLockouts');
  const createForm = document.querySelector('#adminCreateForm');
  const createMsg = document.querySelector('#adminCreateMessage');
  const panelMsg = document.querySelector('#adminPanelMessage');

  if (!dialog || !openBtn) return;

  function setMsg(el, text = '', error = false) {
    if (!el) return;
    el.textContent = text;
    el.classList.toggle('is-error', error);
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  async function adminApi(options = {}) {
    const response = await fetch('/api/admin', {
      credentials: 'same-origin',
      cache: 'no-store',
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      }
    });
    const text = await response.text();
    let data = {};
    if (text) { try { data = JSON.parse(text); } catch {} }
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  }

  function closeDialog() {
    dialog.close();
    if (!document.querySelector('dialog[open]')) document.body.classList.remove('dialog-open');
    setMsg(createMsg, '');
    setMsg(panelMsg, '');
  }

  function renderMembers(members, supabaseEnabled) {
    if (!memberList) return;
    memberList.replaceChildren();
    for (const m of members) {
      const card = document.createElement('div');
      card.className = 'admin-member-row';
      const initial = (m.displayName || m.username || '?')[0].toUpperCase();
      card.innerHTML = `
        <div class="admin-member-info">
          <span class="profile-avatar admin-member-avatar" data-avatar="${escapeHtml(m.username)}">${escapeHtml(initial)}</span>
          <div class="admin-member-meta">
            <strong>${escapeHtml(m.displayName)} ${m.isAdmin ? '<span class="admin-tag">ADMIN</span>' : ''}</strong>
            <small>@${escapeHtml(m.username)}${m.avatar ? ' · Custom photo' : ''}</small>
          </div>
        </div>
        <div class="admin-member-actions">
          <button type="button" class="button button-secondary admin-mini-btn" data-admin-action="rename" data-user="${escapeHtml(m.username)}">Rename</button>
          <button type="button" class="button button-secondary admin-mini-btn" data-admin-action="password" data-user="${escapeHtml(m.username)}">Reset PW</button>
          ${m.avatar ? `<button type="button" class="button button-secondary admin-mini-btn" data-admin-action="clear-avatar" data-user="${escapeHtml(m.username)}">Reset Photo</button>` : ''}
          ${!m.isAdmin && supabaseEnabled ? `<button type="button" class="button button-secondary admin-mini-btn is-danger" data-admin-action="delete" data-user="${escapeHtml(m.username)}">Delete</button>` : ''}
        </div>
      `;
      memberList.append(card);
    }
    window.profileAvatars?.syncProfiles?.(members);
  }

  function renderLockouts(lockouts) {
    if (!lockoutList) return;
    lockoutList.replaceChildren();
    if (!lockouts?.length) {
      lockoutList.innerHTML = '<p class="admin-empty-note">No active login lockouts or failed-attempt throttles.</p>';
      if (clearLockoutsBtn) clearLockoutsBtn.hidden = true;
      return;
    }
    if (clearLockoutsBtn) clearLockoutsBtn.hidden = false;
    for (const item of lockouts) {
      const mins = Math.max(1, Math.ceil((item.until - Date.now()) / 60000));
      const row = document.createElement('div');
      row.className = 'admin-lockout-row';
      row.innerHTML = `<span><strong>${escapeHtml(item.key)}</strong> · ${item.count} attempts · ~${mins}m left</span>`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'button button-secondary admin-mini-btn';
      btn.textContent = 'Unlock';
      btn.onclick = async () => {
        try {
          await adminApi({ method: 'PATCH', body: JSON.stringify({ action: 'clear-lockouts', key: item.key }) });
          setMsg(panelMsg, `Cleared throttle for ${item.key}.`);
          loadAdminData();
        } catch (err) {
          setMsg(panelMsg, err.message, true);
        }
      };
      row.append(btn);
      lockoutList.append(row);
    }
  }

  async function loadAdminData() {
    setMsg(panelMsg, 'Loading club accounts…');
    try {
      const data = await adminApi();
      if (statusBadge) {
        statusBadge.textContent = data.supabaseEnabled ? 'SUPABASE CLOUD CONNECTED' : 'LOCAL / BLOB FALLBACK';
        statusBadge.classList.toggle('is-live', Boolean(data.supabaseEnabled));
      }
      renderMembers(data.members || [], data.supabaseEnabled);
      renderLockouts(data.lockouts || []);
      setMsg(panelMsg, '');
    } catch (error) {
      setMsg(panelMsg, error.message || 'Could not load admin panel.', true);
    }
  }

  memberList?.addEventListener('click', async event => {
    const btn = event.target.closest('[data-admin-action]');
    if (!btn) return;
    const action = btn.dataset.adminAction;
    const username = btn.dataset.user;
    if (!username) return;

    try {
      if (action === 'rename') {
        const nextName = window.prompt(`New display name for @${username}:`);
        if (!nextName || !nextName.trim()) return;
        const res = await adminApi({ method: 'PATCH', body: JSON.stringify({ username, displayName: nextName.trim() }) });
        setMsg(panelMsg, res.message);
        await loadAdminData();
        window.dispatchEvent(new Event('profiles:changed'));
      } else if (action === 'password') {
        const nextPw = window.prompt(`New password for @${username} (8+ characters):`);
        if (!nextPw) return;
        const res = await adminApi({ method: 'PATCH', body: JSON.stringify({ username, password: nextPw }) });
        setMsg(panelMsg, res.message);
        await loadAdminData();
      } else if (action === 'clear-avatar') {
        const res = await adminApi({ method: 'PATCH', body: JSON.stringify({ username, clearAvatar: true }) });
        setMsg(panelMsg, res.message);
        await loadAdminData();
      } else if (action === 'delete') {
        if (!window.confirm(`Delete @${username} and all their synced watchlist/history? This cannot be undone.`)) return;
        const res = await adminApi({ method: 'DELETE', body: JSON.stringify({ username }) });
        setMsg(panelMsg, res.message);
        await loadAdminData();
        window.dispatchEvent(new Event('profiles:changed'));
      }
    } catch (error) {
      setMsg(panelMsg, error.message || 'Action failed.', true);
    }
  });

  createForm?.addEventListener('submit', async event => {
    event.preventDefault();
    const submitBtn = createForm.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    setMsg(createMsg, 'Creating member…');
    try {
      const payload = {
        username: createForm.adminNewUsername.value.trim().toLowerCase(),
        displayName: createForm.adminNewDisplayName.value.trim(),
        password: createForm.adminNewPassword.value
      };
      const res = await adminApi({ method: 'POST', body: JSON.stringify(payload) });
      createForm.reset();
      setMsg(createMsg, res.message);
      await loadAdminData();
      window.dispatchEvent(new Event('profiles:changed'));
    } catch (error) {
      setMsg(createMsg, error.message || 'Could not create member.', true);
    } finally {
      submitBtn.disabled = false;
    }
  });

  clearLockoutsBtn?.addEventListener('click', async () => {
    try {
      const res = await adminApi({ method: 'PATCH', body: JSON.stringify({ action: 'clear-lockouts' }) });
      setMsg(panelMsg, res.message);
      loadAdminData();
    } catch (error) {
      setMsg(panelMsg, error.message, true);
    }
  });

  openBtn.addEventListener('click', () => {
    if (!window.memberAuth?.currentMember?.()?.isAdmin) return;
    window.profileMenu?.close?.();
    if (!dialog.open) dialog.showModal();
    document.body.classList.add('dialog-open');
    loadAdminData();
  });

  closeBtn?.addEventListener('click', closeDialog);
  dialog.addEventListener('cancel', event => { event.preventDefault(); closeDialog(); });
  dialog.addEventListener('click', event => {
    const rect = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) {
      closeDialog();
    }
  });
})();
