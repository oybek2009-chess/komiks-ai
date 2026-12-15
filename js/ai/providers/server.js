import { DEFAULTS } from '../../core/defaults.js';
import { imageSizeFor } from '../../core/layout.js';
import { ProviderError } from '../errors.js';
import { genMore, MORE_DEFAULTS } from '../../core/moreopts.js';

// Workers AI flux-schnell steps per "Rasm sifati": more steps draw finer detail but use more of the
// free daily allocation (about 175 / 130 / 105 square images a day).
// The text Pollinations returns instead of a reply when the key's balance is spent.
export const SPENT = /only spends Quest balance|Complete a Quest|enter\.pollinations\.ai\/quests/i;

export const CF_STEPS = { fast: 4, balanced: 6, best: 8 };
import { request, blocked, readJson, readImage } from './http.js';
import { buildTextBody, parseText, buildImageBody, parseImage } from './gemini.js';

const ID = 'server';
const FALLBACK_KINDS = new Set(['quota', 'auth', 'server', 'network', 'timeout', 'toolarge']);

const proxy = (s) => String(String(s?.proxyUrl ?? '').trim() || DEFAULTS.proxyUrl || '').trim().replace(/\/+$/, '');
const model = (s, p, kind) => s?.models?.[p]?.[kind] || DEFAULTS.models[p][kind];
// The chosen Workers AI model goes with the body only when it is not the default (the worker
// accepts allow-listed ids only).
function cfModel(body, settings, key) {
  const m = genMore(settings)[key];
  if (m !== MORE_DEFAULTS.gen[key]) body.model = m;
  return body;
}

async function post(settings, path, body, signal) {
  const res = await request(ID, `${proxy(settings)}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }, { signal });
  return res;
}

// The worker answers 503 {"error":"no_key"} when its Gemini secret is unset.
async function gemini(settings, kind, payload, signal) {
  try {
    return await readJson(await post(settings, '/gemini/generate', { model: model(settings, 'gemini', kind), body: payload }, signal), ID);
  } catch (err) {
    if (err instanceof ProviderError) {
      if (/no_key/.test(err.message)) err.kind = 'auth';
    }
    throw err;
  }
}

// The worker's own limiter answers 429 {"error":"rate_limited"} on every route: never retry there.
function markRateLimited(err) {
  if (err instanceof ProviderError && err.kind === 'quota' && /rate_limited/.test(err.message)) err.rateLimited = true;
  return err;
}

// Runs the routes in order, moving on after a recoverable failure (quota, unavailable, server...).
// A prompt a free FLUX route refused (cfBlocked: Workers AI or Together) is still tried on the next
// routes, but when they fail too the refusal is reported, not a later route's quota: the free limit
// was not used up.
async function withFallback(...routes) {
  let refused = null;
  for (let i = 0; ; i++) {
    const last = i === routes.length - 1;
    try {
      return await routes[i]();
    } catch (err) {
      markRateLimited(err);
      if (!(err instanceof ProviderError) || err.rateLimited) throw err;
      if (err.cfBlocked) { refused ??= err; if (last) throw refused; continue; }
      if (!FALLBACK_KINDS.has(err.kind)) throw err;
      if (last) throw refused ?? err;
      // the proxy refused the body size: the fallback routes drop the reference images
      if (err.kind === 'toolarge') console.warn('Komiks server: request too large (413), using the route without references');
    }
  }
}

// 501 unavailable (no AI binding / no Together key) -> server; 422 blocked -> a refused prompt.
function freeRouteError(err) {
  if (!(err instanceof ProviderError)) return err;
  if (/unavailable/.test(err.message)) err.kind = 'server';
  if (/HTTP 422\b/.test(err.message) && /blocked/.test(err.message)) {
    err.kind = 'blocked';
    err.cfBlocked = true;
  }
  return err;
}

async function freeImage(settings, path, body, signal) {
  try {
    const blob = await readImage(await post(settings, path, body, signal), ID);
    if (!blob.size) throw blocked(ID, 'empty image');
    return blob;
  } catch (err) {
    throw freeRouteError(err);
  }
}

export default {
  id: ID,
  name: 'Komiks server',
  paid: false,
  isConfigured: (settings) => !!proxy(settings),

  async generateText(prompt, { settings, json = false, signal, temperature } = {}) {
    return withFallback(
      async () => parseText(await gemini(settings, 'text', buildTextBody(prompt, json, temperature), signal), ID),
      // free Cloudflare Workers AI LLM
      async () => {
        const body = { messages: [{ role: 'user', content: json ? `${prompt}\n\nRespond with valid JSON only.` : prompt }] };
        if (json) body.json = true;
        if (Number.isFinite(temperature)) body.temperature = temperature;
        cfModel(body, settings, 'cfTextModel');
        let data;
        try { data = await readJson(await post(settings, '/cf/text', body, signal), ID); } catch (err) { throw freeRouteError(err); }
        if (typeof data?.text !== 'string' || !data.text.trim()) throw new ProviderError(`${ID}: no text from /cf/text`, { provider: ID, kind: 'server' });
        return data.text;
      },
      async () => {
        const body = {
          model: model(settings, 'pollinations', 'text'),
          messages: [{ role: 'user', content: json ? `${prompt}\n\nRespond with valid JSON only.` : prompt }],
        };
        if (json) body.response_format = { type: 'json_object' };
        const data = await readJson(await post(settings, '/pollinations/text', body, signal), ID);
        const text = data?.choices?.[0]?.message?.content;
        if (!text) throw blocked(ID, 'no text in response');
        // a spent Pollinations balance comes back as a 200 "reply": never let it into a script
        if (SPENT.test(text)) throw new ProviderError(`${ID}: Pollinations balance spent`, { provider: ID, kind: 'quota' });
        return text;
      });
  },

  async generateImage(prompt, { settings, refs = [], rect, seed, signal } = {}) {
    const cfBody = () => {
      const { width, height } = imageSizeFor(rect, 'pollinations');
      const body = { prompt, width, height, steps: CF_STEPS[settings?.comic?.gen?.quality] ?? CF_STEPS.balanced };
      if (seed != null) body.seed = seed;
      return cfModel(body, settings, 'cfImageModel');
    };
    return withFallback(
      async () => parseImage(await gemini(settings, 'image', await buildImageBody(prompt, refs, rect), signal), ID),
      // free Cloudflare Workers AI (square 1024 image; the app crops it to the panel with coverRect)
      // (422 blocked there: flux-schnell's NSFW false positive, still refused after the worker's retries)
      async () => freeImage(settings, '/cf/image', cfBody(), signal),
      // Together AI's free FLUX.1 schnell (10 a minute; 501 when the worker has no Together key)
      async () => {
        const { width, height } = imageSizeFor(rect, 'pollinations');
        const body = { prompt, width, height };
        if (seed != null) body.seed = seed;
        return freeImage(settings, '/together/image', body, signal);
      },
      async () => {
        const { width, height } = imageSizeFor(rect, 'pollinations');
        const body = { prompt, width, height, model: model(settings, 'pollinations', 'image') };
        if (seed != null) body.seed = seed;
        const blob = await readImage(await post(settings, '/pollinations/image', body, signal), ID);
        if (!blob.size) throw blocked(ID, 'empty image');
        return blob;
      });
  },

  // "Rasmni avtomatik tekshirish": a free Workers AI vision model answers a YES/NO question about
  // a small JPEG (base64, <= 512 px). -> the answer text. A 429 is quota, like the other routes.
  async checkImage(imageB64, question, { settings, signal } = {}) {
    try {
      const data = await readJson(await post(settings, '/cf/check', { image: imageB64, question }, signal), ID);
      if (typeof data?.answer !== 'string' || !data.answer.trim()) throw blocked(ID, 'no answer');
      return data.answer;
    } catch (err) {
      throw markRateLimited(err);
    }
  },
};
