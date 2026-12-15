(() => {
  const screen = document.querySelector('#loginScreen');
  const shell = document.querySelector('#appShell');
  const form = document.querySelector('#loginForm');
  const message = document.querySelector('#loginMessage');
  const submit = document.querySelector('#loginSubmit');
  const password = document.querySelector('#password');
  let signedIn = false;
  let checking = false;
  let member = null;
  let authGeneration = 0;
  let toastTimer;
  const settings = document.querySelector('#settingsDialog');
  const profileForm = document.querySelector('#profileForm');
  const changePasswordForm = document.querySelector('#changePasswordForm');
  const rememberUsername = document.querySelector('#rememberUsername');
  const profileChoices = () => [...document.querySelectorAll('[data-login-member]')];
  const themeSwatches = [...document.querySelectorAll('#themePickerGrid [data-ui-theme]')];
  const allowedMembers = ['wakengwapo', 'kdumangas', 'cheshe', 'joemme', 'guest'];
  const profileMeta = {
    wakengwapo: { name: 'Waken', room: 'SCREENING ROOM', greeting: 'Welcome back, Waken.' },
    kdumangas: { name: 'Kristine', room: 'COZY CORNER', greeting: 'Welcome back, Kristine.' },
    cheshe: { name: 'Cheshe', room: 'VELVET LOUNGE', greeting: 'Welcome back, Cheshe.' },
    joemme: { name: 'Joemme', room: 'MIDNIGHT DEN', greeting: 'Welcome back, Joemme.' },
    guest: { name: 'Guest', room: 'OPEN SCREENING', greeting: 'Welcome, Guest.' }
  };
  function registerMemberLocally(username, displayName) {
    if (!username || !/^[a-z0-9][a-z0-9._-]{1,29}$/.test(username)) return;
    if (!allowedMembers.includes(username)) allowedMembers.push(username);
    if (!profileMeta[username]) {
      const label = displayName || username;
      profileMeta[username] = { name: label, room: 'MEMBER ROOM', greeting: `Welcome back, ${label}.` };
    } else if (displayName) {
      profileMeta[username].name = displayName;
    }
    window.watchHistory?.registerAccount?.(username);
    window.memberPreferencesStore?.registerAccount?.(username);
    window.profileAvatars?.registerAccount?.(username, displayName);
  }
  function bindLoginMemberButton(button) {
    if (button.dataset.boundLoginMember) return;
    button.dataset.boundLoginMember = '1';
    button.addEventListener('click', () => {
      const changed = form.username.value !== button.dataset.loginMember;
      form.username.value = button.dataset.loginMember;
      selectProfile(form.username.value);
      passwordWrap?.classList.remove('is-shaking');
      if (changed) { password.value = ''; setPasswordVisible(false); setMessage(''); }
      if (!screen.hidden) password.focus();
    });
  }
  async function syncPublicProfiles() {
    try {
      const response = await fetch('/api/auth?mode=profiles', { cache: 'no-store' });
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data?.profiles)) return;
      const gateGrid = document.querySelector('.profile-choice-grid');
      const switcher = document.querySelector('.login-member-switch');
      for (const p of data.profiles) {
        if (!p?.username) continue;
        registerMemberLocally(p.username, p.displayName);
        if (gateGrid && !gateGrid.querySelector(`[data-profile-target="${CSS.escape(p.username)}"]`)) {
          const slot = document.createElement('div');
          slot.className = 'profile-card-slot';
          const initial = (p.displayName || p.username)[0].toUpperCase();
          slot.innerHTML = `<button class="profile-choice" type="button" data-profile-target="${p.username}"><span class="profile-art profile-art-custom"><svg viewBox="0 0 120 120" aria-hidden="true"><rect width="120" height="120" fill="#272733"/><text x="60" y="75" text-anchor="middle" fill="#fff" font-family="Manrope, sans-serif" font-size="48" font-weight="800">${initial}</text></svg></span><strong></strong><small>Member room</small><span class="profile-recent-badge" hidden>Last used</span></button>`;
          slot.querySelector('strong').textContent = p.displayName || p.username;
          slot.querySelector('button').addEventListener('click', () => {
            form.username.value = p.username;
            selectProfile(p.username);
            const gate = document.querySelector('#profileGate');
            if (gate) gate.hidden = true;
            screen.hidden = false;
            password.focus();
          });
          gateGrid.append(slot);
        }
        if (switcher && !switcher.querySelector(`[data-login-member="${CSS.escape(p.username)}"]`)) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.dataset.loginMember = p.username;
          btn.setAttribute('aria-pressed', 'false');
          btn.title = `Switch to ${p.displayName || p.username}`;
          const av = document.createElement('span');
          av.className = 'profile-avatar login-member-avatar';
          av.dataset.avatar = p.username;
          av.setAttribute('aria-hidden', 'true');
          av.textContent = (p.displayName || p.username)[0].toUpperCase();
          const strong = document.createElement('strong');
          strong.textContent = p.displayName || p.username;
          btn.append(av, strong);
          bindLoginMemberButton(btn);
          switcher.append(btn);
        }
      }
      window.profileAvatars?.syncProfiles?.(data.profiles);
    } catch {}
  }
  const themeMeta = {
    crimson: { label: 'Crimson', color: '#141414' },
    midnight: { label: 'Midnight', color: '#0b1120' },
    rose: { label: 'Sakura', color: '#160e15' },
    emerald: { label: 'Emerald', color: '#0b1411' },
    violet: { label: 'Violet', color: '#110d1b' },
    amber: { label: 'Amber', color: '#15110c' },
    daylight: { label: 'Daylight', color: '#f4f4f6' }
  };
  const passwordWrap = document.querySelector('#passwordWrap');
  const passwordToggle = document.querySelector('#passwordToggle');
  function setPasswordVisible(reveal) {
    password.type = reveal ? 'text' : 'password';
    passwordToggle.setAttribute('aria-pressed', String(reveal));
    passwordToggle.setAttribute('aria-label', reveal ? 'Hide password' : 'Show password');
    passwordToggle.querySelector('use')?.setAttribute('href', reveal ? '#i-eye-off' : '#i-eye');
  }
  function shakePassword() {
    if (!passwordWrap) return;
    passwordWrap.classList.remove('is-shaking');
    void passwordWrap.offsetWidth;
    passwordWrap.classList.add('is-shaking');
    passwordWrap.addEventListener('animationend', () => passwordWrap.classList.remove('is-shaking'), { once: true });
  }
  let activeLoginUsername = '';
  function selectProfile(username) {
    activeLoginUsername = username || '';
    if (username && form.username.value !== username) form.username.value = username;
    const meta = profileMeta[username] || { name: username || 'Member', room: 'SIGNING IN AS', greeting: 'Welcome back.' };
    profileChoices().forEach(button => button.setAttribute('aria-pressed', String(button.dataset.loginMember === username)));
    document.body.dataset.loginMember = username === 'kdumangas' ? 'kristine' : username === 'wakengwapo' ? 'waken' : (username || 'waken');
    const selectedAvatar = document.querySelector('#loginSelectedAvatar');
    selectedAvatar.dataset.avatar = username;
    document.querySelector('#loginSelectedName').textContent = meta.name;
    const roomEl = document.querySelector('#loginSelectedRoom');
    if (roomEl) roomEl.textContent = meta.room;
    const titleEl = document.querySelector('#loginTitle');
    if (titleEl) titleEl.textContent = meta.greeting;
    window.profileAvatars?.applyAll();
  }
  try { const saved = localStorage.getItem('blue-maruya-login-username'); if (saved && /^[a-z0-9][a-z0-9._-]{1,29}$/.test(saved)) { form.username.value = saved; rememberUsername.checked = true; selectProfile(saved); } } catch {}
  profileChoices().forEach(bindLoginMemberButton);
  form.username.addEventListener('input', () => selectProfile(form.username.value.trim()));
  password.addEventListener('input', () => { passwordWrap?.classList.remove('is-shaking'); if (message.classList.contains('is-error')) setMessage(''); });
  password.addEventListener('keyup', event => { document.querySelector('#capsLockHint').hidden = !event.getModifierState?.('CapsLock'); });
  password.addEventListener('blur', () => { document.querySelector('#capsLockHint').hidden = true; });
  async function authFetch(options = {}) {
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), options.method ? 20000 : 12000);
    try { return await fetch('/api/auth', { credentials: 'same-origin', cache: 'no-store', ...options, signal: controller.signal }); }
    catch (error) { if (error.name === 'AbortError') throw new Error('The connection is taking too long. Please try again.'); throw new Error('Unable to connect. Check your connection and try again.'); }
    finally { clearTimeout(timer); }
  }
  async function parseAuthJson(response) {
    const text = await response.text();
    if (text) {
      try { return JSON.parse(text); } catch {}
    }
    if (response.status === 404 || response.status === 405) {
      throw new Error('Sign-in service is unavailable here. If running locally, start the app with "node scripts/serve.mjs".');
    }
    throw new Error(response.status >= 500
      ? 'Sign-in service returned an empty server error. Please try again in a moment.'
      : 'Unexpected response from the sign-in service. Please try again.');
  }
  function syncThemeSwatches(activeTheme) {
    themeSwatches.forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.uiTheme === activeTheme));
    });
  }
  function applyPreferences() {
    if (!member) return;
    const prefs = window.memberPreferencesStore.read(member.username);
    const uiTheme = themeMeta[prefs.uiTheme] ? prefs.uiTheme : 'crimson';
    document.body.dataset.motion = prefs.motion ? 'on' : 'off';
    document.body.dataset.uiTheme = uiTheme;
    delete document.body.dataset.kristineMode;
    document.querySelector('meta[name="theme-color"]').content = themeMeta[uiTheme].color;
    syncThemeSwatches(uiTheme);
    window.cinema.setMotion(prefs.motion);
  }

  function greetingForTime(date = new Date()) {
    const hour = date.getHours();
    if (hour >= 5 && hour < 12) return { lead: 'Mayng bungkag', punctuation: '.', subtitle: 'Fresh picks for a fresh start.' };
    if (hour >= 12 && hour < 18) return { lead: 'Good afternoon', punctuation: '.', subtitle: 'Take a break. Your next story is ready.' };
    return { lead: 'Mayng gabie', punctuation: '.', subtitle: 'Settle in. Something good is waiting.' };
  }
  function updateGreeting() {
    if (!member) return;
    const greeting = greetingForTime();
    document.querySelector('#wakenGreetingLead').textContent = greeting.lead;
    document.querySelector('#dashboardGreetingLead').textContent = greeting.lead;
    document.querySelector('#wakenGreetingPunctuation').textContent = greeting.punctuation;
    document.querySelector('#dashboardGreetingPunctuation').textContent = greeting.punctuation;
    document.querySelector('#wakenGreetingSubtitle').textContent = greeting.subtitle;
    document.querySelector('#kristineGreetingSubtitle').textContent = greeting.subtitle;
    const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(new Date()).toUpperCase();
    document.querySelector('#wakenDateLabel').textContent = dateLabel;
    document.querySelector('#kristineDateLabel').textContent = dateLabel;
  }

  function updateMember(data) {
    const isAdmin = data.username === 'wakengwapo';
    member = { username: data.username, displayName: data.displayName || data.username, isAdmin, avatar: data.avatar || null };
    registerMemberLocally(member.username, member.displayName);
    if (member.avatar) {
      window.profileAvatars?.set?.(member.username, member.avatar);
    }
    const adminBtn = document.querySelector('#adminButton');
    if (adminBtn) adminBtn.hidden = !isAdmin;
    const adminLi = adminBtn?.closest('li');
    if (adminLi) adminLi.hidden = !isAdmin;
    document.body.dataset.memberTheme = 'cinema';
    document.body.dataset.memberAccount = member.username;
    document.querySelector('#dashboardMemberName').textContent = member.displayName;
    document.querySelector('#wakenDisplayName').textContent = member.displayName;
    document.querySelector('#screeningRoomLabel').textContent = member.username === 'guest' ? 'YOUR GUEST SCREENING ROOM' : 'YOUR PRIVATE SCREENING ROOM';
    document.querySelector('#memberName').textContent = member.displayName;
    document.querySelector('#memberUsername').textContent = '@' + member.username;
    document.querySelector('#memberWelcome').textContent = 'Welcome, ' + member.displayName;
    const initial = (member.displayName || member.username || '?')[0].toUpperCase();
    document.querySelector('#memberAvatar').textContent = ['wakengwapo','kdumangas','cheshe','joemme','guest'].includes(member.username) ? '' : initial;
    document.querySelector('#memberAvatar').dataset.avatar = member.username;
    document.querySelector('#settingsAvatar').textContent = ['wakengwapo','kdumangas','cheshe','joemme','guest'].includes(member.username) ? '' : initial;
    document.querySelector('#settingsAvatar').dataset.avatar = member.username;
    document.querySelector('#settingsMemberName').textContent = member.displayName;
    document.querySelector('#settingsUsername').textContent = '@' + member.username;
    window.profileAvatars?.applyAll();
    applyPreferences();
    updateGreeting();
  }
  function toast(text) {
    const element = document.querySelector('#toast');
    element.textContent = text; element.classList.add('visible');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => element.classList.remove('visible'), 3500);
  }

  function setMessage(text, error = false) {
    message.textContent = text;
    message.classList.toggle('is-error', error);
  }
  function showLogin(text = '') {
    const wasSignedIn = signedIn;
    signedIn = false;
    ++authGeneration;
    member = null;
    delete document.body.dataset.memberTheme;
    delete document.body.dataset.memberAccount;
    delete document.body.dataset.kristineMode;
    delete document.body.dataset.uiTheme;
    delete document.body.dataset.motion;
    window.cinema.setMotion(true);
    document.querySelector('meta[name="theme-color"]').content = '#141414';
    window.profileAvatars?.applyAll();
    document.querySelector('#memberDashboardIntro').hidden = true;
    document.querySelector('#wakenDashboardIntro').hidden = true;
    changePasswordForm.reset(); profileForm.reset();
    if (!document.querySelector('#profileGate')) screen.hidden = false;
    shell.hidden = true;
    document.body.classList.remove('dialog-open');
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    document.querySelector('#player').removeAttribute('src');
    document.querySelector('#toast').classList.remove('visible');
    password.value = '';
    setPasswordVisible(false);
    submit.disabled = false;
    setMessage(text, Boolean(text));
    document.body.dataset.authState = 'signed-out';
    window.dispatchEvent(new CustomEvent('auth:state', { detail: { authenticated: false, message: text } }));
    if (wasSignedIn) window.scrollTo({top:0,behavior:'instant'});
    if (wasSignedIn) window.dispatchEvent(new CustomEvent('member:signed-out', { detail: { message: text } }));
  }
  function showMember(data) {
    signedIn = true;
    updateMember(data);
    screen.hidden = true;
    shell.hidden = false;
    password.value = '';
    setMessage('');
    window.scrollTo({ top: 0 });
    window.dispatchEvent(new Event('member:signed-in'));
    document.body.dataset.authState = 'signed-in';
    window.dispatchEvent(new CustomEvent('auth:state', { detail: { authenticated: true, member } }));
    toast('Welcome, ' + member.displayName);
  }
  async function checkSession() {
    if (checking) return;
    checking = true;
    const generation = authGeneration;
    try {
      const response = await authFetch();
      if (!response.ok) throw new Error();
      const data = await parseAuthJson(response);
      if (generation !== authGeneration) return;
      if (data.authenticated) {
        if (!signedIn) showMember(data);
        else if (member.username !== data.username) { showLogin(); showMember(data); }
        else updateMember(data);
      } else showLogin();
    } catch (error) {
      if (generation === authGeneration && !signedIn) showLogin(error.message || 'Unable to connect. Please try signing in again.');
    } finally { checking = false; }
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    ++authGeneration;
    submit.disabled = true;
    form.setAttribute('aria-busy','true');
    const submitLabel = submit.querySelector('.login-submit-label') || submit.querySelector('span');
    if (submitLabel) submitLabel.textContent = 'Signing in…';
    setMessage('');
    try {
      const loginUser = (activeLoginUsername || form.username.value || '').trim().toLowerCase();
      const response = await authFetch({
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUser, password: password.value })
      });
      const data = await parseAuthJson(response);
      if (!response.ok || !data.authenticated) throw new Error(data.error || 'Please try again.');
      try { if (rememberUsername.checked) localStorage.setItem('blue-maruya-login-username', data.username); else localStorage.removeItem('blue-maruya-login-username'); } catch {}
      showMember(data);
    } catch (error) {
      setMessage(error.message || 'Unable to sign in. Please try again.', true);
      shakePassword();
      password.value = '';
      password.focus();
    } finally {
      submit.disabled = false;
      form.setAttribute('aria-busy','false');
      if (submitLabel) submitLabel.textContent = 'Sign in';
    }
  });
  passwordToggle.addEventListener('click', () => {
    setPasswordVisible(password.type === 'password');
  });
  document.querySelector('#logoutButton').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const response = await authFetch({ method: 'DELETE' });
      if (!response.ok) throw new Error();
      window.profileMenu?.close();
      showLogin();
    } catch {
      document.querySelector('#toast').textContent = 'Could not sign out. Please try again.';
      document.querySelector('#toast').classList.add('visible');
    } finally { button.disabled = false; }
  });
  function settingsMessage(selector, text, error = false) {
    const element = document.querySelector(selector);
    element.textContent = text; element.classList.toggle('is-error', error);
  }
  function closeSettings() { settings.close(); changePasswordForm.reset(); document.body.classList.remove('dialog-open'); }
  document.querySelector('#settingsButton').addEventListener('click', async () => {
    window.profileMenu?.close();
    await checkSession();
    if (!signedIn) return;
    profileForm.displayName.value = member.displayName;
    const preferences = window.memberPreferencesStore.read(member.username);
    document.querySelector('#preferredQuality').value = preferences.quality;
    document.querySelector('#enableMotion').checked = preferences.motion;
    document.querySelector('#kristineDarkModeRow').hidden = true;
    document.querySelector('#kristineDarkMode').checked = preferences.theme === 'dark';
    syncThemeSwatches(preferences.uiTheme || 'crimson');
    window.profileAvatars?.applyAll();
    settingsMessage('#experienceMessage','');
    changePasswordForm.reset(); settingsMessage('#profileMessage', ''); settingsMessage('#passwordMessage', '');
    settings.showModal(); document.body.classList.add('dialog-open');
  });
  document.querySelector('#closeSettings').addEventListener('click', closeSettings);
  settings.addEventListener('cancel', event => { event.preventDefault(); closeSettings(); });
  settings.addEventListener('click', event => { const rect = settings.getBoundingClientRect(); if (event.target === settings && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) closeSettings(); });
  async function saveSettings(formElement, selector, body) {
    const button = formElement.querySelector('button[type="submit"]');
    button.disabled = true; settingsMessage(selector, 'Saving…');
    try {
      const response = await authFetch({ method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await parseAuthJson(response);
      if (response.status === 401) { showLogin(data.error); return; }
      if (!response.ok) throw new Error(data.error || 'Unable to save. Please try again.');
      updateMember(data); settingsMessage(selector, data.message);
      if (body.action === 'password') changePasswordForm.reset();
      else profileForm.displayName.value = member.displayName;
    } catch (error) { settingsMessage(selector, error.message || 'Unable to save. Please try again.', true); }
    finally { button.disabled = false; }
  }
  themeSwatches.forEach(button => button.addEventListener('click', () => {
    if (!member) return;
    const nextTheme = button.dataset.uiTheme;
    if (!themeMeta[nextTheme]) return;
    const saved = window.memberPreferencesStore.save(member.username, { uiTheme: nextTheme });
    if (saved) {
      applyPreferences();
      window.cloudSync?.pushPreferences(window.memberPreferencesStore.read(member.username));
      settingsMessage('#experienceMessage', `${themeMeta[nextTheme].label} theme applied.`);
    } else {
      settingsMessage('#experienceMessage', 'Theme could not be saved on this device.', true);
    }
  }));
  profileForm.addEventListener('submit', event => { event.preventDefault(); saveSettings(profileForm, '#profileMessage', { action: 'profile', displayName: profileForm.displayName.value }); });
  document.querySelector('#experienceForm').addEventListener('submit', event => {
    event.preventDefault();
    if (!member) return;
    const selectedSwatch = themeSwatches.find(button => button.getAttribute('aria-pressed') === 'true');
    const uiTheme = selectedSwatch?.dataset.uiTheme || 'crimson';
    const saved = window.memberPreferencesStore.save(member.username, {
      quality: document.querySelector('#preferredQuality').value,
      motion: document.querySelector('#enableMotion').checked,
      uiTheme
    });
    if (saved) {
      applyPreferences();
      window.cloudSync?.pushPreferences(window.memberPreferencesStore.read(member.username));
    }
    settingsMessage('#experienceMessage', saved ? 'Your preferences have been saved.' : 'Preferences could not be saved on this device.', !saved);
  });
  document.querySelector('#kristineThemeToggle').addEventListener('click', () => {
    if (member?.username !== 'kdumangas') return;
    const preferences = window.memberPreferencesStore.read(member.username);
    if (window.memberPreferencesStore.save(member.username, { theme: preferences.theme === 'dark' ? 'light' : 'dark' })) {
      applyPreferences();
      window.cloudSync?.pushPreferences(window.memberPreferencesStore.read(member.username));
      toast(document.body.dataset.kristineMode === 'dark' ? 'Dark mode is on' : 'Light mode is on');
    }
  });
  changePasswordForm.addEventListener('submit', event => {
    event.preventDefault();
    if (changePasswordForm.newPassword.value !== changePasswordForm.confirmPassword.value) { settingsMessage('#passwordMessage', 'Your new passwords do not match.', true); return; }
    saveSettings(changePasswordForm, '#passwordMessage', { action: 'password', currentPassword: changePasswordForm.currentPassword.value, newPassword: changePasswordForm.newPassword.value });
  });
  window.memberAuth = { isAuthenticated: () => signedIn, currentMember: () => member, applyPreferences, expire: () => showLogin('Your session ended. Please sign in again.') };
  // Recheck restored tabs and long-running sessions.
  window.addEventListener('pageshow', event => { if (event.persisted) checkSession(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && signedIn) checkSession(); });
  setInterval(() => { if (signedIn && !document.hidden) checkSession(); }, 5 * 60 * 1000);
  setInterval(() => { if (signedIn && !document.hidden) updateGreeting(); }, 60 * 1000);
  window.addEventListener('profiles:changed', syncPublicProfiles);
  syncPublicProfiles();
  checkSession();
})();
