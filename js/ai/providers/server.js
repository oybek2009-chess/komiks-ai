import { DEFAULTS } from '../../core/defaults.js';
import { imageSizeFor } from '../../core/layout.js';
import { ProviderError } from '../errors.js';
import { request, blocked, readJson, readImage } from './http.js';
import { buildTextBody, parseText, buildImageBody, parseImage } from './gemini.js';

const ID = 'server';
const FALLBACK_KINDS = new Set(['quota', 'auth', 'server', 'network', 'timeout', 'toolarge']);

const proxy = (s) => String(String(s?.proxyUrl ?? '').trim() || DEFAULTS.proxyUrl || '').trim().replace(/\/+$/, '');
const model = (s, p, kind) => s?.models?.[p]?.[kind] || DEFAULTS.models[p][kind];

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
      // The worker's own limiter applies to the Pollinations route too: don't retry there.
      if (err.kind === 'quota' && /rate_limited/.test(err.message)) err.rateLimited = true;
    }
    throw err;
  }
}

// Runs the Gemini route, then the Pollinations route on a recoverable failure.
async function withFallback(primary, secondary) {
  try {
    return await primary();
  } catch (err) {
    if (!(err instanceof ProviderError) || err.rateLimited || !FALLBACK_KINDS.has(err.kind)) throw err;
    // the proxy refused the body size: the fallback route drops the reference images
    if (err.kind === 'toolarge') console.warn('Komiks server: request too large (413), using the route without references');
    return secondary();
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
      async () => {
        const body = {
          model: model(settings, 'pollinations', 'text'),
          messages: [{ role: 'user', content: json ? `${prompt}\n\nRespond with valid JSON only.` : prompt }],
        };
        if (json) body.response_format = { type: 'json_object' };
        const data = await readJson(await post(settings, '/pollinations/text', body, signal), ID);
        const text = data?.choices?.[0]?.message?.content;
        if (!text) throw blocked(ID, 'no text in response');
        return text;
      });
  },

  async generateImage(prompt, { settings, refs = [], rect, seed, signal } = {}) {
    return withFallback(
      async () => parseImage(await gemini(settings, 'image', await buildImageBody(prompt, refs, rect), signal), ID),
      async () => {
        const { width, height } = imageSizeFor(rect, 'pollinations');
        const body = { prompt, width, height, model: model(settings, 'pollinations', 'image') };
        if (seed != null) body.seed = seed;
        const blob = await readImage(await post(settings, '/pollinations/image', body, signal), ID);
        if (!blob.size) throw blocked(ID, 'empty image');
        return blob;
      });
  },
};
