import { DEFAULTS } from '../../core/defaults.js';
import { imageSizeFor } from '../../core/layout.js';
import { request, blocked, b64ToBlob, blobToB64, readJson } from './http.js';

const ID = 'gemini';
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const key = (s) => String(s?.keys?.gemini ?? '').trim();
const model = (s, kind) => s?.models?.gemini?.[kind] || DEFAULTS.models.gemini[kind];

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

  async generateText(prompt, { settings, json = false, signal } = {}) {
    const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }] };
    if (json) body.generationConfig = { responseMimeType: 'application/json' };
    const data = await call(model(settings, 'text'), body, settings, signal);
    const text = (data?.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('');
    if (!text) throw blocked(ID, 'no text in response');
    return text;
  },

  async generateImage(prompt, { settings, refs = [], rect, signal } = {}) {
    const { aspect } = imageSizeFor(rect, ID);
    const parts = [];
    for (const r of refs) parts.push({ inlineData: { mimeType: r.type || 'image/png', data: await blobToB64(r) } });
    parts.push({ text: prompt });
    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: aspect } },
    };
    const data = await call(model(settings, 'image'), body, settings, signal);
    const img = (data?.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData?.data);
    if (!img) throw blocked(ID, 'no image in response');
    return b64ToBlob(img.inlineData.data, img.inlineData.mimeType || 'image/png');
  },
};
