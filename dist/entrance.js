(() => {
  const intro = document.querySelector('#brandIntro');
  const profileGate = document.querySelector('#profileGate');
  const loginScreen = document.querySelector('#loginScreen');
  const appShell = document.querySelector('#appShell');
  const gateNotice = document.querySelector('#profileGateNotice');
  const profileButtons = [...document.querySelectorAll('[data-profile-target]')];
  const loginMemberButtons = [...document.querySelectorAll('[data-login-member]')];
  const editAvatarsToggle = document.querySelector('#toggleEditAvatars');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  let introBeatDone = false;
  let introComplete = false;
  let introSkipped = false;
  let selectedProfile = '';
  let lastProfile = '';
  let transitioning = false;
  let editingAvatars = false;
  let introTimer;
  let waitFallbackTimer;

  function setEditAvatarsMode(active) {
    editingAvatars = Boolean(active);
    profileGate?.classList.toggle('is-editing-avatars', editingAvatars);
    if (editAvatarsToggle) {
      editAvatarsToggle.setAttribute('aria-pressed', String(editingAvatars));
      const label = editAvatarsToggle.querySelector('span');
      if (label) label.textContent = editingAvatars ? 'Done editing' : 'Edit avatars';
    }
  }

  function triggerEnter(element) {
    if (!element || reducedMotion.matches) return;
    element.classList.remove('is-entering', 'is-exiting');
    void element.offsetWidth;
    element.classList.add('is-entering');
    element.addEventListener('animationend', () => element.classList.remove('is-entering'), { once: true });
  }

  function syncRememberedProfile() {
    let saved = '';
    try { saved = localStorage.getItem('blue-maruya-login-username') || ''; } catch {}
    profileButtons.forEach(button => {
      const match = Boolean(saved) && button.dataset.profileTarget === saved;
      button.classList.toggle('is-remembered', match);
      const badge = button.querySelector('.profile-recent-badge');
      if (badge) badge.hidden = !match;
    });
    return saved;
  }

  function setGateNotice(text = '') {
    if (!gateNotice) return;
    gateNotice.textContent = text;
    gateNotice.hidden = !text;
  }

  function presentAuthState(detail = {}) {
    const authState = document.body.dataset.authState;
    if (!introBeatDone) return;
    if (authState === 'checking' && !introSkipped) {
      intro.classList.add('is-waiting');
      return;
    }

    if (!introComplete) {
      finishIntro(detail);
      return;
    }

    const signedIn = authState === 'signed-in';
    if (signedIn) {
      profileGate.hidden = true;
      loginScreen.hidden = true;
      setGateNotice('');
      return;
    }

    syncRememberedProfile();
    if (selectedProfile) {
      profileGate.hidden = true;
      loginScreen.hidden = false;
    } else {
      loginScreen.hidden = true;
      const wasHidden = profileGate.hidden;
      profileGate.hidden = false;
      if (detail?.message) setGateNotice(detail.message);
      if (wasHidden) triggerEnter(profileGate);
    }
  }

  function finishIntro(detail = {}) {
    if (introComplete) return;
    introComplete = true;
    clearTimeout(introTimer);
    clearTimeout(waitFallbackTimer);
    intro.classList.remove('is-waiting');

    const signedIn = document.body.dataset.authState === 'signed-in';
    const saved = syncRememberedProfile();

    if (signedIn) {
      profileGate.hidden = true;
      loginScreen.hidden = true;
      triggerEnter(appShell);
    } else {
      loginScreen.hidden = true;
      profileGate.hidden = false;
      if (detail?.message) setGateNotice(detail.message);
      triggerEnter(profileGate);
    }

    intro.classList.add('is-leaving');
    const delay = reducedMotion.matches ? 60 : 360;
    setTimeout(() => {
      intro.hidden = true;
      if (!signedIn && !selectedProfile) {
        const target = profileButtons.find(b => b.dataset.profileTarget === saved) || profileButtons[0];
        target?.focus({ preventScroll: true });
      }
    }, delay);
  }

  function skipIntroNow() {
    introBeatDone = true;
    introSkipped = true;
    finishIntro();
  }

  function chooseProfile(username) {
    if (transitioning || !username) return;
    if (editingAvatars) {
      window.profileAvatars?.openEditor(username);
      return;
    }
    transitioning = true;
    selectedProfile = username;
    lastProfile = username;
    setGateNotice('');
    document.querySelector(`[data-login-member="${username}"]`)?.click();

    const finishSwitch = () => {
      profileGate.hidden = true;
      profileGate.classList.remove('is-exiting');
      loginScreen.hidden = false;
      triggerEnter(loginScreen);
      transitioning = false;
      requestAnimationFrame(() => document.querySelector('#password')?.focus());
    };

    if (reducedMotion.matches || profileGate.hidden) {
      finishSwitch();
      return;
    }

    profileGate.classList.add('is-exiting');
    setTimeout(finishSwitch, 180);
  }

  function returnToProfiles() {
    if (transitioning) return;
    transitioning = true;
    const focusTarget = selectedProfile || lastProfile;
    selectedProfile = '';
    syncRememberedProfile();

    const finishReturn = () => {
      loginScreen.hidden = true;
      loginScreen.classList.remove('is-exiting');
      profileGate.hidden = false;
      triggerEnter(profileGate);
      transitioning = false;
      const button = profileButtons.find(b => b.dataset.profileTarget === focusTarget) || profileButtons[0];
      button?.focus();
    };

    if (reducedMotion.matches || loginScreen.hidden) {
      finishReturn();
      return;
    }

    loginScreen.classList.add('is-exiting');
    setTimeout(finishReturn, 160);
  }

  profileButtons.forEach((button, index) => {
    button.addEventListener('click', () => chooseProfile(button.dataset.profileTarget));
    button.addEventListener('keydown', event => {
      if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
        event.preventDefault();
        profileButtons[(index + 1) % profileButtons.length]?.focus();
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
        event.preventDefault();
        profileButtons[(index - 1 + profileButtons.length) % profileButtons.length]?.focus();
      }
    });
  });

  loginMemberButtons.forEach(button => {
    button.addEventListener('click', () => {
      selectedProfile = button.dataset.loginMember;
      lastProfile = selectedProfile;
    });
  });

  document.querySelector('#backToProfiles').addEventListener('click', () => {
    setEditAvatarsMode(false);
    returnToProfiles();
  });
  editAvatarsToggle?.addEventListener('click', () => setEditAvatarsMode(!editingAvatars));

  document.querySelector('#skipIntro').addEventListener('click', event => {
    event.stopPropagation();
    skipIntroNow();
  });
  intro.addEventListener('click', () => { if (!introComplete) skipIntroNow(); });

  document.addEventListener('keydown', event => {
    if (!intro.hidden && !introComplete) {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        skipIntroNow();
      }
      return;
    }

    if (document.querySelector('dialog[open]')) return;

    if (!profileGate.hidden && !event.metaKey && !event.ctrlKey && !event.altKey) {
      if (event.key === 'Escape' && editingAvatars) {
        event.preventDefault();
        setEditAvatarsMode(false);
        return;
      }
      if (!editingAvatars) {
        const idx = ['1', '2', '3', '4', '5'].indexOf(event.key);
        if (idx !== -1 && profileButtons[idx]) {
          event.preventDefault();
          chooseProfile(profileButtons[idx].dataset.profileTarget);
        }
      }
      return;
    }

    if (!loginScreen.hidden && event.key === 'Escape') {
      const passwordInput = document.querySelector('#password');
      if (!passwordInput || !passwordInput.value) {
        event.preventDefault();
        returnToProfiles();
      }
    }
  });

  window.addEventListener('auth:state', event => presentAuthState(event.detail || {}));
  window.addEventListener('member:signed-out', event => {
    selectedProfile = '';
    setEditAvatarsMode(false);
    presentAuthState(event.detail || {});
  });
  window.addEventListener('member:signed-in', () => {
    setGateNotice('');
    triggerEnter(appShell);
  });

  const menuButton = document.querySelector('#profileMenuButton');
  const menu = document.querySelector('#memberMenu');
  const closeMenu = () => { menu.hidden = true; menuButton.setAttribute('aria-expanded', 'false'); };
  menuButton.addEventListener('click', event => {
    event.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open;
    menuButton.setAttribute('aria-expanded', String(open));
  });
  menu.addEventListener('click', event => { if (event.target.closest('button')) closeMenu(); });
  document.addEventListener('click', event => { if (!event.target.closest('.profile-menu-wrap')) closeMenu(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.hidden) { closeMenu(); menuButton.focus(); } });
  window.profileMenu = { close: closeMenu };

  syncRememberedProfile();
  introTimer = setTimeout(() => {
    introBeatDone = true;
    presentAuthState();
    if (!introComplete) {
      waitFallbackTimer = setTimeout(skipIntroNow, 2200);
    }
  }, reducedMotion.matches ? 280 : 1250);
})();
