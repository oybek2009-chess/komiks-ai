import { DEFAULTS } from '../../core/defaults.js';
import { imageSizeFor } from '../../core/layout.js';
import { request, blocked, b64ToBlob, blobToB64, readJson } from './http.js';
import { shrinkRefs } from './refimage.js';

const ID = 'gemini';
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const key = (s) => String(s?.keys?.gemini ?? '').trim();
const model = (s, kind) => s?.models?.gemini?.[kind] || DEFAULTS.models.gemini[kind];

// Request builders and response parsers, shared with the server provider
// (which sends the same bodies through the proxy).
export function buildTextBody(prompt, json = false, temperature) {
  const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }] };
  if (json) body.generationConfig = { responseMimeType: 'application/json' };
  if (Number.isFinite(temperature)) body.generationConfig = { ...body.generationConfig, temperature };
  return body;
}

export function parseText(data, provider = ID) {
  const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
  if (!text) throw blocked(provider, 'no text in response');
  return text;
}

export async function buildImageBody(prompt, refs, rect) {
  const { aspect } = imageSizeFor(rect, ID);
  const parts = [];
  for (const r of await shrinkRefs(refs)) parts.push({ inlineData: { mimeType: r.type || 'image/png', data: await blobToB64(r) } });
  parts.push({ text: prompt });
  return {
    contents: [{ role: 'user', parts }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: aspect } },
  };
}

export function parseImage(data, provider = ID) {
  const img = (data?.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData?.data);
  if (!img) throw blocked(provider, 'no image in response');
  return b64ToBlob(img.inlineData.data, img.inlineData.mimeType || 'image/png');
}

async function call(modelName, body, settings, signal) {
  const k = key(settings);
  const res = await request(ID, `${BASE}/${encodeURIComponent(modelName)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k },
    body: JSON.stringify(body),
  }, { signal, secrets: [k] });
  return readJson(res, ID);
}

export default {
  id: ID,
  name: 'Google Gemini',
  paid: true,
  isConfigured: (settings) => key(settings) !== '',

  async generateText(prompt, { settings, json = false, signal, temperature } = {}) {
    return parseText(await call(model(settings, 'text'), buildTextBody(prompt, json, temperature), settings, signal));
  },

  async generateImage(prompt, { settings, refs = [], rect, signal } = {}) {
    const body = await buildImageBody(prompt, refs, rect);
    return parseImage(await call(model(settings, 'image'), body, settings, signal));
  },
};
