function getConfig() {
  const url = String(process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
  const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, key };
}

function isSupabaseConfigured() {
  const { url, key } = getConfig();
  return Boolean(url && key);
}

async function supabaseRequest(path, { method = 'GET', body, headers = {}, timeoutMs = 10000 } = {}) {
  const { url, key } = getConfig();
  if (!url || !key) {
    throw Object.assign(new Error('Supabase is not configured'), { status: 503 });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const reqHeaders = {
      apikey: key,
      Accept: 'application/json',
      ...headers
    };
    if (!key.startsWith('sb_secret_')) {
      reqHeaders.Authorization = `Bearer ${key}`;
    }
    if (body !== undefined && !reqHeaders['Content-Type']) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    const response = await fetch(`${url}/rest/v1/${path.replace(/^\/+/, '')}`, {
      method,
      headers: reqHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal
    });
    const text = await response.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); } catch { data = text; }
    }
    if (!response.ok) {
      const message = typeof data === 'object' && data?.message ? data.message : `Supabase HTTP ${response.status}`;
      throw Object.assign(new Error(message), { status: response.status, details: data });
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { isSupabaseConfigured, supabaseRequest };
