import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import puter, { loadPuter, PUTER_SCRIPT, puterError, resetPuterLoader } from '../js/ai/providers/puter.js';
import { createChain } from '../js/ai/chain.js';
import { ProviderError } from '../js/ai/errors.js';
import { mergeSettings } from '../js/store/settings.js';

// A tiny fake document: records appended <script> tags and fires their onload.
function fakeDocument({ define = true } = {}) {
  const added = [];
  return {
    added,
    createElement: (tag) => ({ tagName: tag.toUpperCase() }),
    head: { append(s) { added.push(s); queueMicrotask(() => { if (define) globalThis.puter = fakePuter(); s.onload?.(); }); } },
  };
}
function fakePuter({ image, chat, signedIn = true } = {}) {
  return {
    auth: { isSignedIn: () => signedIn, signIn: async () => ({}), signOut: async () => {} },
    ai: {
      txt2img: image ?? (async () => ({ src: 'data:image/png;base64,UE5H' })),
      chat: chat ?? (async () => ({ message: { content: 'salom' } })),
    },
  };
}
afterEach(() => { delete globalThis.puter; delete globalThis.document; resetPuterLoader(); });

const on = mergeSettings({ puter: { enabled: true, consent: true } });

test('lazy loader: one <script src=js.puter.com/v2/> on first use only, never at import', async () => {
  globalThis.document = fakeDocument();
  assert.equal(globalThis.document.added.length, 0); // importing the module added nothing
  const [a, b] = await Promise.all([loadPuter(), loadPuter()]);
  await loadPuter();
  assert.equal(a, b);
  assert.equal(globalThis.document.added.length, 1);
  assert.equal(globalThis.document.added[0].src, PUTER_SCRIPT);
  assert.equal(PUTER_SCRIPT, 'https://js.puter.com/v2/');
});

test('settings: Puter on by default without consent; consent and switch are kept', () => {
  assert.deepEqual(mergeSettings({}).puter, { enabled: true, consent: false });
  assert.deepEqual(mergeSettings({ puter: { enabled: false, consent: 'yes' } }).puter, { enabled: false, consent: false });
  assert.equal(puter.isConfigured(mergeSettings({})), true);
  assert.equal(puter.isConfigured(mergeSettings({ puter: { enabled: false } })), false);
  assert.equal(puter.needsConsent(mergeSettings({})), true);
  assert.equal(puter.needsConsent(on), false);
});

test('image: txt2img with FLUX schnell, the prompt only (no keys or proxy URLs), result as a Blob', async () => {
  let seen;
  globalThis.document = fakeDocument({ define: false });
  globalThis.puter = fakePuter({ image: async (...a) => { seen = a; return { src: 'data:image/png;base64,UE5H' }; } });
  const blob = await puter.generateImage('a cat', { settings: { ...on, keys: { gemini: 'SECRET' }, proxyUrl: 'https://proxy.example' }, rect: { w: 10, h: 10 } });
  assert.ok(blob instanceof Blob);
  assert.equal(blob.type, 'image/png');
  assert.equal(seen[0], 'a cat');
  assert.deepEqual(seen[1], { model: 'black-forest-labs/flux-schnell' });
  assert.ok(!JSON.stringify(seen).includes('SECRET') && !JSON.stringify(seen).includes('proxy.example'));
  assert.equal(globalThis.document.added.length, 0); // already loaded: no second tag
});

test('text fallback: puter.ai.chat content', async () => {
  globalThis.puter = fakePuter();
  assert.equal(await puter.generateText('hi', { settings: on }), 'salom');
});

test('error mapping: sign-in cancelled -> auth, quota/funds -> quota, other -> server', () => {
  assert.equal(puterError({ error: 'auth_window_closed', msg: 'closed' }).kind, 'auth');
  assert.equal(puterError({ error: 'popup_blocked' }).kind, 'auth');
  assert.equal(puterError({ error: { code: 'insufficient_funds', message: 'Not enough credits' } }).kind, 'quota');
  assert.equal(puterError(new Error('usage limit exceeded')).kind, 'quota');
  assert.equal(puterError(new Error('boom')).kind, 'server');
  const e = puterError({ error: 'x', msg: 'm' });
  assert.ok(e instanceof ProviderError);
  assert.equal(e.provider, 'puter');
});

test('image: a Puter failure and a signed-out user become provider errors', async () => {
  globalThis.puter = fakePuter({ image: async () => { throw { error: { code: 'insufficient_funds' } }; } });
  await assert.rejects(puter.generateImage('x', { settings: on }), (e) => e.kind === 'quota');
  globalThis.puter = fakePuter({ signedIn: false });
  await assert.rejects(puter.generateImage('x', { settings: on }), (e) => e.kind === 'auth');
});

// ---- chain: order and consent
const fake = (id, extra = {}) => ({ id, name: id, paid: false, isConfigured: () => true, ...extra });
const failing = (id, extra) => fake(id, { ...extra, run: async () => { throw new ProviderError('x', { provider: id, kind: 'server' }); } });

test('chain order: server, gemini, openai, then puter, then pollinations last', async () => {
  const seen = [];
  const all = ['pollinations', 'puter', 'openai', 'gemini', 'server'].map((id) => failing(id, { needsConsent: () => false }));
  const chain = createChain({ providers: all, order: ['server', 'gemini', 'openai'], settings: {}, sleep: async () => {} });
  await assert.rejects(chain.run('image', async (p) => { seen.push(p.id); return p.run(); }));
  assert.deepEqual(seen, ['server', 'gemini', 'openai', 'puter', 'pollinations']);
});

test('chain: Puter is skipped without consent, asked once, and used after a yes', async () => {
  const p = failing('puter', { needsConsent: () => true });
  const seen = [];
  let asked = 0;
  const quotaServer = fake('server', { run: async () => { throw new ProviderError('q', { provider: 'server', kind: 'quota', retryAfter: 0 }); } });
  const no = createChain({ providers: [quotaServer, p, failing('pollinations')], order: ['server'], settings: {}, sleep: async () => {}, confirmConsent: async () => { asked++; return false; } });
  await assert.rejects(no.run('image', async (x) => { seen.push(x.id); return x.run(); }));
  await assert.rejects(no.run('image', async (x) => { seen.push(x.id); return x.run(); }));
  assert.deepEqual(seen, ['server', 'server', 'pollinations']); // quota retried once; Puter never ran; the second run finds everything spent
  assert.equal(asked, 1);
  const none = createChain({ providers: [p], order: [], settings: {}, sleep: async () => {} }); // no consent UI at all
  await assert.rejects(none.run('image', async () => 'never'));
  const yes = createChain({ providers: [p], order: [], settings: {}, sleep: async () => {}, confirmConsent: async () => true });
  await assert.rejects(yes.run('image', async (x) => x.run()), (e) => e.provider === 'puter');
});

test('chain: a refused prompt (blocked) never opens the Puter consent dialog', async () => {
  let asked = 0;
  const blockedServer = fake('server', { run: async () => { throw new ProviderError('nsfw', { provider: 'server', kind: 'blocked' }); } });
  const chain = createChain({ providers: [blockedServer, failing('puter', { needsConsent: () => true })], order: ['server'], settings: {}, sleep: async () => {}, confirmConsent: async () => { asked++; return true; } });
  await assert.rejects(chain.run('image', async (x) => x.run()), (e) => e.kind === 'blocked');
  assert.equal(asked, 0);
});
