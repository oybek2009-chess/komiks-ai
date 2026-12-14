// Komiks AI proxy: keeps the Gemini key server-side and restores the free
// Pollinations path (which blocks browser origins but not servers).

const MAX_BODY = 2 * 1024 * 1024;
const LIMIT = 60;
const WINDOW_MS = 10 * 60 * 1000;
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const POLL_TEXT = 'https://text.pollinations.ai/openai';
const POLL_IMAGE = 'https://image.pollinations.ai/prompt/';
// Authenticated API, used when the POLLINATIONS_TOKEN secret is set.
const GEN_TEXT = 'https://gen.pollinations.ai/v1/chat/completions';
const GEN_IMAGE = 'https://gen.pollinations.ai/image/';

const SWEEP_MS = 60 * 1000;
const SWEEP_SIZE = 5000;
const MAX_PROMPT = 4000;
const GEMINI_MODEL = /^gemini-[a-z0-9.\-]*flash[a-z0-9.\-]*$/i;

const hits = new Map(); // ip -> number[] of request timestamps (per isolate)
let lastSweep = 0;

function allowedOrigins(env) {
  return String(env?.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
}

function corsHeaders(origin) {
  return { 'Access-Control-Allow-Origin': origin, 'Access-Control-Expose-Headers': 'Retry-After', Vary: 'Origin' };
}

function json(obj, status, cors, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors, ...extra },
  });
}

// Returns seconds to wait when over the limit, otherwise 0.
function rateCheck(ip, now = Date.now()) {
  if (now - lastSweep > SWEEP_MS || hits.size > SWEEP_SIZE) {
    lastSweep = now;
    for (const [k, list] of hits) {
      if (!list.some((t) => now - t < WINDOW_MS)) hits.delete(k);
    }
  }
  const list = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= LIMIT) {
    hits.set(ip, list);
    return Math.max(1, Math.ceil((WINDOW_MS - (now - list[0])) / 1000));
  }
  list.push(now);
  hits.set(ip, list);
  return 0;
}

async function readJsonBody(request) {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_BODY) return { status: 413 };
  const chunks = [];
  let total = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY) {
        await reader.cancel().catch(() => {});
        return { status: 413 };
      }
      chunks.push(value);
    }
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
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
  if (typeof model !== 'string' || !GEMINI_MODEL.test(model)) return json({ error: 'model' }, 400, cors);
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

async function pollText(body, env, cors) {
  const token = env?.POLLINATIONS_TOKEN;
  let upstream;
  try {
    upstream = await fetch(token ? GEN_TEXT : POLL_TEXT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    return json({ error: 'upstream' }, 502, cors);
  }
  return passthrough(upstream, cors);
}

const clamp = (v) => Math.min(2048, Math.max(64, Math.round(Number(v)) || 1024));

async function pollImage(body, env, cors) {
  const token = env?.POLLINATIONS_TOKEN;
  const { prompt, width, height, seed, model } = body;
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_PROMPT) return json({ error: 'prompt' }, 400, cors);
  const q = new URLSearchParams({ width: clamp(width), height: clamp(height) });
  if (seed != null && Number.isFinite(Number(seed))) q.set('seed', String(Math.trunc(Number(seed))));
  if (typeof model === 'string' && /^[a-z0-9][a-z0-9.\-]*(\/[a-z0-9][a-z0-9.\-]*)?$/i.test(model)) q.set('model', model);
  q.set('nologo', 'true');
  let upstream;
  try {
    upstream = await fetch(`${token ? GEN_IMAGE : POLL_IMAGE}${encodeURIComponent(prompt)}?${q}`,
      token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
  } catch {
    return json({ error: 'upstream' }, 502, cors);
  }
  const type = upstream.headers.get('content-type') ?? '';
  if (!upstream.ok || !type.startsWith('image/')) return json({ error: 'upstream', status: upstream.status }, 502, cors);
  return new Response(await upstream.arrayBuffer(), { status: 200, headers: { 'Content-Type': type, ...cors } });
}

const ROUTES = {
  '/gemini/generate': gemini,
  '/pollinations/text': pollText,
  '/pollinations/image': pollImage,
};

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    if (origin && !allowedOrigins(env).includes(origin)) return json({ error: 'origin' }, 403, {});
    const cors = origin ? corsHeaders(origin) : {};
    try {
      return await handle(request, env, origin, cors);
    } catch {
      return json({ error: 'internal' }, 500, cors);
    }
  },
};

async function handle(request, env, origin, cors) {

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
    if (wait) return json({ error: 'rate_limited' }, 429, cors, { 'Retry-After': String(wait) });

    const parsed = await readJsonBody(request);
    if (parsed.status === 413) return json({ error: 'too_large' }, 413, cors);
    if (parsed.status) return json({ error: 'bad_json' }, parsed.status, cors);
    return handler(parsed.value, env, cors);
}
