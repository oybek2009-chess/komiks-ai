import { DEFAULTS } from '../../core/defaults.js';
import { imageSizeFor } from '../../core/layout.js';
import { request, blocked, readJson, readBlob } from './http.js';

const ID = 'pollinations';

const token = (s) => String(s?.keys?.pollinations ?? '').trim();
const model = (s, kind) => s?.models?.pollinations?.[kind] || DEFAULTS.models.pollinations[kind];
const authHeaders = (s) => (token(s) ? { Authorization: `Bearer ${token(s)}` } : {});

export default {
  id: ID,
  name: 'Pollinations',
  paid: false,
  isConfigured: () => true,

  async generateText(prompt, { settings, json = false, signal } = {}) {
    const body = { model: model(settings, 'text'), messages: [{ role: 'user', content: prompt }] };
    if (json) body.response_format = { type: 'json_object' };
    const res = await request(ID, 'https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders(settings) },
      body: JSON.stringify(body),
    }, { signal, secrets: [token(settings)] });
    const data = await readJson(res, ID);
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw blocked(ID, 'no text in response');
    return text;
  },

  // refs are ignored: Pollinations has no reference-image input.
  async generateImage(prompt, { settings, rect, seed, signal } = {}) {
    const { width, height } = imageSizeFor(rect, ID);
    const q = new URLSearchParams({ width, height, model: model(settings, 'image'), nologo: 'true' });
    if (seed != null) q.set('seed', seed);
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${q}`;
    const res = await request(ID, url, { method: 'GET', headers: authHeaders(settings) }, { signal, secrets: [token(settings)] });
    const blob = await readBlob(res);
    if (!blob.size) throw blocked(ID, 'empty image');
    return blob;
  },
};
