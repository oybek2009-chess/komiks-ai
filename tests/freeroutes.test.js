import test from 'node:test';
import assert from 'node:assert/strict';
import { ProviderError } from '../js/ai/errors.js';
import { createChain } from '../js/ai/chain.js';
import { DEFAULTS } from '../js/core/defaults.js';
import { mergeSettings, normalizeOrder } from '../js/store/settings.js';
import { PROVIDERS } from '../js/ai/providers/index.js';
import { PROVIDER_LABELS, PROVIDER_NOTES, switchMessage } from '../js/ai/routes.js';

const CHAIN = ['server', 'gemini', 'openai', 'pollinationsFree', 'horde', 'puter', 'pollinations'];
const fake = (id, kind, extra = {}) => ({
  id, name: id, paid: false, isConfigured: () => true, ...extra,
  run: async () => { if (kind) throw new ProviderError(`${id} ${kind}`, { provider: id, kind, retryAfter: 0 }); return id; },
});
const all = (kinds, extra = {}) => CHAIN.map((id) => fake(id, id in kinds ? kinds[id] : 'quota', { ...(id === 'puter' ? { needsConsent: () => true } : {}), ...(extra[id] ?? {}) }));
function run(providers, settings = {}) {
  const seen = [];
  let asked = 0;
  const chain = createChain({ providers, order: DEFAULTS.order, settings, sleep: async () => {}, confirmConsent: async () => { asked++; return true; } });
  const p = chain.run('image', async (x) => { seen.push(x.id); return x.run(); });
  return { p, seen, asked: () => asked };
}

test('defaults: server, gemini, openai, pollinationsFree, horde, (puter), pollinations', async () => {
  assert.deepEqual(DEFAULTS.order, ['server', 'gemini', 'openai', 'pollinationsFree', 'horde', 'pollinations']);
  const { p, seen } = run(all({ pollinations: null }));
  assert.equal((await p).provider, 'pollinations');
  assert.deepEqual([...new Set(seen)], CHAIN);
});

test('registry and settings know the new providers, on by default, with Uzbek names and limit notes', () => {
  assert.equal(PROVIDERS.pollinationsFree.id, 'pollinationsFree');
  assert.equal(PROVIDERS.horde.id, 'horde');
  for (const id of ['pollinationsFree', 'horde']) {
    assert.equal(PROVIDERS[id].paid, false);
    assert.equal(PROVIDERS[id].isConfigured({}), true);
  }
  assert.deepEqual(mergeSettings({}).disabledProviders, []);
  assert.deepEqual(mergeSettings({ disabledProviders: ['horde', 'x'] }).disabledProviders, ['horde']);
  assert.equal(`${PROVIDER_LABELS.pollinationsFree} — ${PROVIDER_NOTES.pollinationsFree}`, 'Pollinations (bepul, kalitsiz) — 15 soniyada 1 rasm, kichik belgi bilan');
  assert.equal(`${PROVIDER_LABELS.horde} — ${PROVIDER_NOTES.horde}`, 'AI Horde (bepul, navbat) — sekin, cheksiz');
});

test('migration: an old saved order gets the new ids inserted before puter (before the pinned Pollinations)', () => {
  assert.deepEqual(normalizeOrder(['server', 'gemini', 'openai', 'pollinations']), DEFAULTS.order);
  assert.deepEqual(normalizeOrder(['openai', 'server', 'gemini', 'pollinations']), ['openai', 'server', 'gemini', 'pollinationsFree', 'horde', 'pollinations']);
  assert.deepEqual(normalizeOrder(['horde', 'server', 'pollinationsFree']), ['horde', 'server', 'pollinationsFree', 'gemini', 'openai', 'pollinations']);
  assert.deepEqual(mergeSettings({ order: ['server', 'gemini', 'openai', 'pollinations'] }).order, DEFAULTS.order);
});

test('Puter consent opens only when every free route before it failed with quota', async () => {
  const r = run(all({ pollinations: null }));
  await r.p;
  assert.equal(r.asked(), 1);
  assert.ok(r.seen.includes('puter'));
});

for (const [who, kind] of [['server', 'server'], ['server', 'blocked'], ['pollinationsFree', 'network'], ['horde', 'server'], ['horde', 'timeout'], ['pollinationsFree', 'badrequest']]) {
  test(`Puter consent never opens after a ${kind} failure of ${who}`, async () => {
    const r = run(all({ [who]: kind, pollinations: null }));
    assert.equal((await r.p).provider, 'pollinations');
    assert.equal(r.asked(), 0);
    assert.ok(!r.seen.includes('puter'));
  });
}

test('routes that are switched off, unconfigured or paid do not hold Puter back', async () => {
  const r = run(all({ gemini: 'auth', openai: 'auth', horde: 'server', pollinations: null }, {
    gemini: { paid: true }, openai: { isConfigured: () => false },
  }), { disabledProviders: ['horde'] });
  await r.p;
  assert.equal(r.asked(), 1);
});

test('a provider that already waited and retried (retried=true) is not retried again by the chain', async () => {
  const sleeps = [];
  const p = { id: 'pollinationsFree', name: 'p', paid: false, isConfigured: () => true };
  const chain = createChain({ providers: [p], order: ['pollinationsFree'], settings: {}, sleep: async (ms) => sleeps.push(ms) });
  let n = 0;
  const e = new ProviderError('q', { provider: 'pollinationsFree', kind: 'quota', retryAfter: 9 });
  e.retried = true;
  await assert.rejects(chain.run('image', async () => { n++; throw e; }), (x) => x.kind === 'quota');
  assert.equal(n, 1);
  assert.deepEqual(sleeps, []);
});

test('switch message: a slower free route gets the "(sekinroq)" toast', () => {
  const q = new ProviderError('x', { kind: 'quota' });
  assert.equal(switchMessage('server', 'pollinationsFree', q), 'Cloudflare limiti tugadi — Pollinations orqali davom etyapti (sekinroq)');
  assert.equal(switchMessage('pollinationsFree', 'horde', q), 'Pollinations limiti tugadi — AI Horde orqali davom etyapti (sekinroq)');
  assert.equal(switchMessage('server', 'horde', new ProviderError('x', { kind: 'server' })), 'Cloudflare ishlamadi — AI Horde orqali davom etyapti (sekinroq)');
  assert.equal(switchMessage('gemini', 'openai', q), 'Gemini ishlamadi, OpenAI ishlatilmoqda');
});

test('a provider without the capability (AI Horde has no text) is skipped and does not hold Puter back', async () => {
  const ps = all({ pollinations: null });
  const horde = ps.find((p) => p.id === 'horde');
  horde.generateImage = async () => 'img';
  const withText = ps.filter((p) => p.id !== 'horde');
  for (const p of withText) p.generateText = () => p.run();
  let asked = 0;
  const seen = [];
  const chain = createChain({ providers: ps, order: DEFAULTS.order, settings: {}, sleep: async () => {}, confirmConsent: async () => { asked++; return true; } });
  const r = await chain.run('text', (p) => { seen.push(p.id); return p.generateText(); });
  assert.equal(r.provider, 'pollinations');
  assert.ok(!seen.includes('horde'));
  assert.equal(asked, 1);
  assert.equal(chain.exhausted.has('horde'), false);
});
