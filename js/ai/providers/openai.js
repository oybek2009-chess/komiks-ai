import { DEFAULTS } from '../../core/defaults.js';
import { imageSizeFor } from '../../core/layout.js';
import { request, blocked, b64ToBlob, readJson } from './http.js';
import { shrinkRefs } from './refimage.js';

const ID = 'openai';
const BASE = 'https://api.openai.com/v1';

const key = (s) => String(s?.keys?.openai ?? '').trim();
const model = (s, kind) => s?.models?.openai?.[kind] || DEFAULTS.models.openai[kind];

export default {
  id: ID,
  name: 'OpenAI',
  paid: true,
  isConfigured: (settings) => key(settings) !== '',

  async generateText(prompt, { settings, json = false, signal, temperature } = {}) {
    const k = key(settings);
    const body = { model: model(settings, 'text'), messages: [{ role: 'user', content: prompt }] };
    if (json) body.response_format = { type: 'json_object' };
    if (Number.isFinite(temperature)) body.temperature = temperature;
    const res = await request(ID, `${BASE}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` },
      body: JSON.stringify(body),
    }, { signal, secrets: [k] });
    const data = await readJson(res, ID);
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw blocked(ID, 'no text in response');
    return text;
  },

  async generateImage(prompt, { settings, refs = [], rect, signal } = {}) {
    const k = key(settings);
    const { width, height } = imageSizeFor(rect, ID);
    const size = `${width}x${height}`;
    const m = model(settings, 'image');
    let init;
    let url;
    if (refs.length) {
      const fd = new FormData();
      fd.append('model', m);
      fd.append('prompt', prompt);
      fd.append('size', size);
      (await shrinkRefs(refs)).forEach((r, i) => fd.append('image[]', r, `ref${i}.${/jpe?g/.test(r.type) ? 'jpg' : 'png'}`));
      url = `${BASE}/images/edits`;
      init = { method: 'POST', headers: { Authorization: `Bearer ${k}` }, body: fd };
    } else {
      url = `${BASE}/images/generations`;
      init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` },
        body: JSON.stringify({ model: m, prompt, size, n: 1 }),
      };
    }
    const res = await request(ID, url, init, { signal, secrets: [k] });
    const data = await readJson(res, ID);
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) throw blocked(ID, 'no image in response');
    return b64ToBlob(b64, 'image/png');
  },
};
