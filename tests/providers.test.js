import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import gemini from '../js/ai/providers/gemini.js';
import openai from '../js/ai/providers/openai.js';
import pollinations from '../js/ai/providers/pollinations.js';
import { PROVIDERS } from '../js/ai/providers/index.js';
import { ProviderError } from '../js/ai/errors.js';

const realFetch = globalThis.fetch;
let calls;
function mock(handler) {
  calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  };
}
const json = (obj, status = 200, headers = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', ...headers } });
const B64 = Buffer.from('PNGDATA').toString('base64');
const settings = {
  keys: { gemini: 'GKEY-123', openai: 'OKEY-456', pollinations: '' },
  models: { gemini: { text: 'gt', image: 'gi' }, openai: { text: 'ot', image: 'oi' }, pollinations: { text: 'pt', image: 'pi' } },
};
const rect = { w: 400, h: 300 };

beforeEach(() => { calls = []; });
afterEach(() => { globalThis.fetch = realFetch; });

test('registry has all four providers', () => {
  assert.deepEqual(Object.keys(PROVIDERS).sort(), ['gemini', 'horde', 'openai', 'pollinations', 'pollinationsFree', 'puter', 'server']);
  assert.equal(gemini.paid, true);
  assert.equal(openai.paid, true);
  assert.equal(pollinations.paid, false);
});

test('isConfigured depends on keys', () => {
  assert.equal(gemini.isConfigured({ keys: { gemini: '' } }), false);
  assert.equal(gemini.isConfigured({ keys: { gemini: 'x' } }), true);
  assert.equal(openai.isConfigured({ keys: { openai: '  ' } }), false);
  assert.equal(openai.isConfigured({ keys: { openai: 'x' } }), true);
  assert.equal(pollinations.isConfigured({ keys: {} }), true);
});

test('gemini image: key header, aspect ratio, blob result, refs before text', async () => {
  mock(() => json({ candidates: [{ content: { parts: [{ text: 'hi' }, { inlineData: { mimeType: 'image/png', data: B64 } }] } }] }));
  const ref = new Blob(['ref'], { type: 'image/jpeg' });
  const blob = await gemini.generateImage('a cat', { settings, refs: [ref], rect, seed: 1 });
  assert.ok(blob instanceof Blob);
  assert.equal(blob.type, 'image/png');
  assert.equal(await blob.text(), 'PNGDATA');
  const c = calls[0];
  assert.match(c.url, /models\/gi:generateContent$/);
  assert.ok(!c.url.includes('GKEY'));
  assert.equal(c.init.headers['x-goog-api-key'], 'GKEY-123');
  const body = JSON.parse(c.init.body);
  assert.deepEqual(body.generationConfig.responseModalities, ['IMAGE']);
  assert.equal(body.generationConfig.imageConfig.aspectRatio, '4:3');
  const parts = body.contents[0].parts;
  assert.ok(parts[0].inlineData.data);
  assert.equal(parts[0].inlineData.mimeType, 'image/jpeg');
  assert.equal(parts[parts.length - 1].text, 'a cat');
});

test('gemini without image part -> blocked', async () => {
  mock(() => json({ candidates: [{ content: { parts: [{ text: 'sorry' }] } }] }));
  await assert.rejects(gemini.generateImage('x', { settings, refs: [], rect }), (e) => e instanceof ProviderError && e.kind === 'blocked');
  mock(() => json({ promptFeedback: { blockReason: 'SAFETY' } }));
  await assert.rejects(gemini.generateText('x', { settings }), (e) => e.kind === 'blocked');
});

test('gemini text json mode', async () => {
  mock(() => json({ candidates: [{ content: { parts: [{ text: '{"a":1}' }] } }] }));
  const t = await gemini.generateText('p', { settings, json: true });
  assert.equal(t, '{"a":1}');
  assert.equal(JSON.parse(calls[0].init.body).generationConfig.responseMimeType, 'application/json');
  assert.match(calls[0].url, /models\/gt:generateContent$/);
});

test('openai image without refs -> generations, with refs -> edits', async () => {
  mock(() => json({ data: [{ b64_json: B64 }] }));
  const b = await openai.generateImage('p', { settings, refs: [], rect });
  assert.equal(await b.text(), 'PNGDATA');
  assert.match(calls[0].url, /\/v1\/images\/generations$/);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer OKEY-456');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.model, 'oi');
  assert.match(body.size, /^\d+x\d+$/);

  mock(() => json({ data: [{ b64_json: B64 }] }));
  await openai.generateImage('p', { settings, refs: [new Blob(['a']), new Blob(['b'])], rect });
  assert.match(calls[0].url, /\/v1\/images\/edits$/);
  const fd = calls[0].init.body;
  assert.ok(fd instanceof FormData);
  assert.equal(fd.getAll('image[]').length, 2);
  assert.equal(fd.get('model'), 'oi');
  assert.equal(fd.get('prompt'), 'p');
  assert.match(fd.get('size'), /^\d+x\d+$/);
  assert.equal(calls[0].init.headers['Content-Type'], undefined);
});

test('openai 429 -> quota with retryAfter', async () => {
  mock(() => json({ error: { message: 'slow' } }, 429, { 'retry-after': '7' }));
  await assert.rejects(openai.generateText('p', { settings }), (e) => e.kind === 'quota' && e.retryAfter === 7 && e.provider === 'openai');
});

test('openai missing image -> blocked; text json mode', async () => {
  mock(() => json({ data: [] }));
  await assert.rejects(openai.generateImage('p', { settings, refs: [], rect }), (e) => e.kind === 'blocked');
  mock(() => json({ choices: [{ message: { content: 'ok' } }] }));
  assert.equal(await openai.generateText('p', { settings, json: true }), 'ok');
  const body = JSON.parse(calls[0].init.body);
  assert.deepEqual(body.response_format, { type: 'json_object' });
  assert.equal(body.model, 'ot');
});

const tokSettings = { ...settings, keys: { ...settings.keys, pollinations: 'TOK' } };

test('pollinations image with token: gen endpoint, seed, nologo, Bearer header', async () => {
  mock(() => new Response(new Blob(['IMG'], { type: 'image/jpeg' }), { status: 200, headers: { 'content-type': 'image/jpeg' } }));
  const b = await pollinations.generateImage('a cat & dog', { settings: tokSettings, refs: [new Blob(['x'])], rect, seed: 42 });
  assert.equal(await b.text(), 'IMG');
  const u = calls[0].url;
  assert.match(u, /^https:\/\/gen\.pollinations\.ai\/image\/a%20cat%20%26%20dog\?/);
  for (const re of [/seed=42/, /nologo=true/, /model=pi/, /width=1024/]) assert.match(u, re);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer TOK');
  assert.ok(!u.includes('TOK'));
});

test('pollinations image without token: auth error, no request', async () => {
  mock(() => json({}));
  await assert.rejects(pollinations.generateImage('x', { settings, rect }),
    (e) => e instanceof ProviderError && e.kind === 'auth' && e.message === 'Pollinations rasm uchun token kerak');
  assert.equal(calls.length, 0);
});

test('pollinations text without token: anonymous GET, json flag', async () => {
  mock(() => new Response('plain answer', { status: 200 }));
  assert.equal(await pollinations.generateText('salom dunyo', { settings }), 'plain answer');
  assert.equal(calls[0].url, 'https://gen.pollinations.ai/text/salom%20dunyo');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers, undefined);
  await pollinations.generateText('p', { settings, json: true });
  assert.equal(calls[1].url, 'https://gen.pollinations.ai/text/' + encodeURIComponent('p\n\nRespond with valid JSON only.') + '?json=true');
});

test('pollinations text without token: too long -> badrequest, no request', async () => {
  mock(() => new Response('x'));
  await assert.rejects(pollinations.generateText('a'.repeat(7000), { settings }),
    (e) => e instanceof ProviderError && e.kind === 'badrequest' && e.message === 'Matn juda uzun');
  assert.equal(calls.length, 0);
});

test('pollinations text with token: chat completions with Bearer', async () => {
  mock(() => json({ choices: [{ message: { content: 'hello' } }] }));
  assert.equal(await pollinations.generateText('p', { settings: tokSettings, json: true }), 'hello');
  assert.equal(calls[0].url, 'https://gen.pollinations.ai/v1/chat/completions');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer TOK');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.model, 'pt');
  assert.deepEqual(body.response_format, { type: 'json_object' });
});

test('network TypeError -> network; timeout -> timeout; caller abort rethrown', async () => {
  mock(() => { throw new TypeError('fetch failed'); });
  await assert.rejects(openai.generateText('p', { settings }), (e) => e instanceof ProviderError && e.kind === 'network');

  mock(() => { throw new DOMException('t', 'TimeoutError'); });
  await assert.rejects(openai.generateText('p', { settings }), (e) => e.kind === 'timeout');

  const ac = new AbortController();
  ac.abort();
  mock(() => { throw new DOMException('aborted', 'AbortError'); });
  await assert.rejects(openai.generateText('p', { settings, signal: ac.signal }), (e) => e.name === 'AbortError' && !(e instanceof ProviderError));
});

test('api key never appears in error messages', async () => {
  mock(() => new Response('bad key GKEY-123 supplied', { status: 401 }));
  await assert.rejects(gemini.generateText('p', { settings }), (e) => e.kind === 'auth' && !e.message.includes('GKEY-123'));
});

// --- abort / timeout propagation and body-read failures ---
const fakeRes = (over) => ({ ok: true, status: 200, headers: new Headers(), ...over });

test('combined signal reaches fetch and aborts with the caller', async () => {
  mock(() => json({ choices: [{ message: { content: 'ok' } }] }));
  const ac = new AbortController();
  await openai.generateText('p', { settings, signal: ac.signal });
  const sig = calls[0].init.signal;
  assert.ok(sig instanceof AbortSignal);
  assert.equal(sig.aborted, false);
  ac.abort();
  assert.equal(sig.aborted, true);
});

test('signal passed even without a caller signal (timeout only)', async () => {
  mock(() => json({ choices: [{ message: { content: 'ok' } }] }));
  await openai.generateText('p', { settings });
  assert.ok(calls[0].init.signal instanceof AbortSignal);
});

test('caller abort during body read rethrows AbortError unchanged', async () => {
  const ac = new AbortController();
  const abortErr = new DOMException('aborted', 'AbortError');
  mock(() => fakeRes({ json: async () => { ac.abort(); throw abortErr; } }));
  await assert.rejects(openai.generateText('p', { settings, signal: ac.signal }), (e) => e === abortErr);
  mock(() => fakeRes({ blob: async () => { ac.abort(); throw abortErr; } }));
  await assert.rejects(pollinations.generateImage('p', { settings: tokSettings, rect, seed: 1, signal: ac.signal }), (e) => e === abortErr);
});

test('body-read timeout -> timeout kind', async () => {
  mock(() => fakeRes({ json: async () => { throw new DOMException('t', 'TimeoutError'); } }));
  await assert.rejects(gemini.generateText('p', { settings }), (e) => e instanceof ProviderError && e.kind === 'timeout');
  mock(() => fakeRes({ blob: async () => { throw new DOMException('t', 'TimeoutError'); } }));
  await assert.rejects(pollinations.generateImage('p', { settings: tokSettings, rect }), (e) => e.kind === 'timeout');
});

test('body-read TypeError -> network kind', async () => {
  mock(() => fakeRes({ json: async () => { throw new TypeError('terminated'); } }));
  await assert.rejects(openai.generateText('p', { settings }), (e) => e instanceof ProviderError && e.kind === 'network');
  mock(() => fakeRes({ blob: async () => { throw new TypeError('terminated'); } }));
  await assert.rejects(pollinations.generateImage('p', { settings: tokSettings, rect }), (e) => e.kind === 'network');
});

test('invalid JSON body -> blocked', async () => {
  mock(() => new Response('not json', { status: 200 }));
  await assert.rejects(openai.generateText('p', { settings }), (e) => e.kind === 'blocked');
});

test('pollinations direct image: slash in model is URL-encoded in the query', async () => {
  mock(() => new Response(new Uint8Array([1]), { status: 200, headers: { 'content-type': 'image/png' } }));
  await pollinations.generateImage('cat', { settings: { keys: { pollinations: 'tok-1234' }, models: { pollinations: { image: 'black-forest-labs/flux.1-schnell' } } }, rect });
  assert.ok(calls[0].url.includes('model=black-forest-labs%2Fflux.1-schnell'));
});

test('pollinations: a non-image body (e.g. an HTML error page with 200) is a server error', async () => {
  const tokSettings2 = { keys: { pollinations: 'TOK' }, models: settings.models };
  mock(() => new Response('<html>oops</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
  await assert.rejects(pollinations.generateImage('cat', { settings: tokSettings2, rect }),
    (e) => e instanceof ProviderError && e.kind === 'server' && e.provider === 'pollinations');
});

test('refFitSize: longest side at most 512, aspect kept, never upscaled', async () => {
  const { refFitSize, REF_MAX, REF_QUALITY } = await import('../js/ai/providers/refimage.js');
  assert.equal(REF_MAX, 512);
  assert.equal(REF_QUALITY, 0.85);
  assert.deepEqual(refFitSize(2048, 1024), { width: 512, height: 256 });
  assert.deepEqual(refFitSize(1000, 3000), { width: 171, height: 512 });
  assert.deepEqual(refFitSize(300, 200), { width: 300, height: 200 });
  assert.deepEqual(refFitSize(5000, 1), { width: 512, height: 1 });
});

test('shrinkRef without createImageBitmap (Node) passes the blob through', async () => {
  const { shrinkRef } = await import('../js/ai/providers/refimage.js');
  const b = new Blob(['x'], { type: 'image/png' });
  assert.equal(await shrinkRef(b), b);
});

test('classifyHttp: 413 is its own kind', async () => {
  const { classifyHttp } = await import('../js/ai/errors.js');
  assert.equal(classifyHttp('server', 413, 'too large').kind, 'toolarge');
});
