// AI Horde (aihorde.net): a volunteer GPU network, free and anonymous (apikey 0000000000), but
// queued: anonymous jobs wait at the back. Submit -> poll every 5 s -> read the result -> download.
// SDXL-class models; a size the anonymous budget refuses (403 KudosUpfront) steps down the ladder.
import { ProviderError } from '../errors.js';
import { request, readJson, readImage, b64ToBlob, blocked } from './http.js';
import { abortableSleep } from './spacing.js';
import { genMore, hordeModels, HORDE_MODEL_CHOICES } from '../../core/moreopts.js';

const ID = 'horde';
const BASE = 'https://aihorde.net/api/v2';
export const HORDE_HEADERS = {
  apikey: '0000000000',
  'Client-Agent': 'komiks-ai:1.0:github.com/oybek2009-chess/komiks-ai',
  'Content-Type': 'application/json',
};
// General-purpose SDXL models with the most workers (aihorde.net/api/v2/status/models, 2026-12)
export const HORDE_MODELS = HORDE_MODEL_CHOICES;
// Long side per try. Under heavy load the anonymous budget shrinks (KudosUpfront), so the size
// steps down; the last step lets any model (SD 1.5 class) take the job at 512.
export const HORDE_TIERS = [
  { long: 1024, models: HORDE_MODELS },
  { long: 768, models: HORDE_MODELS },
  { long: 576, models: HORDE_MODELS },
  { long: 512, models: null },
];
const STEPS = 20;
const POLL_MS = 5000;
const SUBMIT_GAP_MS = 600; // the API allows 2 requests a second
export const TIMEOUT_MS = 6 * 60 * 1000;
// Text: an instruct model that writes usable Uzbek (live 2026-12-15: ~3.5 min, clean JSON).
// Uncensored/roleplay community models are deliberately not listed.
export const HORDE_TEXT_MODELS = ['koboldcpp/gemma-4-E4B-it'];
export const TEXT_TIMEOUT_MS = 9 * 60 * 1000;
const TEXT_MAX_LENGTH = 2048;
const TEXT_CONTEXT = 8192;
export const gemmaPrompt = (prompt, json) =>
  `<start_of_turn>user\n${String(prompt)}${json ? '\n\nRespond with valid JSON only.' : ''}<end_of_turn>\n<start_of_turn>model\n`;
// The model often wraps JSON in a code fence: hand back the inside.
export const unfence = (t) => String(t ?? '').replace(/^\s*```[a-z]*\s*\n?/i, '').replace(/\n?```\s*$/, '').trim();

const r64 = (v) => Math.max(256, Math.round(v / 64) * 64);
function sizeFor(rect, long) {
  const ratio = rect?.w > 0 && rect?.h > 0 ? rect.w / rect.h : 1;
  return ratio >= 1 ? { width: long, height: Math.min(long, r64(long / ratio)) } : { width: Math.min(long, r64(long * ratio)), height: long };
}

const fail = (why, kind = 'server') => new ProviderError(`AI Horde: ${why}`, { provider: ID, kind });
const isKudos = (e) => e instanceof ProviderError && /HTTP 403\b/.test(e.message) && /KudosUpfront|kudos/i.test(e.message);

// webp -> JPEG through a canvas, when the page has one; otherwise the blob as it is.
export async function canvasJpeg(blob) {
  try {
    if (typeof createImageBitmap !== 'function') return blob;
    const bmp = await createImageBitmap(blob);
    if (typeof OffscreenCanvas === 'function') {
      const c = new OffscreenCanvas(bmp.width, bmp.height);
      c.getContext('2d').drawImage(bmp, 0, 0);
      return await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
    }
    if (typeof document === 'undefined') return blob;
    const c = document.createElement('canvas');
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext('2d').drawImage(bmp, 0, 0);
    return (await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.92))) ?? blob;
  } catch {
    return blob;
  }
}

export function createHorde({ now = () => Date.now(), sleep = abortableSleep, toJpeg = canvasJpeg, pollMs = POLL_MS, timeoutMs = TIMEOUT_MS } = {}) {
  let tier = 0; // first size step that was accepted; later jobs start there
  let tail = Promise.resolve(); // one job at a time: anonymous users get a small share anyway
  let textTail = Promise.resolve();

  const call = (path, init, signal) => request(ID, `${BASE}${path}`, { headers: HORDE_HEADERS, ...init }, { signal });
  const cancel = (id) => fetch(`${BASE}/generate/status/${id}`, { method: 'DELETE', headers: HORDE_HEADERS, signal: AbortSignal.timeout(10000) }).catch(() => {});

  async function submit(prompt, rect, seed, signal, settings) {
    const preferred = hordeModels(genMore(settings).hordeModel); // the user's model first
    for (let t = tier; t < HORDE_TIERS.length; t++) {
      const { long, models } = HORDE_TIERS[t];
      const params = { ...sizeFor(rect, long), steps: STEPS, n: 1, sampler_name: 'k_euler_a', cfg_scale: 6 };
      if (seed != null) params.seed = String(seed);
      const body = { prompt: String(prompt), params, nsfw: false, censor_nsfw: true, ...(models ? { models: preferred } : {}) };
      try {
        const data = await readJson(await call('/generate/async', { method: 'POST', body: JSON.stringify(body) }, signal), ID);
        if (typeof data?.id !== 'string' || !data.id) throw fail('no job id');
        tier = t;
        return data.id;
      } catch (e) {
        if (!isKudos(e)) throw e;
        if (t < HORDE_TIERS.length - 1) await sleep(SUBMIT_GAP_MS, signal);
      }
    }
    throw fail('anonim navbat bu hajmni qabul qilmadi');
  }

  async function wait(id, signal, onStatus) {
    const start = now();
    for (;;) {
      if (now() - start >= timeoutMs) throw fail('6 daqiqa ichida tayyor bo\'lmadi (timeout)');
      await sleep(pollMs, signal);
      let st;
      try {
        st = await readJson(await call(`/generate/check/${id}`, { method: 'GET' }, signal), ID);
      } catch (e) {
        if (e instanceof ProviderError && e.kind === 'quota') { await sleep(Math.min(30, e.retryAfter ?? 5) * 1000, signal); continue; }
        throw e;
      }
      if (st?.faulted) throw fail('ish xato bilan tugadi');
      if (st?.is_possible === false) throw fail('bu ishni bajaradigan ishchi yo\'q');
      if (st?.done) return;
      onStatus?.(`AI Horde navbati: ${st?.queue_position ?? 0} (≈${st?.wait_time ?? 0} s)`);
    }
  }

  async function textJob(prompt, { json = false, signal, onStatus } = {}) {
    const body = {
      prompt: gemmaPrompt(prompt, json),
      params: { max_length: TEXT_MAX_LENGTH, max_context_length: TEXT_CONTEXT, temperature: 0.7, n: 1, stop_sequence: ['<end_of_turn>'] },
      models: HORDE_TEXT_MODELS,
    };
    const data = await readJson(await call('/generate/text/async', { method: 'POST', body: JSON.stringify(body) }, signal), ID);
    if (typeof data?.id !== 'string' || !data.id) throw fail('no job id');
    const id = data.id;
    let finished = false;
    try {
      const start = now();
      for (;;) {
        if (now() - start >= TEXT_TIMEOUT_MS) throw fail("matn 9 daqiqa ichida tayyor bo'lmadi (timeout)");
        await sleep(pollMs, signal);
        let st;
        try {
          st = await readJson(await call(`/generate/text/status/${id}`, { method: 'GET' }, signal), ID);
        } catch (e) {
          if (e instanceof ProviderError && e.kind === 'quota') { await sleep(Math.min(30, e.retryAfter ?? 5) * 1000, signal); continue; }
          throw e;
        }
        if (st?.faulted) throw fail('ish xato bilan tugadi');
        if (st?.is_possible === false) throw fail("bu ishni bajaradigan ishchi yo'q");
        if (st?.done) {
          finished = true;
          const text = unfence(st?.generations?.[0]?.text);
          if (!text) throw blocked(ID, 'no text in response');
          return text;
        }
        onStatus?.(`AI Horde (matn) navbati: ${st?.queue_position ?? 0} (≈${st?.wait_time ?? 0} s)`);
      }
    } finally {
      if (!finished) fetch(`${BASE}/generate/text/status/${id}`, { method: 'DELETE', headers: HORDE_HEADERS, signal: AbortSignal.timeout(10000) }).catch(() => {});
    }
  }

  async function job(prompt, { rect, seed, signal, onStatus, settings } = {}) {
    const id = await submit(prompt, rect, seed, signal, settings);
    let finished = false;
    try {
      await wait(id, signal, onStatus);
      finished = true;
      const st = await readJson(await call(`/generate/status/${id}`, { method: 'GET' }, signal), ID);
      const gen = st?.generations?.[0];
      if (!gen?.img) throw fail("rasm yo'q");
      if (gen.censored) throw blocked(ID, 'censored');
      const blob = /^https:\/\//.test(gen.img)
        ? await readImage(await request(ID, gen.img, { method: 'GET' }, { signal }), ID)
        : b64ToBlob(gen.img, 'image/webp');
      if (!blob.size) throw fail("bo'sh rasm");
      return await toJpeg(blob);
    } finally {
      if (!finished) await cancel(id);
    }
  }

  return {
    id: ID,
    name: 'AI Horde (bepul, navbat)',
    paid: false,
    isConfigured: () => true,
    // Slow (minutes) last-resort text; one text job at a time.
    generateText(prompt, opts = {}) {
      const run = textTail.then(() => textJob(prompt, opts));
      textTail = run.catch(() => {});
      return run;
    },
    // refs are ignored: no reference-image input here. onStatus(text): queue position for the UI.
    generateImage(prompt, opts = {}) {
      const run = tail.then(() => job(prompt, opts));
      tail = run.catch(() => {});
      return run;
    },
  };
}

export default createHorde();
