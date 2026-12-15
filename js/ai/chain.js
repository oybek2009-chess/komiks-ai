import { ProviderError } from './errors.js';
import { setRequestTimeout, TIMEOUT_MS } from './providers/http.js';

const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));
// A provider without generateText (AI Horde) is skipped for text; one with neither method (test
// fakes) takes every capability.
const METHOD = { text: 'generateText', image: 'generateImage' };
const can = (p, capability) => !METHOD[capability] || !('generateText' in p || 'generateImage' in p) || typeof p[METHOD[capability]] === 'function';

// The user-pays and anonymous routes always come last, in this order.
const TAIL = ['puter', 'pollinations'];

// confirmConsent(p): asked once per chain for a provider whose needsConsent(settings) is true
// (Puter); without it such a provider is skipped. settings.disabledProviders: ids the user
// switched off (never tried); settings.comic.gen.timeout: request timeout in seconds.
export function createChain({ providers, order, settings, confirmPaid, confirmConsent = async () => false, onSwitch = () => {}, sleep = realSleep }) {
  const off = new Set(Array.isArray(settings?.disabledProviders) ? settings.disabledProviders : []);
  const byId = new Map(providers.filter((p) => !off.has(p.id)).map((p) => [p.id, p]));
  const secs = settings?.comic?.gen?.timeout;
  setRequestTimeout(Number.isFinite(secs) ? secs * 1000 : TIMEOUT_MS);
  const ids = order.filter((id) => !TAIL.includes(id) && byId.has(id));
  for (const id of TAIL) if (byId.has(id)) ids.push(id);
  const exhausted = new Set();
  const failKind = new Map(); // id -> kind of its latest failure
  const confirmed = new Map();
  let lastError = null;

  async function usable(p, capability) {
    if (exhausted.has(p.id) || !p.isConfigured(settings)) return false;
    if (p.needsConsent?.(settings)) {
      if (!confirmed.has(p.id)) {
        // Puter is offered only once every free route before it ran out of quota: a refused prompt,
        // a server error or a timeout is not a used-up free limit
        if (!freeRoutesSpent(p.id, capability)) return false;
        confirmed.set(p.id, Promise.resolve().then(() => confirmConsent(p)).then((v) => !!v, () => false));
      }
      if (!(await confirmed.get(p.id))) { exhausted.add(p.id); return false; }
    }
    if (p.paid) {
      if (!confirmed.has(p.id)) {
        confirmed.set(p.id, Promise.resolve().then(() => confirmPaid(p)).then((v) => !!v, () => false));
      }
      if (!(await confirmed.get(p.id))) { exhausted.add(p.id); return false; }
    }
    return true;
  }

  // Every configured free provider ahead of id (that can do this capability) last failed with
  // quota; paid ones don't count.
  function freeRoutesSpent(id, capability) {
    return ids.slice(0, ids.indexOf(id)).every((x) => {
      const q = byId.get(x);
      return q.paid || !can(q, capability) || !q.isConfigured(settings) || failKind.get(x) === 'quota';
    });
  }

  async function run(capability, fn) {
    let last = null;
    let prev = null;
    for (const id of ids) {
      const p = byId.get(id);
      if (!can(p, capability) || !(await usable(p, capability))) continue;
      if (prev && last) onSwitch(prev, id, last);
      prev = id;
      let attempt = 0;
      for (;;) {
        try {
          return { value: await fn(p), provider: id };
        } catch (e) {
          if (!(e instanceof ProviderError)) throw e;
          last = e;
          lastError = e;
          failKind.set(id, e.kind);
          // retried: the provider already waited out its rate limit once itself
          if (e.kind === 'quota' && attempt === 0 && !e.retried) {
            attempt++;
            await sleep(Math.min(e.retryAfter ?? 5, 20) * 1000);
            if (exhausted.has(id)) break;
            continue;
          }
          // a refused prompt or an oversized request says nothing about the provider itself
          if (!['blocked', 'badrequest', 'toolarge'].includes(e.kind)) exhausted.add(id);
          break;
        }
      }
    }
    const src = last ?? lastError;
    // every free route out of quota: say so plainly
    const out = new ProviderError(src?.kind === 'quota' ? 'Bepul limit tugadi' : 'Hech bir xizmat ishlamadi', { provider: src?.provider ?? '', kind: src?.kind ?? 'server', retryAfter: src?.retryAfter ?? null });
    if (src) out.cause = src;
    throw out;
  }

  // True once no configured provider is left to try (blocked/badrequest never exhaust one).
  const allExhausted = () => ids.every((id) => exhausted.has(id) || !byId.get(id).isConfigured(settings));

  return { run, exhausted, allExhausted };
}
