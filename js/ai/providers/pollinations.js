import { DEFAULTS } from '../../core/defaults.js';
import { imageSizeFor } from '../../core/layout.js';
import { ProviderError } from '../errors.js';
import { request, blocked, readJson, readImage, readBody } from './http.js';

const ID = 'pollinations';
const BASE = 'https://gen.pollinations.ai';
const MAX_URL = 7000;

const token = (s) => String(s?.keys?.pollinations ?? '').trim();
const model = (s, kind) => s?.models?.pollinations?.[kind] || DEFAULTS.models.pollinations[kind];
const authHeaders = (s) => (token(s) ? { Authorization: `Bearer ${token(s)}` } : {});

export default {
  id: ID,
  name: 'Pollinations',
  paid: false,
  isConfigured: () => true,

  async generateText(prompt, { settings, json = false, signal } = {}) {
    if (token(settings)) {
      const body = { model: model(settings, 'text'), messages: [{ role: 'user', content: prompt }] };
      if (json) body.response_format = { type: 'json_object' };
      const res = await request(ID, `${BASE}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders(settings) },
        body: JSON.stringify(body),
      }, { signal, secrets: [token(settings)] });
      const data = await readJson(res, ID);
      const text = data?.choices?.[0]?.message?.content;
      if (!text) throw blocked(ID, 'no text in response');
      return text;
    }
    // Anonymous: only this GET endpoint is open from a browser origin.
    const full = json ? `${prompt}\n\nRespond with valid JSON only.` : prompt;
    const url = `${BASE}/text/${encodeURIComponent(full)}${json ? '?json=true' : ''}`;
    if (url.length > MAX_URL) throw new ProviderError('Matn juda uzun', { provider: ID, kind: 'badrequest' });
    const res = await request(ID, url, { method: 'GET' }, { signal });
    const text = await readBody(res, (r) => r.text());
    if (!text || !text.trim()) throw blocked(ID, 'no text in response');
    return text;
  },

  // refs are ignored: Pollinations has no reference-image input.
  async generateImage(prompt, { settings, rect, seed, signal } = {}) {
    if (!token(settings)) throw new ProviderError('Pollinations rasm uchun token kerak', { provider: ID, kind: 'auth' });
    const { width, height } = imageSizeFor(rect, ID);
    const q = new URLSearchParams({ width, height, model: model(settings, 'image'), nologo: 'true' });
    if (seed != null) q.set('seed', seed);
    const url = `${BASE}/image/${encodeURIComponent(prompt)}?${q}`;
    const res = await request(ID, url, { method: 'GET', headers: authHeaders(settings) }, { signal, secrets: [token(settings)] });
    const blob = await readImage(res, ID);
    if (!blob.size) throw blocked(ID, 'empty image');
    return blob;
  },
};
