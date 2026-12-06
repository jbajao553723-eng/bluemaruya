const IMGFLIP_URL = 'https://api.imgflip.com/get_memes';
const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_SLIDES = 100;

let cachedMemes = null;
let cachedAt = 0;

function json(res, status, data, cacheControl = 'no-store') {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.end(JSON.stringify(data));
}

function pickSlides(memes, count) {
  const pool = memes.filter(meme =>
    meme &&
    typeof meme.url === 'string' &&
    /^https:\/\//i.test(meme.url) &&
    Number(meme.width) >= 400 &&
    Number(meme.height) >= 300
  );
  const list = (pool.length >= 4 ? pool : memes.filter(m => m && typeof m.url === 'string' && /^https:\/\//i.test(m.url))).slice();
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  const limit = count ? Math.min(list.length, count) : list.length;
  return list.slice(0, limit).map(meme => ({
    id: String(meme.id || ''),
    name: String(meme.name || 'Meme').slice(0, 80),
    url: meme.url,
    width: Number(meme.width) || 0,
    height: Number(meme.height) || 0
  }));
}

async function fetchImgflipMemes() {
  const now = Date.now();
  if (cachedMemes && now - cachedAt < CACHE_TTL_MS) return cachedMemes;

  const apiKey = String(process.env.IMGFLIP_API_KEY || '').trim();
  const headers = { Accept: 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(IMGFLIP_URL, { headers, signal: controller.signal });
    if (!response.ok) throw new Error(`Imgflip HTTP ${response.status}`);
    const payload = await response.json();
    if (!payload?.success || !Array.isArray(payload?.data?.memes)) {
      throw new Error(payload?.error_message || 'Invalid Imgflip response');
    }
    cachedMemes = payload.data.memes;
    cachedAt = now;
    return cachedMemes;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return json(res, 405, { error: 'Method not allowed' });
  }
  const rawCount = req.query?.count;
  const requested = Number(rawCount);
  const count = rawCount && rawCount !== 'all' && Number.isFinite(requested)
    ? Math.min(MAX_SLIDES, Math.max(1, Math.trunc(requested)))
    : MAX_SLIDES;
  try {
    const memes = await fetchImgflipMemes();
    return json(res, 200, { slides: pickSlides(memes, count) }, 'no-store');
  } catch {
    return json(res, 502, { slides: [], error: 'Unable to load slideshow images.' }, 'no-store');
  }
};
