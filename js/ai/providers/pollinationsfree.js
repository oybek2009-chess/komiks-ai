// Pollinations without a key, straight from the browser (CORS *): about 1 image per 15 s and
// 1 text reply per 45 s per network. Calls are spaced in the browser (16 s / 46 s, shared across
// tabs through localStorage); a 429 or "Free limit reached" is waited out once, then it is quota.
// The small "pollinations.ai" mark the anonymous images carry is left as it is.
import { imageSizeFor } from '../../core/layout.js';
import { ProviderError } from '../errors.js';
import { request, blocked, readJson, readImage } from './http.js';
import { createSpacer, abortableSleep } from './spacing.js';

const ID = 'pollinationsFree';
const IMAGE_URL = 'https://image.pollinations.ai/prompt/';
const TEXT_URL = 'https://text.pollinations.ai/openai';
export const IMAGE_GAP_MS = 16000;
export const TEXT_GAP_MS = 46000;
const MAX_WAIT_S = 120; // a longer reported wait is quota at once
const MAX_URL = 6000;
const LONG = 1024;

const r16 = (v) => Math.max(256, Math.min(LONG, Math.floor(v / 16) * 16));

// Seconds a text reply's "Free limit reached … Please wait N seconds" asks for; null when the
// message is not about the free limit.
export function freeLimitSeconds(text) {
  const s = String(text ?? '');
  if (!/free limit reached/i.test(s)) return null;
  const m = s.match(/wait\s+(\d+(?:\.\d+)?)\s*s/i);
  return m ? Math.ceil(Number(m[1])) : TEXT_GAP_MS / 1000;
}

function quota(err, secs) {
  const e = new ProviderError(`Pollinations bepul limiti: ${secs} soniya kutish kerak`, { provider: ID, kind: 'quota', retryAfter: secs });
  e.retried = true; // already waited once here: the chain moves on instead of waiting again
  e.cause = err;
  return e;
}

export function createPollinationsFree({ storage = globalThis.localStorage, now = () => Date.now(), sleep = abortableSleep } = {}) {
  const imageSlots = createSpacer({ key: 'komiks-ai:pollinationsFree:image', gapMs: IMAGE_GAP_MS, storage, now });
  const textSlots = createSpacer({ key: 'komiks-ai:pollinationsFree:text', gapMs: TEXT_GAP_MS, storage, now });

  // Runs call() in its slot; limitSecs(err) -> seconds to wait for a rate-limit error, else null.
  async function spaced(slots, signal, call, limitSecs) {
    let minWait = 0;
    for (let attempt = 0; ; attempt++) {
      const wait = slots.reserve(minWait);
      const slot = slots.last();
      try {
        if (wait > 0) await sleep(wait, signal);
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      } catch (e) {
        slots.release(slot);
        throw e;
      }
      try {
        return await call();
      } catch (err) {
        const secs = err instanceof ProviderError ? limitSecs(err) : null;
        if (secs == null) throw err;
        if (attempt >= 1 || secs > MAX_WAIT_S) throw quota(err, secs);
        minWait = secs * 1000;
      }
    }
  }

  return {
    id: ID,
    name: 'Pollinations (bepul, kalitsiz)',
    paid: false,
    isConfigured: () => true,

    async generateText(prompt, { json = false, signal } = {}) {
      const body = { model: 'openai', messages: [{ role: 'user', content: json ? `${prompt}\n\nRespond with valid JSON only.` : String(prompt) }] };
      return spaced(textSlots, signal, async () => {
        const res = await request(ID, TEXT_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, { signal });
        const data = await readJson(res, ID);
        const text = data?.choices?.[0]?.message?.content;
        if (typeof text !== 'string' || !text.trim()) throw blocked(ID, 'no text in response');
        return text;
      }, (err) => (err.kind === 'quota' ? err.retryAfter ?? TEXT_GAP_MS / 1000 : err.kind === 'badrequest' ? freeLimitSeconds(err.message) : null));
    },

    // refs are ignored: no reference-image input here.
    async generateImage(prompt, { rect = { w: 1, h: 1 }, seed, signal } = {}) {
      const { width, height } = imageSizeFor(rect, 'pollinations');
      const q = new URLSearchParams({ width: r16(width), height: r16(height), model: 'flux' });
      if (seed != null) q.set('seed', String(seed));
      let text = String(prompt);
      while (text.length > 200 && IMAGE_URL.length + encodeURIComponent(text).length > MAX_URL) text = text.slice(0, Math.floor(text.length * 0.9));
      const url = `${IMAGE_URL}${encodeURIComponent(text)}?${q}`;
      return spaced(imageSlots, signal, async () => {
        const blob = await readImage(await request(ID, url, { method: 'GET' }, { signal }), ID);
        if (!blob.size) throw blocked(ID, 'empty image');
        return blob;
      }, (err) => (err.kind === 'quota' ? err.retryAfter ?? IMAGE_GAP_MS / 1000 : null));
    },
  };
}

export default createPollinationsFree();
