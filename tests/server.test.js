import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import server from '../js/ai/providers/server.js';
import { ProviderError } from '../js/ai/errors.js';
import { DEFAULT_PROXY_URL } from '../js/core/defaults.js';

const realFetch = globalThis.fetch;
let calls;
function mock(handler) {
  calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  };
}
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
const B64 = Buffer.from('PNGDATA').toString('base64');
const settings = {
  proxyUrl: 'https://proxy.example/',
  keys: { gemini: 'GKEY-123' },
  models: { gemini: { text: 'gt', image: 'gi' }, pollinations: { text: 'pt', image: 'pi' } },
};
const rect = { w: 400, h: 300 };
const geminiText = { candidates: [{ content: { parts: [{ text: 'hello' }] } }] };
const geminiImage = { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: B64 } }] } }] };

beforeEach(() => { calls = []; });
afterEach(() => { globalThis.fetch = realFetch; });

test('isConfigured follows proxyUrl; provider is free', () => {
  assert.equal(server.isConfigured({ proxyUrl: '' }), Boolean(DEFAULT_PROXY_URL));
  assert.equal(server.isConfigured({ proxyUrl: '  ' }), Boolean(DEFAULT_PROXY_URL));
  assert.equal(server.isConfigured({ proxyUrl: 'https://p.example' }), true);
  assert.equal(server.paid, false);
  assert.equal(server.id, 'server');
});

test('text: gemini route succeeds', async () => {
  mock(() => json(geminiText));
  assert.equal(await server.generateText('hi', { settings, json: true }), 'hello');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://proxy.example/gemini/generate');
  const sent = JSON.parse(calls[0].init.body);
  assert.equal(sent.model, 'gt');
  assert.equal(sent.body.contents[0].parts[0].text, 'hi');
  assert.equal(sent.body.generationConfig.responseMimeType, 'application/json');
});

const route = (url) => url.split('/').slice(-2).join('/');
const textRoutes = ({ gemini = json({ error: 'x' }, 429), cf = json({ error: 'quota' }, 429), poll = json({ choices: [{ message: { content: 'poll' } }] }) } = {}) =>
  (url) => (url.endsWith('/gemini/generate') ? gemini : url.endsWith('/cf/text') ? cf : poll);

test('text: gemini 429 falls back to the free Workers AI LLM route with messages, json and temperature', async () => {
  mock(textRoutes({ cf: json({ text: 'cf says' }) }));
  assert.equal(await server.generateText('hi', { settings, json: true, temperature: 0.7 }), 'cf says');
  assert.deepEqual(calls.map((c) => route(c.url)), ['gemini/generate', 'cf/text']);
  assert.deepEqual(JSON.parse(calls[1].init.body), { messages: [{ role: 'user', content: 'hi\n\nRespond with valid JSON only.' }], json: true, temperature: 0.7 });
});

for (const [why, res] of [['quota 429', () => json({ error: 'quota' }, 429)], ['unavailable 501', () => json({ error: 'unavailable' }, 501)], ['upstream 502', () => json({ error: 'upstream' }, 502)]]) {
  test(`text: Workers AI LLM ${why} falls through to the pollinations route`, async () => {
    mock(textRoutes({ cf: res() }));
    assert.equal(await server.generateText('hi', { settings }), 'poll');
    assert.deepEqual(calls.map((c) => route(c.url)), ['gemini/generate', 'cf/text', 'pollinations/text']);
  });
}

test('text: gemini and Workers AI out fall back to the pollinations route', async () => {
  mock(textRoutes());
  assert.equal(await server.generateText('hi', { settings }), 'poll');
  assert.deepEqual(calls.map((c) => c.url), ['https://proxy.example/gemini/generate', 'https://proxy.example/cf/text', 'https://proxy.example/pollinations/text']);
  const sent = JSON.parse(calls[2].init.body);
  assert.equal(sent.model, 'pt');
  assert.deepEqual(sent.messages, [{ role: 'user', content: 'hi' }]);
});

test('text: 503 no_key falls back to pollinations', async () => {
  mock(textRoutes({ gemini: json({ error: 'no_key' }, 503) }));
  assert.equal(await server.generateText('hi', { settings }), 'poll');
  assert.equal(calls.length, 3);
});

test('text: all routes failing throws the last error', async () => {
  mock((url) => (url.endsWith('/gemini/generate') ? json({ error: 'no_key' }, 503) : json({ error: 'upstream' }, 502)));
  await assert.rejects(server.generateText('hi', { settings }), (e) => e instanceof ProviderError && /502/.test(e.message));
  assert.equal(calls.length, 3);
});

test('text: blocked content does not fall back', async () => {
  mock(() => json({ error: 'SAFETY blocked' }, 400));
  await assert.rejects(server.generateText('hi', { settings }), (e) => e.kind === 'blocked');
  assert.equal(calls.length, 1);
});

test('image: gemini route succeeds with refs and aspectRatio', async () => {
  mock(() => json(geminiImage));
  const ref = new Blob(['ref'], { type: 'image/png' });
  const blob = await server.generateImage('draw', { settings, refs: [ref], rect });
  assert.equal(blob.type, 'image/png');
  const sent = JSON.parse(calls[0].init.body);
  assert.equal(sent.model, 'gi');
  assert.equal(sent.body.contents[0].parts.length, 2);
  assert.ok(sent.body.contents[0].parts[0].inlineData.data);
  assert.ok(sent.body.generationConfig.imageConfig.aspectRatio);
});

const jpeg = () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/jpeg' } });

test('image: gemini 429 falls back to the free Workers AI route with prompt and seed', async () => {
  mock((url) => (url.endsWith('/gemini/generate') ? json({ error: 'x' }, 429) : jpeg()));
  const blob = await server.generateImage('draw', { settings, rect, seed: 42 });
  assert.equal(blob.size, 3);
  assert.deepEqual(calls.map((c) => c.url), ['https://proxy.example/gemini/generate', 'https://proxy.example/cf/image']);
  const cf = JSON.parse(calls[1].init.body);
  assert.equal(cf.prompt, 'draw');
  assert.equal(cf.seed, 42);
  assert.ok(cf.width > 0 && cf.height > 0);
});

for (const [why, res] of [
  ['quota 429', () => json({ error: 'quota' }, 429)],
  ['unavailable 501', () => json({ error: 'unavailable' }, 501)],
  ['server 502', () => json({ error: 'upstream' }, 502)],
  ['402', () => json({ error: 'payment' }, 402)],
]) {
  test(`image: Workers AI ${why} falls through to Together, then (no Together key) to the pollinations route`, async () => {
    mock((url) => (url.endsWith('/gemini/generate') ? json({ error: 'x' }, 429) : url.endsWith('/cf/image') ? res() : url.endsWith('/together/image') ? json({ error: 'unavailable' }, 501) : jpeg()));
    const blob = await server.generateImage('draw', { settings, rect, seed: 42 });
    assert.equal(blob.size, 3);
    assert.deepEqual(calls.map((c) => route(c.url)), ['gemini/generate', 'cf/image', 'together/image', 'pollinations/image']);
  });
}

test('image: the worker rate limit on the Workers AI route is terminal', async () => {
  mock((url) => (url.endsWith('/gemini/generate') ? json({ error: 'x' }, 429) : json({ error: 'rate_limited' }, 429)));
  await assert.rejects(server.generateImage('draw', { settings, rect }), (e) => e.kind === 'quota');
  assert.equal(calls.length, 2);
});

test('image: pollinations 402 (spent balance, passed on as an upstream status) is quota', async () => {
  mock((url) => (url.endsWith('/pollinations/image') ? json({ error: 'upstream', status: 402, detail: 'Payment Required' }, 502) : json({ error: 'quota' }, 429)));
  await assert.rejects(server.generateImage('draw', { settings, rect }), (e) => e.kind === 'quota');
});

test('image: Together is tried right after Workers AI with prompt, size and seed', async () => {
  mock((url) => (url.endsWith('/together/image') ? jpeg() : json({ error: 'x' }, 429)));
  assert.equal((await server.generateImage('draw', { settings, rect, seed: 42 })).size, 3);
  assert.deepEqual(calls.map((c) => route(c.url)), ['gemini/generate', 'cf/image', 'together/image']);
  const sent = JSON.parse(calls[2].init.body);
  assert.equal(sent.prompt, 'draw');
  assert.equal(sent.seed, 42);
  assert.ok(sent.width > 0 && sent.width % 16 === 0 && sent.height % 16 === 0);
});

test('image: gemini, Workers AI and Together failing fall back to the pollinations route with size and seed', async () => {
  mock((url) => (url.endsWith('/pollinations/image') ? jpeg() : json({ error: 'x' }, 429)));
  const blob = await server.generateImage('draw', { settings, rect, seed: 42 });
  assert.equal(blob.size, 3);
  assert.equal(calls[3].url, 'https://proxy.example/pollinations/image');
  const sent = JSON.parse(calls[3].init.body);
  assert.equal(sent.prompt, 'draw');
  assert.equal(sent.seed, 42);
  assert.equal(sent.model, 'pi');
  assert.ok(sent.width > 0 && sent.height > 0);
});

test('image: all four routes failing throws', async () => {
  mock(() => json({ error: 'x' }, 502));
  await assert.rejects(server.generateImage('draw', { settings, rect }), ProviderError);
  assert.equal(calls.length, 4);
});

test('the app never sends an API key to the proxy', async () => {
  mock(textRoutes());
  await server.generateText('hi', { settings });
  assert.equal(calls.length, 3);
  for (const c of calls) {
    assert.ok(!JSON.stringify(c).includes('GKEY-123'));
    assert.deepEqual(Object.keys(c.init.headers).map((h) => h.toLowerCase()), ['content-type']);
  }
});

test('caller abort is rethrown without fallback', async () => {
  const ac = new AbortController();
  mock((url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new DOMException('x', 'AbortError')))));
  const p = server.generateText('hi', { settings, signal: ac.signal });
  ac.abort();
  await assert.rejects(p, (e) => e.name === 'AbortError');
  assert.equal(calls.length, 1);
});

test('worker rate_limited 429 is not followed by a pollinations fallback', async () => {
  mock(() => json({ error: 'rate_limited' }, 429));
  await assert.rejects(server.generateText('hi', { settings }), (e) => e.kind === 'quota');
  assert.equal(calls.length, 1);
  await assert.rejects(server.generateImage('d', { settings, rect }), (e) => e.kind === 'quota');
  assert.equal(calls.length, 2);
});

test('default pollinations models are vendor-prefixed and sent as-is in the JSON body', async () => {
  const { DEFAULTS } = await import('../js/core/defaults.js');
  assert.equal(DEFAULTS.models.pollinations.text, 'openai/gpt-5.4-nano');
  assert.equal(DEFAULTS.models.pollinations.image, 'black-forest-labs/flux.1-schnell');
  mock(textRoutes());
  await server.generateText('hi', { settings: { proxyUrl: 'https://proxy.example', models: {} } });
  assert.equal(JSON.parse(calls[2].init.body).model, 'openai/gpt-5.4-nano');
});

test('image: a 413 from the gemini route (ref too large) still falls back to the reference-free routes, with a warning', async () => {
  mock((url) => (url.endsWith('/gemini/generate')
    ? json({ error: 'too_large' }, 413)
    : new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/jpeg' } })));
  const warn = console.warn;
  const warned = [];
  console.warn = (...a) => warned.push(a.join(' '));
  try {
    const blob = await server.generateImage('draw', { settings, rect, refs: [new Blob(['r'], { type: 'image/png' })] });
    assert.equal(blob.size, 3);
  } finally { console.warn = warn; }
  assert.equal(calls[1].url, 'https://proxy.example/cf/image');
  assert.equal(warned.length, 1);
  assert.match(warned[0], /413|too large/i);
});

test('image: a non-image body from the pollinations route is a server error', async () => {
  mock((url) => (url.endsWith('/gemini/generate')
    ? json({ error: 'x' }, 503)
    : new Response('<html/>', { status: 200, headers: { 'content-type': 'text/html' } })));
  await assert.rejects(server.generateImage('draw', { settings, rect }), (e) => e instanceof ProviderError && e.kind === 'server');
});

test('server: /cf/image gets steps from the image quality setting', async () => {
  const { CF_STEPS } = await import('../js/ai/providers/server.js');
  assert.deepEqual(CF_STEPS, { fast: 4, balanced: 6, best: 8 });
});

test('image: a Workers AI NSFW false positive (422 blocked) is a refused prompt, never quota', async () => {
  // pollinations is tried next; when it is out of balance (402) the panel fails as blocked
  mock((url) => (url.endsWith('/gemini/generate') ? json({ error: 'x' }, 429)
    : url.endsWith('/cf/image') ? json({ error: 'blocked', detail: '8007: Input prompt contains NSFW content' }, 422)
      : json({ error: 'upstream', status: 402, detail: 'Payment Required' }, 502)));
  await assert.rejects(server.generateImage('draw', { settings, rect }), (e) => e.kind === 'blocked' && e.kind !== 'quota');
  assert.deepEqual(calls.map((c) => route(c.url)), ['gemini/generate', 'cf/image', 'together/image', 'pollinations/image']);
  // and a working pollinations route still draws the panel
  mock((url) => (url.endsWith('/cf/image') ? json({ error: 'blocked' }, 422) : url.endsWith('/pollinations/image') ? jpeg() : json({ error: 'x' }, 429)));
  assert.equal((await server.generateImage('draw', { settings, rect })).size, 3);
});

test('image: Together refusing (422 blocked) also moves on; a Together 429 is quota', async () => {
  mock((url) => (url.endsWith('/together/image') ? json({ error: 'blocked' }, 422) : url.endsWith('/pollinations/image') ? jpeg() : json({ error: 'x' }, 429)));
  assert.equal((await server.generateImage('draw', { settings, rect })).size, 3);
  mock((url) => (url.endsWith('/pollinations/image') ? json({ error: 'upstream', status: 402 }, 502) : json({ error: 'quota' }, 429)));
  await assert.rejects(server.generateImage('draw', { settings, rect }), (e) => e.kind === 'quota');
  assert.equal(calls.length, 4);
});

test('text: an empty Workers AI answer is not accepted, the next route is tried', async () => {
  mock(textRoutes({ cf: json({ text: '' }) }));
  assert.equal(await server.generateText('hi', { settings }), 'poll');
});

test('server: a spent Pollinations balance returned as a 200 reply is quota, never script text', async () => {
  const { SPENT } = await import('../js/ai/providers/server.js');
  assert.ok(SPENT.test('This key only spends Quest balance. This request needs about $0.0154 available. [Complete a Quest](<https://enter.pollinations.ai/quests?ref=x>)'));
  assert.ok(!SPENT.test('Bir kuni Ali tomda yashirin eshik topdi.'));
});
