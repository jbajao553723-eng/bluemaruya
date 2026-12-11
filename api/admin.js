const {
  ADMIN_USERNAME,
  USERNAME_PATTERN,
  readMember,
  writeMember,
  listMembers,
  deleteMember,
  passwordRecord,
  memberSession
} = require('../lib/members');
const { isSupabaseConfigured, supabaseRequest } = require('../lib/supabase');

function json(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function validDisplayName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && name.length <= 40 && !/[\u0000-\u001f\u007f<>]/u.test(name) ? name : '';
}

module.exports = async function handler(req, res) {
  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, PATCH, DELETE');
    return json(res, 405, { error: 'Method not allowed' });
  }
  if (req.method !== 'GET') {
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
  if (active.member.username !== ADMIN_USERNAME) {
    return json(res, 403, { error: 'Admin access is restricted to Waken.' });
  }

  try {
    if (req.method === 'GET') {
      const members = await listMembers();
      let lockouts = [];
      if (isSupabaseConfigured()) {
        try {
          const rows = await supabaseRequest(`login_attempts?until_ms=gt.${Date.now()}&select=throttle_key,attempt_count,until_ms&order=until_ms.desc&limit=50`);
          if (Array.isArray(rows)) {
            lockouts = rows.map(row => ({
              key: row.throttle_key,
              count: Number(row.attempt_count) || 0,
              until: Number(row.until_ms) || 0
            }));
          }
        } catch {}
      }
      return json(res, 200, {
        supabaseEnabled: isSupabaseConfigured(),
        members,
        lockouts
      });
    }

    let body;
    try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}; }
    catch { return json(res, 400, { error: 'Invalid JSON body' }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json(res, 400, { error: 'Invalid request' });
    }

    if (req.method === 'POST') {
      if (!isSupabaseConfigured()) {
        return json(res, 503, { error: 'Connect Supabase in Vercel to create new member accounts.' });
      }
      const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      const displayName = validDisplayName(body.displayName);
      const password = typeof body.password === 'string' ? body.password : '';
      if (!USERNAME_PATTERN.test(username)) {
        return json(res, 400, { error: 'Username must be 2–30 lowercase letters, numbers, dots, hyphens, or underscores.' });
      }
      if (!displayName) {
        return json(res, 400, { error: 'Enter a display name between 1 and 40 characters.' });
      }
      if (password.length < 8 || password.length > 128) {
        return json(res, 400, { error: 'Password must be 8–128 characters.' });
      }
      const existing = await readMember(username);
      if (existing) {
        return json(res, 409, { error: `Username "${username}" already exists.` });
      }
      const credentials = await passwordRecord(password);
      await writeMember({ username, displayName, ...credentials, avatarData: null }, null);
      return json(res, 201, { ok: true, message: `Added member "${displayName}" (@${username}).` });
    }

    if (req.method === 'PATCH') {
      if (body.action === 'clear-lockouts') {
        if (isSupabaseConfigured()) {
          const target = typeof body.key === 'string' && body.key.trim()
            ? `login_attempts?throttle_key=eq.${encodeURIComponent(body.key.trim())}`
            : 'login_attempts?attempt_count=gte.0';
          await supabaseRequest(target, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
        }
        return json(res, 200, { ok: true, message: 'Login lockouts cleared.' });
      }

      const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      const record = await readMember(username);
      if (!record) return json(res, 404, { error: 'Member not found.' });

      const updated = { ...record.member };
      let changed = false;

      if (body.displayName !== undefined && String(body.displayName).trim() !== '') {
        const displayName = validDisplayName(body.displayName);
        if (!displayName) return json(res, 400, { error: 'Invalid display name (1–40 chars).' });
        updated.displayName = displayName;
        changed = true;
      }
      if (typeof body.password === 'string' && body.password.length > 0) {
        if (body.password.length < 8 || body.password.length > 128) {
          return json(res, 400, { error: 'New password must be 8–128 characters.' });
        }
        Object.assign(updated, await passwordRecord(body.password));
        changed = true;
      }
      if (body.clearAvatar === true) {
        updated.avatarData = null;
        changed = true;
      }
      if (!changed) return json(res, 400, { error: 'No changes provided.' });

      await writeMember(updated, record.etag);
      return json(res, 200, { ok: true, message: `Updated @${username}.` });
    }

    if (req.method === 'DELETE') {
      const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      if (!username || username === ADMIN_USERNAME) {
        return json(res, 400, { error: 'Cannot delete the admin account.' });
      }
      await deleteMember(username);
      return json(res, 200, { ok: true, message: `Deleted @${username}.` });
    }
  } catch (error) {
    return json(res, error.status || 503, { error: error.message || 'Admin action failed.' });
  }
};
