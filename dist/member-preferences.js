((root) => {
  const members = ['wakengwapo', 'kdumangas', 'cheshe', 'joemme', 'guest'];
  const registerAccount = username => {
    if (typeof username === 'string' && /^[a-z0-9][a-z0-9._-]{1,29}$/.test(username) && !members.includes(username)) {
      members.push(username);
    }
  };
  const uiThemes = ['crimson', 'midnight', 'rose', 'emerald', 'violet', 'amber', 'daylight'];
  const defaults = { quality: '480', motion: true, server: '', theme: 'light', uiTheme: 'crimson' };
  function create(storage) {
    const key = username => { if (!members.includes(username)) throw new Error('Invalid member'); return `blue-maruya-preferences:${username}`; };
    function read(username) {
      const name = key(username);
      try {
        const value = JSON.parse(storage.getItem(name) || '{}');
        return {
          quality: ['auto', '480', '720', '1080'].includes(value?.quality) ? value.quality : '480',
          motion: value?.motion !== false,
          server: /^[\w.:-]{1,80}$/.test(value?.server || '') ? value.server : '',
          theme: ['light', 'dark'].includes(value?.theme) ? value.theme : 'light',
          uiTheme: uiThemes.includes(value?.uiTheme) ? value.uiTheme : 'crimson'
        };
      }
      catch { return { ...defaults }; }
    }
    return {
      registerAccount,
      uiThemes,
      read,
      save(username, changes) {
        const value = { ...read(username), ...changes };
        if (
          !['auto', '480', '720', '1080'].includes(value.quality) ||
          typeof value.motion !== 'boolean' ||
          !['light', 'dark'].includes(value.theme) ||
          !uiThemes.includes(value.uiTheme) ||
          (value.server && !/^[\w.:-]{1,80}$/.test(value.server))
        ) return false;
        try { storage.setItem(key(username), JSON.stringify(value)); return true; } catch { return false; }
      }
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { create, uiThemes, members };
  else root.memberPreferencesStore = create({ getItem: key => root.localStorage.getItem(key), setItem: (key, value) => root.localStorage.setItem(key, value) });
})(typeof window !== 'undefined' ? window : globalThis);
