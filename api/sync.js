const { memberSession, seeds } = require('../lib/members');
const { isSupabaseConfigured, supabaseRequest } = require('../lib/supabase');

const UI_THEMES = ['crimson', 'midnight', 'rose', 'emerald', 'violet', 'amber', 'daylight'];

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function text(value, limit) {
  return typeof value === 'string' ? value.slice(0, limit) : '';
}

function asset(value) {
  return typeof value === 'string' && (
    /^[\w.-]+\.(jpg|jpeg|png|webp)$/.test(value) ||
    /^https:\/\/image\.tmdb\.org\/t\/p\/(w\d+|original)\/[\w.-]+\.(jpg|jpeg|png|webp)$/.test(value)
  ) ? value : '';
}

function normalizeTitle(entry) {
  if (!entry || !Number.isSafeInteger(entry.id) || entry.id < 1 || !['movie', 'tv'].includes(entry.type) || typeof entry.title !== 'string' || !entry.title.trim()) {
    return null;
  }
  return {
    id: entry.id,
    type: entry.type,
    title: text(entry.title, 200),
    year: Number.isInteger(entry.year) ? entry.year : null,
    genres: Array.isArray(entry.genres) ? entry.genres.filter(item => typeof item === 'string').slice(0, 8).map(item => item.slice(0, 50)) : [],
    runtime: text(entry.runtime, 40),
    rating: text(entry.rating, 30),
    description: text(entry.description, 2500),
    image: asset(entry.image),
    backdrop: asset(entry.backdrop),
    ...(Array.isArray(entry.seasons) ? { seasons: entry.seasons.slice(0, 100).map(count => Number.isInteger(count) && count > 0 ? Math.min(count, 1000) : 1) } : {})
  };
}

function normalizeHistory(entry) {
  const base = normalizeTitle(entry);
  if (!base) return null;
  return {
    ...base,
    watchedAt: Number.isFinite(entry.watchedAt) && entry.watchedAt > 0 ? Math.trunc(entry.watchedAt) : 0,
    time: Number.isFinite(entry.time) && entry.time >= 0 && entry.time <= 86400 ? entry.time : 0,
    duration: Number.isFinite(entry.duration) && entry.duration > 0 && entry.duration <= 86400 ? entry.duration : 0,
    completed: entry.completed === true,
    season: Math.max(1, Math.min(Number.parseInt(entry.season, 10) || 1, 100)),
    episode: Math.max(1, Math.min(Number.parseInt(entry.episode, 10) || 1, 1000))
  };
}

function normalizePreferences(value) {
  return {
    quality: ['auto', '480', '720', '1080'].includes(value?.quality) ? value.quality : '480',
    motion: value?.motion !== false,
    server: /^[\w.:-]{1,80}$/.test(value?.server || '') ? value.server : '',
    theme: ['light', 'dark'].includes(value?.theme) ? value.theme : 'light',
    uiTheme: UI_THEMES.includes(value?.uiTheme) ? value.uiTheme : 'crimson'
  };
}

function normalizeSearches(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const clean = [];
  for (const raw of list) {
    const term = typeof raw === 'string' ? raw.trim().slice(0, 80) : '';
    const key = term.toLowerCase();
    if (term.length >= 2 && !seen.has(key)) {
      seen.add(key);
      clean.push(term);
      if (clean.length >= 8) break;
    }
  }
  return clean;
}

function normalizeCollections(list) {
  if (!Array.isArray(list)) return [];
  const seenIds = new Set();
  const out = [];
  for (const col of list) {
    if (!col || typeof col !== 'object') continue;
    const id = typeof col.id === 'string' ? col.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) : '';
    const name = typeof col.name === 'string' ? col.name.trim().replace(/[\u0000-\u001f\u007f<>]/gu, '').slice(0, 40) : '';
    if (!id || !name || seenIds.has(id)) continue;
    seenIds.add(id);
    const itemsMap = new Map();
    for (const item of Array.isArray(col.items) ? col.items : []) {
      const clean = normalizeTitle(item);
      if (clean) itemsMap.set(`${clean.type}:${clean.id}`, clean);
      if (itemsMap.size >= 100) break;
    }
    out.push({ id, name, items: [...itemsMap.values()] });
    if (out.length >= 12) break;
  }
  return out;
}

async function ensureMemberRow(member) {
  const seed = seeds[member.username];
  await supabaseRequest('members?on_conflict=username', {
    method: 'POST',
    body: {
      username: member.username,
      display_name: member.displayName || seed?.displayName || member.username,
      salt: member.salt || seed?.salt,
      hash: member.hash || seed?.hash,
      version: String(member.version ?? seed?.version ?? 0)
    },
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' }
  });
}

module.exports = async function handler(req, res) {
  if (!['GET', 'PUT'].includes(req.method)) {
    res.setHeader('Allow', 'GET, PUT');
    return json(res, 405, { error: 'Method not allowed' });
  }
  if (req.method === 'PUT') {
    try {
      if (!req.headers.origin || new URL(req.headers.origin).host !== req.headers.host) {
        return json(res, 403, { error: 'Request not allowed' });
      }
    } catch {
      return json(res, 403, { error: 'Request not allowed' });
    }
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) {
      return json(res, 415, { error: 'JSON is required' });
    }
  }

  const active = await memberSession(req);
  if (!active) return json(res, 401, { error: 'Sign in required' });

  if (!isSupabaseConfigured()) {
    return json(res, 200, { enabled: false });
  }

  const username = active.member.username;
  const userFilter = encodeURIComponent(username);

  try {
    await ensureMemberRow(active.member);

    if (req.method === 'GET') {
      const [watchlistRows, historyRows, prefRows, collectionRows] = await Promise.all([
        supabaseRequest(`watchlist?username=eq.${userFilter}&select=payload,added_at&order=added_at.desc&limit=200`),
        supabaseRequest(`watch_history?username=eq.${userFilter}&select=payload,watched_at,playback_time,duration,completed,season,episode&order=watched_at.desc&limit=24`),
        supabaseRequest(`member_preferences?username=eq.${userFilter}&select=quality,motion,server,theme,ui_theme,recent_searches&limit=1`).catch(() =>
          supabaseRequest(`member_preferences?username=eq.${userFilter}&select=quality,motion,server,theme,ui_theme&limit=1`)
        ),
        supabaseRequest(`member_collections?username=eq.${userFilter}&select=id,name,items,updated_at&order=updated_at.desc&limit=12`).catch(() => [])
      ]);

      const watchlist = Array.isArray(watchlistRows)
        ? watchlistRows.map(row => normalizeTitle(row.payload)).filter(Boolean)
        : [];
      const history = Array.isArray(historyRows)
        ? historyRows.map(row => normalizeHistory({
          ...row.payload,
          watchedAt: Number(row.watched_at) || 0,
          time: Number(row.playback_time) || 0,
          duration: Number(row.duration) || 0,
          completed: row.completed === true,
          season: row.season,
          episode: row.episode
        })).filter(Boolean)
        : [];
      const prefRow = Array.isArray(prefRows) && prefRows[0] ? prefRows[0] : null;
      const preferences = prefRow ? normalizePreferences({
        quality: prefRow.quality,
        motion: prefRow.motion,
        server: prefRow.server,
        theme: prefRow.theme,
        uiTheme: prefRow.ui_theme
      }) : null;
      const recentSearches = prefRow ? normalizeSearches(prefRow.recent_searches) : [];
      const collections = Array.isArray(collectionRows)
        ? normalizeCollections(collectionRows.map(row => ({ id: row.id, name: row.name, items: row.items })))
        : [];

      return json(res, 200, {
        enabled: true,
        avatar: active.member.avatarData || null,
        watchlist,
        history,
        preferences,
        recentSearches,
        collections
      });
    }

    let body;
    try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}; }
    catch { return json(res, 400, { error: 'Invalid JSON body' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json(res, 400, { error: 'Invalid request' });
    }

    if (body.type === 'watchlist') {
      const unique = new Map();
      for (const item of Array.isArray(body.items) ? body.items : []) {
        const clean = normalizeTitle(item);
        if (clean) unique.set(`${clean.type}:${clean.id}`, clean);
        if (unique.size >= 200) break;
      }
      await supabaseRequest(`watchlist?username=eq.${userFilter}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      const rows = [...unique.values()].map(item => ({
        username,
        media_type: item.type,
        media_id: item.id,
        payload: item
      }));
      if (rows.length) {
        await supabaseRequest('watchlist?on_conflict=username,media_type,media_id', {
          method: 'POST',
          body: rows,
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }
        });
      }
      return json(res, 200, { ok: true, count: rows.length });
    }

    if (body.type === 'history') {
      const unique = new Map();
      for (const entry of Array.isArray(body.entries) ? body.entries : []) {
        const clean = normalizeHistory(entry);
        if (clean) unique.set(`${clean.type}:${clean.id}`, clean);
      }
      const list = [...unique.values()].sort((a, b) => b.watchedAt - a.watchedAt).slice(0, 24);
      await supabaseRequest(`watch_history?username=eq.${userFilter}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      const rows = list.map(entry => ({
        username,
        media_type: entry.type,
        media_id: entry.id,
        payload: normalizeTitle(entry),
        watched_at: entry.watchedAt,
        playback_time: entry.time,
        duration: entry.duration,
        completed: entry.completed,
        season: entry.season,
        episode: entry.episode,
        updated_at: new Date().toISOString()
      }));
      if (rows.length) {
        await supabaseRequest('watch_history?on_conflict=username,media_type,media_id', {
          method: 'POST',
          body: rows,
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }
        });
      }
      return json(res, 200, { ok: true, count: rows.length });
    }

    if (body.type === 'preferences') {
      const prefs = normalizePreferences(body.preferences);
      await supabaseRequest('member_preferences?on_conflict=username', {
        method: 'POST',
        body: {
          username,
          quality: prefs.quality,
          motion: prefs.motion,
          server: prefs.server,
          theme: prefs.theme,
          ui_theme: prefs.uiTheme,
          updated_at: new Date().toISOString()
        },
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }
      });
      return json(res, 200, { ok: true });
    }

    if (body.type === 'searches') {
      const searches = normalizeSearches(body.searches);
      await supabaseRequest('member_preferences?on_conflict=username', {
        method: 'POST',
        body: {
          username,
          recent_searches: searches,
          updated_at: new Date().toISOString()
        },
        headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }
      });
      return json(res, 200, { ok: true, count: searches.length });
    }

    if (body.type === 'collections') {
      const collections = normalizeCollections(body.collections);
      await supabaseRequest(`member_collections?username=eq.${userFilter}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      const rows = collections.map(col => ({
        username,
        id: col.id,
        name: col.name,
        items: col.items,
        updated_at: new Date().toISOString()
      }));
      if (rows.length) {
        await supabaseRequest('member_collections?on_conflict=username,id', {
          method: 'POST',
          body: rows,
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }
        });
      }
      return json(res, 200, { ok: true, count: rows.length });
    }

    return json(res, 400, { error: 'Unknown sync type' });
  } catch {
    return json(res, 502, { error: 'Cloud sync is temporarily unavailable.' });
  }
};
