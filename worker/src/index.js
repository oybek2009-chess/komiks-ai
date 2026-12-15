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
const GEN_IMAGES = 'https://gen.pollinations.ai/v1/images/generations';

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

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const MAX_CONTENTS = 16;
const MAX_PARTS = 16;
const IMAGE_MIME = /^image\/(png|jpeg|webp)$/;
const ROLES = new Set(['user', 'model']);
const MODALITIES = new Set(['TEXT', 'IMAGE']);
const RESPONSE_MIME = new Set(['application/json', 'text/plain']);
const ASPECT = /^\d{1,2}:\d{1,2}$/;

// Gemini request rebuilt from known fields only: text and inline image parts, and the
// generation options the app uses. tools, toolConfig, cachedContent, safetySettings and
// non-text system instructions are dropped. Returns null when the body is malformed.
export function sanitizeGeminiBody(payload) {
  if (!isObj(payload)) return null;
  const textPart = (p) => (typeof p?.text === 'string' ? { text: p.text } : null);
  const part = (p) => {
    if (!isObj(p)) return null;
    if (typeof p.text === 'string') return { text: p.text };
    const d = p.inlineData;
    if (isObj(d) && typeof d.mimeType === 'string' && IMAGE_MIME.test(d.mimeType) && typeof d.data === 'string') {
      return { inlineData: { mimeType: d.mimeType, data: d.data } };
    }
    return null;
  };
  const rawContents = payload.contents ?? [];
  if (!Array.isArray(rawContents) || rawContents.length > MAX_CONTENTS) return null;
  const contents = [];
  for (const c of rawContents) {
    if (!isObj(c) || !Array.isArray(c.parts) || c.parts.length > MAX_PARTS) return null;
    const parts = c.parts.map(part);
    if (parts.some((p) => !p)) return null;
    contents.push({ ...(ROLES.has(c.role) ? { role: c.role } : {}), parts });
  }
  const out = { contents };
  const sys = payload.systemInstruction;
  if (isObj(sys) && Array.isArray(sys.parts)) {
    const parts = sys.parts.slice(0, MAX_PARTS).map(textPart).filter(Boolean);
    if (parts.length) out.systemInstruction = { parts };
  }
  const g = payload.generationConfig;
  if (isObj(g)) {
    const cfg = {};
    if (RESPONSE_MIME.has(g.responseMimeType)) cfg.responseMimeType = g.responseMimeType;
    if (Number.isFinite(g.temperature)) cfg.temperature = Math.min(2, Math.max(0, g.temperature));
    if (Number.isFinite(g.topP)) cfg.topP = Math.min(1, Math.max(0, g.topP));
    if (g.candidateCount !== undefined) cfg.candidateCount = 1;
    if (Number.isFinite(g.maxOutputTokens)) cfg.maxOutputTokens = Math.min(8192, Math.max(1, Math.trunc(g.maxOutputTokens)));
    if (Array.isArray(g.responseModalities)) {
      const m = g.responseModalities.filter((x) => MODALITIES.has(x));
      if (m.length) cfg.responseModalities = [...new Set(m)];
    }
    if (isObj(g.imageConfig) && typeof g.imageConfig.aspectRatio === 'string' && ASPECT.test(g.imageConfig.aspectRatio)) {
      cfg.imageConfig = { aspectRatio: g.imageConfig.aspectRatio };
    }
    if (Object.keys(cfg).length) out.generationConfig = cfg;
  }
  return out;
}

async function gemini(body, env, cors) {
  const { model } = body;
  if (typeof model !== 'string' || !GEMINI_MODEL.test(model)) return json({ error: 'model' }, 400, cors);
  const payload = sanitizeGeminiBody(body.body);
  if (!payload) return json({ error: 'body' }, 400, cors);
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

const TEXT_MODELS = ['openai/gpt-5.4-nano', 'openai', 'openai-fast'];
const MAX_MESSAGES = 20;
const MAX_TEXT_CHARS = 20000;
const MAX_TOKENS = 4000;
const MESSAGE_ROLES = new Set(['system', 'user', 'assistant']);

// OpenAI-style chat body rebuilt from known fields only (model from an allow-list,
// at most 20 string messages and 20k characters, json_object format, max_tokens <= 4000).
export function sanitizeTextBody(body) {
  const { messages } = body ?? {};
  if (!Array.isArray(messages) || !messages.length || messages.length > MAX_MESSAGES) return null;
  let chars = 0;
  const out = [];
  for (const m of messages) {
    if (!isObj(m) || !MESSAGE_ROLES.has(m.role) || typeof m.content !== 'string') return null;
    chars += m.content.length;
    out.push({ role: m.role, content: m.content });
  }
  if (chars > MAX_TEXT_CHARS) return null;
  const clean = { model: TEXT_MODELS.includes(body.model) ? body.model : TEXT_MODELS[0], messages: out };
  if (body.response_format?.type === 'json_object') clean.response_format = { type: 'json_object' };
  if (Number.isFinite(body.max_tokens)) clean.max_tokens = Math.min(MAX_TOKENS, Math.max(1, Math.trunc(body.max_tokens)));
  return clean;
}

async function pollText(raw, env, cors) {
  const token = env?.POLLINATIONS_TOKEN;
  const body = sanitizeTextBody(raw);
  if (!body) return json({ error: 'messages' }, 400, cors);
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

const IMAGE_MODEL = /^[a-z0-9][a-z0-9.\-]*(\/[a-z0-9][a-z0-9.\-]*)?$/i;
const DEFAULT_IMAGE_MODEL = 'black-forest-labs/flux.1-schnell';
// The token path spends the owner's credit: only these models.
const TOKEN_IMAGE_MODELS = [DEFAULT_IMAGE_MODEL, 'tongyi-mai/z-image-turbo'];

function sniffType(b) {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return 'image/png';
}

function imageResponse(bytes, type, cors) {
  return new Response(bytes, { status: 200, headers: { 'Content-Type': type, ...cors } });
}

// Authenticated path: OpenAI-compatible generations endpoint (the GET /image
// endpoint redirects, and fetch drops Authorization on cross-origin redirects).
async function genImage(token, { prompt, width, height, seed, model }, cors) {
  const payload = {
    model: TOKEN_IMAGE_MODELS.includes(model) ? model : DEFAULT_IMAGE_MODEL,
    prompt,
    size: `${clamp(width)}x${clamp(height)}`,
    n: 1,
    response_format: 'b64_json',
  };
  if (seed != null && Number.isFinite(Number(seed))) payload.seed = Math.trunc(Number(seed));
  let upstream;
  try {
    upstream = await fetch(GEN_IMAGES, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    });
  } catch {
    return json({ error: 'upstream' }, 502, cors);
  }
  const fail = () => json({ error: 'upstream', status: upstream.status }, 502, cors);
  if (!upstream.ok) {
    let detail = '';
    try { detail = (await upstream.text()).split(token).join('[key]').slice(0, 300); } catch {}
    return json({ error: 'upstream', status: upstream.status, detail }, 502, cors);
  }
  let item;
  try { item = (await upstream.json())?.data?.[0]; } catch { return fail(); }
  if (typeof item?.b64_json === 'string' && item.b64_json) {
    let bytes;
    try { bytes = Uint8Array.from(atob(item.b64_json), (c) => c.charCodeAt(0)); } catch { return fail(); }
    return imageResponse(bytes, sniffType(bytes), cors);
  }
  if (typeof item?.url === 'string' && item.url.startsWith('https://')) {
    let img;
    try { img = await fetch(item.url); } catch { return json({ error: 'upstream' }, 502, cors); }
    const type = img.headers.get('content-type') ?? '';
    if (!img.ok || !type.startsWith('image/')) return json({ error: 'upstream', status: img.status }, 502, cors);
    return imageResponse(await img.arrayBuffer(), type, cors);
  }
  return fail();
}

async function pollImage(body, env, cors) {
  const token = env?.POLLINATIONS_TOKEN;
  const { prompt, width, height, seed, model } = body;
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > MAX_PROMPT) return json({ error: 'prompt' }, 400, cors);
  if (token) return genImage(token, body, cors);
  const q = new URLSearchParams({ width: clamp(width), height: clamp(height) });
  if (seed != null && Number.isFinite(Number(seed))) q.set('seed', String(Math.trunc(Number(seed))));
  if (typeof model === 'string' && IMAGE_MODEL.test(model)) q.set('model', model);
  q.set('nologo', 'true');
  let upstream;
  try {
    upstream = await fetch(`${POLL_IMAGE}${encodeURIComponent(prompt)}?${q}`);
  } catch {
    return json({ error: 'upstream' }, 502, cors);
  }
  const type = upstream.headers.get('content-type') ?? '';
  if (!upstream.ok || !type.startsWith('image/')) return json({ error: 'upstream', status: upstream.status }, 502, cors);
  return imageResponse(await upstream.arrayBuffer(), type, cors);
}

// Cloudflare Workers AI (free daily allocation): FLUX.1 schnell, 1024x1024 JPEG; the app crops it
// to the panel. Size is not a model input. Any AI error (e.g. 4006 daily free allocation used up)
// is reported as quota so the app moves on to the next route.
const CF_IMAGE_MODEL = '@cf/black-forest-labs/flux-1-schnell';
const CF_MAX_PROMPT = 2048;
async function cfImage(body, env, cors) {
  if (!env?.AI || typeof env.AI.run !== 'function') return json({ error: 'unavailable' }, 501, cors);
  const { prompt } = body; // flux-1-schnell on Workers AI rejects a seed field
  if (typeof prompt !== 'string' || !prompt.trim()) return json({ error: 'prompt' }, 400, cors);
  // steps 1..8 (more steps = more detail, more neurons); anything else falls back to 4
  const steps = Number.isInteger(body.steps) ? Math.min(8, Math.max(1, body.steps)) : 4;
  const input = { prompt: prompt.slice(0, CF_MAX_PROMPT), steps };
  let out;
  try {
    out = await env.AI.run(CF_IMAGE_MODEL, input);
  } catch (e) {
    const msg = String(e?.message ?? e);
    const quota = /4006|neuron|allocation|limit/i.test(msg);
    return json({ error: quota ? 'quota' : 'upstream', detail: msg.slice(0, 200) }, quota ? 429 : 502, cors);
  }
  if (typeof out?.image !== 'string' || !out.image) return json({ error: 'upstream' }, 502, cors);
  let bytes;
  try { bytes = Uint8Array.from(atob(out.image), (c) => c.charCodeAt(0)); } catch { return json({ error: 'upstream' }, 502, cors); }
  return imageResponse(bytes, 'image/jpeg', cors);
}

const ROUTES = {
  '/cf/image': cfImage,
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
    // the app always runs in a browser, which sends Origin on a cross-origin POST
    if (!origin) return json({ error: 'origin' }, 403, {});

    const wait = rateCheck(request.headers.get('CF-Connecting-IP') ?? 'unknown');
    if (wait) return json({ error: 'rate_limited' }, 429, cors, { 'Retry-After': String(wait) });

    const parsed = await readJsonBody(request);
    if (parsed.status === 413) return json({ error: 'too_large' }, 413, cors);
    if (parsed.status) return json({ error: 'bad_json' }, parsed.status, cors);
    return handler(parsed.value, env, cors);
}
