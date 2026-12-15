import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createPollinationsFree, IMAGE_GAP_MS, TEXT_GAP_MS, freeLimitSeconds } from '../js/ai/providers/pollinationsfree.js';
import { createSpacer } from '../js/ai/providers/spacing.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
let calls;
function mock(handler) {
  calls = [];
  globalThis.fetch = async (url, init = {}) => { calls.push({ url: String(url), init }); return handler(String(url), init, calls.length); };
}
const jpeg = () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 1]), { status: 200, headers: { 'content-type': 'image/jpeg' } });
const chat = (text) => new Response(text, { status: 200, headers: { 'content-type': 'text/plain' } });
function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
}
function clock(start = 1_000_000) {
  const c = { t: start, sleeps: [] };
  c.now = () => c.t;
  c.sleep = async (ms, signal) => { if (signal?.aborted) throw new DOMException('Aborted', 'AbortError'); c.sleeps.push(ms); c.t += ms; };
  return c;
}
const make = (c, storage = memStorage()) => ({ p: createPollinationsFree({ storage, now: c.now, sleep: c.sleep }), storage });
const rect = { w: 800, h: 600 };

test('spacing: gaps are 16 s for images and 46 s for text', () => {
  assert.equal(IMAGE_GAP_MS, 16000);
  assert.equal(TEXT_GAP_MS, 46000);
});

test('spacer: first call is immediate, the next waits the rest of the gap, calls keep their order', () => {
  const c = clock();
  const s = createSpacer({ key: 'k', gapMs: 16000, storage: memStorage(), now: c.now });
  assert.equal(s.reserve(), 0);
  c.t += 4000;
  assert.equal(s.reserve(), 12000);
  assert.equal(s.reserve(), 28000);
});

test('spacer: the last-call time is shared through storage (other tabs, reloads)', () => {
  const c = clock();
  const storage = memStorage();
  createSpacer({ key: 'k', gapMs: 16000, storage, now: c.now }).reserve();
  c.t += 1000;
  assert.equal(createSpacer({ key: 'k', gapMs: 16000, storage, now: c.now }).reserve(), 15000);
  // a bogus far-future value (clock change) does not block for hours
  storage.setItem('k', String(c.t + 10 * 3600 * 1000));
  assert.equal(createSpacer({ key: 'k', gapMs: 16000, storage, now: c.now }).reserve(), 0);
});

test('image: anonymous GET with encoded prompt, size from rect (long side 1024, multiples of 16), flux, seed; watermark kept', async () => {
  const c = clock();
  const { p } = make(c);
  mock(() => jpeg());
  const blob = await p.generateImage('a fox & a "cat"?', { rect, seed: 7 });
  assert.equal(blob.type, 'image/jpeg');
  const u = new URL(calls[0].url);
  assert.equal(u.origin, 'https://image.pollinations.ai');
  assert.equal(u.pathname, `/prompt/${encodeURIComponent('a fox & a "cat"?')}`);
  assert.equal(u.searchParams.get('width'), '1024');
  assert.equal(u.searchParams.get('height'), '768');
  assert.equal(u.searchParams.get('model'), 'flux');
  assert.equal(u.searchParams.get('seed'), '7');
  assert.equal(u.searchParams.has('nologo'), false);
  assert.equal(calls[0].init.headers, undefined);
  const odd = await (async () => { mock(() => jpeg()); await p.generateImage('x', { rect: { w: 333, h: 1000 } }); return new URL(calls[0].url); })();
  assert.equal(Number(odd.searchParams.get('width')) % 16, 0);
  assert.equal(odd.searchParams.get('height'), '1024');
});

test('image: two calls are spaced 16 s apart, also across provider instances sharing storage', async () => {
  const c = clock();
  const storage = memStorage();
  mock(() => jpeg());
  await make(c, storage).p.generateImage('a', { rect });
  c.t += 6000;
  await make(c, storage).p.generateImage('b', { rect });
  assert.deepEqual(c.sleeps, [10000]);
});

test('image: concurrent calls queue in order', async () => {
  const c = clock();
  c.sleep = async (ms) => { c.sleeps.push(ms); }; // time stands still while they queue
  const { p } = make(c);
  mock(() => jpeg());
  await Promise.all([p.generateImage('one', { rect }), p.generateImage('two', { rect }), p.generateImage('three', { rect })]);
  assert.deepEqual(calls.map((x) => decodeURIComponent(new URL(x.url).pathname.split('/').pop())), ['one', 'two', 'three']);
  assert.deepEqual(c.sleeps.slice().sort((a, b) => a - b), [16000, 32000]);
});

test('image: 429 waits Retry-After once and retries; a second 429 is quota marked as already retried', async () => {
  const c = clock();
  const { p } = make(c);
  mock((u, i, n) => (n === 1 ? new Response('slow down', { status: 429, headers: { 'retry-after': '20' } }) : jpeg()));
  assert.equal((await p.generateImage('a', { rect })).type, 'image/jpeg');
  assert.equal(calls.length, 2);
  assert.ok(c.sleeps.includes(20000) || c.sleeps.some((ms) => ms >= 20000));
  const c2 = clock();
  const { p: p2 } = make(c2);
  mock(() => new Response('slow', { status: 429, headers: { 'retry-after': '5' } }));
  await assert.rejects(p2.generateImage('a', { rect }), (e) => e.kind === 'quota' && e.retried === true && e.provider === 'pollinationsFree');
  assert.equal(calls.length, 2);
});

test('image: a very long Retry-After is quota at once, without waiting', async () => {
  const c = clock();
  const { p } = make(c);
  mock(() => new Response('x', { status: 429, headers: { 'retry-after': '3600' } }));
  await assert.rejects(p.generateImage('a', { rect }), (e) => e.kind === 'quota');
  assert.equal(calls.length, 1);
  assert.deepEqual(c.sleeps, []);
});

test('text: "Free limit reached" seconds are parsed', () => {
  assert.equal(freeLimitSeconds('Free limit reached: 1 request every 45s. Please wait 31 seconds.'), 31);
  assert.equal(freeLimitSeconds('pollinationsFree: HTTP 400 Free limit reached … Please wait 12.5 seconds'), 13);
  assert.equal(freeLimitSeconds('Free limit reached'), 46);
  assert.equal(freeLimitSeconds('Bad request: messages'), null);
});

test('text: GET /<prompt> answers plain text; json adds the JSON instruction and ?json=true; spaced 46 s', async () => {
  const c = clock();
  const { p } = make(c);
  mock(() => chat('{"a":1}'));
  assert.equal(await p.generateText('hi', { json: true }), '{"a":1}');
  assert.equal(calls[0].url, 'https://text.pollinations.ai/' + encodeURIComponent('hi\n\nRespond with valid JSON only.') + '?json=true');
  assert.equal(calls[0].init.method, 'GET');
  c.t += 1000;
  await p.generateText('again');
  assert.deepEqual(c.sleeps, [45000]);
});

test('text: a 400 "Free limit reached" waits the given seconds once, then raises quota', async () => {
  const c = clock();
  const { p } = make(c);
  const limit = () => new Response('Free limit reached: 1 request every 45s. Please wait 30 seconds.', { status: 400 });
  mock((u, i, n) => (n === 1 ? limit() : chat('ok')));
  assert.equal(await p.generateText('hi'), 'ok');
  assert.ok(c.sleeps.some((ms) => ms >= 30000));
  mock(() => limit());
  await assert.rejects(p.generateText('hi'), (e) => e.kind === 'quota' && e.retried && e.retryAfter === 30);
  assert.equal(calls.length, 2);
  mock(() => new Response('bad messages', { status: 400 }));
  await assert.rejects(p.generateText('hi'), (e) => e.kind === 'badrequest');
});

test('abort while waiting for the slot rejects with AbortError and sends nothing', async () => {
  const c = clock();
  const { p } = make(c);
  mock(() => jpeg());
  await p.generateImage('a', { rect });
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(p.generateImage('b', { rect, signal: ac.signal }), (e) => e.name === 'AbortError');
  assert.equal(calls.length, 1);
});

test('free limit: "Retry after 22s" (402 FREE_LIMIT) is read as 22 seconds', async () => {
  const { freeLimitSeconds } = await import('../js/ai/providers/pollinationsfree.js');
  assert.equal(freeLimitSeconds('Free limit reached: 1 reply every 45 seconds per network. Retry after 22s, or get unlimited'), 22);
});

test('text: a prompt too long for a URL is toolarge without any request', async () => {
  const c = clock();
  const { p } = make(c);
  mock(() => chat('x'));
  await assert.rejects(p.generateText('x'.repeat(8000)), (e) => e.kind === 'toolarge');
  assert.equal(calls.length, 0);
});
