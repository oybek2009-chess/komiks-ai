// Daily usage meter: successful images and texts per provider per UTC day (localStorage).
// Workers AI's free allocation resets at 00:00 UTC (05:00 Tashkent), so the count does too.
import { obj } from '../core/norm.js';
import { cfDailyImages } from '../core/moreopts.js';

export const USAGE_KEY = 'komiks-ai:usage';
const CAPS = ['image', 'text'];
const ID = /^[a-zA-Z]{1,30}$/;

export const utcDay = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

const store = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };

// Today's counts { day, image: { id: n }, text: { id: n } }; another day's counts read as empty.
export function readUsage({ storage = store(), now = Date.now() } = {}) {
  const day = utcDay(now);
  let raw = null;
  try { raw = JSON.parse(storage?.getItem(USAGE_KEY) ?? 'null'); } catch { /* corrupt */ }
  const r = obj(raw);
  const out = { day, image: {}, text: {} };
  if (r.day !== day) return out;
  for (const cap of CAPS) {
    for (const [id, n] of Object.entries(obj(r[cap]))) if (ID.test(id) && Number.isInteger(n) && n > 0) out[cap][id] = n;
  }
  return out;
}

// One success of provider for capability ('image' | 'text'); never throws.
export function recordUsage(provider, capability, { storage = store(), now = Date.now() } = {}) {
  if (!storage || !CAPS.includes(capability) || !ID.test(String(provider))) return;
  try {
    const u = readUsage({ storage, now });
    u[capability][provider] = (u[capability][provider] ?? 0) + 1;
    storage.setItem(USAGE_KEY, JSON.stringify(u));
  } catch { /* storage full or unavailable: the meter is only a hint */ }
}

const NAMES = { server: 'Cloudflare', pollinationsFree: 'Pollinations', horde: 'AI Horde', gemini: 'Gemini', openai: 'OpenAI', puter: 'Puter', pollinations: 'Pollinations (token)' };
const ORDER = ['server', 'pollinationsFree', 'horde', 'gemini', 'openai', 'puter', 'pollinations'];

// The meter: text line, Cloudflare share of the free daily images (0..1) for the progress bar.
// "Bugun: Cloudflare ≈ 37 / ~130 rasm · Pollinations 12 · AI Horde 3" (+ " · matn: ..." when any).
export function usageSummary(usage, { model, steps } = {}) {
  const u = { image: obj(usage?.image), text: obj(usage?.text) };
  const cap = cfDailyImages(model, steps);
  const cf = u.image.server ?? 0;
  const parts = [`Cloudflare ≈ ${cf} / ~${cap} rasm`];
  const ids = [...ORDER, ...Object.keys(u.image).filter((id) => !ORDER.includes(id))];
  for (const id of ids) if (id !== 'server' && u.image[id]) parts.push(`${NAMES[id] ?? id} ${u.image[id]}`);
  const texts = Object.entries(u.text).filter(([, n]) => n > 0).map(([id, n]) => `${NAMES[id] ?? id} ${n}`);
  const text = `Bugun: ${parts.join(' · ')}${texts.length ? ` · matn: ${texts.join(', ')}` : ''}`;
  return { text, share: Math.min(1, cf / cap), cf, cap };
}
