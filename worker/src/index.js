// Komiks AI proxy: keeps the Gemini key server-side and restores the free
// Pollinations path (which blocks browser origins but not servers).

const MAX_BODY = 2 * 1024 * 1024;
const LIMIT = 60;
const WINDOW_MS = 10 * 60 * 1000;
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const POLL_TEXT = 'https://text.pollinations.ai/openai';
const POLL_IMAGE = 'https://image.pollinations.ai/prompt/';

const hits = new Map(); // ip -> number[] of request timestamps (per isolate)

function allowedOrigins(env) {
  return String(env?.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

function corsHeaders(origin) {
  return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
}

function json(obj, status, cors, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors, ...extra },
  });
}

// Returns seconds to wait when over the limit, otherwise 0.
function rateCheck(ip, now = Date.now()) {
  for (const [k, list] of hits) {
    const fresh = list.filter((t) => now - t < WINDOW_MS);
    if (fresh.length) hits.set(k, fresh); else hits.delete(k);
  }
  const list = hits.get(ip) ?? [];
  if (list.length >= LIMIT) return Math.max(1, Math.ceil((WINDOW_MS - (now - list[0])) / 1000));
  list.push(now);
  hits.set(ip, list);
  return 0;
}

async function readJsonBody(request) {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BODY) return { status: 413 };
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_BODY) return { status: 413 };
  try {
    const value = JSON.parse(new TextDecoder().decode(buf));
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { status: 400 };
    return { value };
  } catch {
    return { status: 400 };
  }
}

async function passthrough(upstream, cors) {
  return new Response(await upstream.arrayBuffer(), {
    status: upstream.status,
    headers: { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json', ...cors },
  });
}

async function gemini(body, env, cors) {
  const { model, body: payload } = body;
  if (typeof model !== 'string' || !/^[a-z0-9.\-]+$/i.test(model)) return json({ error: 'model' }, 400, cors);
  if (!payload || typeof payload !== 'object') return json({ error: 'body' }, 400, cors);
  if (!env?.GEMINI_API_KEY) return json({ error: 'no_key' }, 503, cors);
  let upstream;
  try {
    upstream = await fetch(`${GEMINI_BASE}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      body: JSON.stringify(payload),
    });
  } catch {
    return json({ error: 'upstream' }, 502, cors);
  }
  return passthrough(upstream, cors);
}

async function pollText(body, cors) {
  let upstream;
  try {
    upstream = await fetch(POLL_TEXT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return json({ error: 'upstream' }, 502, cors);
  }
  return passthrough(upstream, cors);
}

const clamp = (v) => Math.min(2048, Math.max(64, Math.round(Number(v)) || 1024));

async function pollImage(body, cors) {
  const { prompt, width, height, seed, model } = body;
  if (typeof prompt !== 'string' || !prompt.trim()) return json({ error: 'prompt' }, 400, cors);
  const q = new URLSearchParams({ width: clamp(width), height: clamp(height) });
  if (seed != null && Number.isFinite(Number(seed))) q.set('seed', String(Math.trunc(Number(seed))));
  if (typeof model === 'string' && /^[a-z0-9.\-]+$/i.test(model)) q.set('model', model);
  q.set('nologo', 'true');
  let upstream;
  try {
    upstream = await fetch(`${POLL_IMAGE}${encodeURIComponent(prompt)}?${q}`);
  } catch {
    return json({ error: 'upstream' }, 502, cors);
  }
  const type = upstream.headers.get('content-type') ?? '';
  if (!upstream.ok || !type.startsWith('image/')) return json({ error: 'upstream' }, 502, cors);
  return new Response(await upstream.arrayBuffer(), { status: 200, headers: { 'Content-Type': type, ...cors } });
}

const ROUTES = {
  '/gemini/generate': gemini,
  '/pollinations/text': (b, env, cors) => pollText(b, cors),
  '/pollinations/image': (b, env, cors) => pollImage(b, cors),
};

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (origin && !allowedOrigins(env).includes(origin)) return json({ error: 'origin' }, 403, {});
    const cors = origin ? corsHeaders(origin) : {};

    if (request.method === 'OPTIONS') {
      if (!origin) return json({ error: 'origin' }, 403, {});
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    const handler = ROUTES[new URL(request.url).pathname];
    if (!handler) return json({ error: 'not_found' }, 404, cors);
    if (request.method !== 'POST') return json({ error: 'method' }, 405, cors, { Allow: 'POST, OPTIONS' });

    const wait = rateCheck(request.headers.get('CF-Connecting-IP') ?? 'unknown');
    if (wait) return json({ error: 'rate_limit' }, 429, cors, { 'Retry-After': String(wait) });

    const parsed = await readJsonBody(request);
    if (parsed.status === 413) return json({ error: 'too_large' }, 413, cors);
    if (parsed.status) return json({ error: 'bad_json' }, parsed.status, cors);
    return handler(parsed.value, env, cors);
  },
};
