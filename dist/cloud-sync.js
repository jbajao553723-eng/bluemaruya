((root) => {
  let enabled = false;
  const timers = { watchlist: null, history: null, preferences: null, searches: null, collections: null };

  async function pull() {
    try {
      const response = await fetch('/api/sync', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) return { enabled: false };
      const data = await response.json();
      enabled = Boolean(data?.enabled);
      return data;
    } catch {
      return { enabled: false };
    }
  }

  function schedulePush(type, payload, delayMs) {
    if (!enabled) return;
    clearTimeout(timers[type]);
    timers[type] = setTimeout(() => {
      fetch('/api/sync', {
        method: 'PUT',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      }).catch(() => {});
    }, delayMs);
  }

  root.cloudSync = {
    isEnabled: () => enabled,
    pull,
    pushWatchlist: items => schedulePush('watchlist', { type: 'watchlist', items }, 500),
    pushHistory: entries => schedulePush('history', { type: 'history', entries }, 1200),
    pushPreferences: preferences => schedulePush('preferences', { type: 'preferences', preferences }, 400),
    pushSearches: searches => schedulePush('searches', { type: 'searches', searches }, 500),
    pushCollections: collections => schedulePush('collections', { type: 'collections', collections }, 500)
  };
})(typeof window !== 'undefined' ? window : globalThis);
