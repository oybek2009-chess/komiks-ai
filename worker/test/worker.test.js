import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const ORIGIN = 'https://oybek2009-chess.github.io';
const env = { ALLOWED_ORIGINS: `${ORIGIN},http://localhost:5173`, GEMINI_API_KEY: 'SECRET-KEY-XYZ' };
const realFetch = globalThis.fetch;
let calls;
let n = 0;

function mock(handler) {
  calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  };
}
const post = (path, body, { ip, origin = ORIGIN, raw } = {}) =>
  worker.fetch(new Request(`https://w.example${path}`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', 'CF-Connecting-IP': ip ?? `10.0.0.${++n}` },
    body: raw ?? JSON.stringify(body),
  }), env);

beforeEach(() => { calls = []; });
afterEach(() => { globalThis.fetch = realFetch; });

test('preflight allowed origin', async () => {
  const res = await worker.fetch(new Request('https://w.example/gemini/generate', { method: 'OPTIONS', headers: { Origin: ORIGIN } }), env);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(res.headers.get('access-control-allow-methods'), 'POST, OPTIONS');
  assert.equal(res.headers.get('access-control-allow-headers'), 'Content-Type');
  assert.equal(res.headers.get('access-control-max-age'), '86400');
  assert.equal(res.headers.get('vary'), 'Origin');
});

test('disallowed origin gets 403 {"error":"origin"}, also on preflight', async () => {
  mock(() => { throw new Error('no fetch'); });
  const res = await post('/gemini/generate', { model: 'm', body: {} }, { origin: 'https://evil.example' });
  assert.equal(res.status, 403);
  assert.deepEqual(await res.json(), { error: 'origin' });
  const pre = await worker.fetch(new Request('https://w.example/x', { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } }), env);
  assert.equal(pre.status, 403);
  assert.equal(calls.length, 0);
});

test('gemini: key in header only, status and body passed through, CORS set', async () => {
  mock(() => new Response(JSON.stringify({ candidates: [1] }), { status: 200, headers: { 'content-type': 'application/json' } }));
  const res = await post('/gemini/generate', { model: 'gemini-2.5-flash', body: { contents: [] } });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { candidates: [1] });
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  assert.ok(!calls[0].url.includes('SECRET-KEY-XYZ'));
  assert.equal(calls[0].init.headers['x-goog-api-key'], 'SECRET-KEY-XYZ');
  assert.deepEqual(JSON.parse(calls[0].init.body), { contents: [] });
});

test('gemini: upstream error status is passed through', async () => {
  mock(() => new Response('{"error":{"code":429}}', { status: 429, headers: { 'content-type': 'application/json' } }));
  const res = await post('/gemini/generate', { model: 'gemini-2.5-flash', body: {} });
  assert.equal(res.status, 429);
  assert.deepEqual(await res.json(), { error: { code: 429 } });
});

test('gemini: missing secret gives 503 no_key', async () => {
  mock(() => { throw new Error('no fetch'); });
  const res = await worker.fetch(new Request('https://w.example/gemini/generate', {
    method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': '9.9.9.1' }, body: JSON.stringify({ model: 'gemini-2.5-flash', body: {} }),
  }), { ALLOWED_ORIGINS: ORIGIN });
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'no_key' });
  assert.equal(calls.length, 0);
});

test('gemini: bad model gives 400', async () => {
  mock(() => { throw new Error('no fetch'); });
  for (const model of ['../x', 'a/b', 'm?x=1', '', 5]) {
    assert.equal((await post('/gemini/generate', { model, body: {} })).status, 400);
  }
  assert.equal(calls.length, 0);
});

test('pollinations text forwards the OpenAI body', async () => {
  mock(() => new Response('{"choices":[]}', { status: 200, headers: { 'content-type': 'application/json' } }));
  const req = { model: 'openai', messages: [{ role: 'user', content: 'hi' }] };
  const res = await post('/pollinations/text', req);
  assert.equal(res.status, 200);
  assert.equal(calls[0].url, 'https://text.pollinations.ai/openai');
  assert.equal(calls[0].init.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].init.body), req);
  assert.ok(!JSON.stringify(calls[0].init).includes('SECRET'));
});

test('pollinations image: clamps size, adds nologo, returns bytes with content-type', async () => {
  mock(() => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/jpeg' } }));
  const res = await post('/pollinations/image', { prompt: 'a cat & dog', width: 99999, height: 3.6, seed: 7, model: 'flux' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [1, 2, 3]);
  const u = new URL(calls[0].url);
  assert.equal(u.origin + u.pathname, `https://image.pollinations.ai/prompt/${encodeURIComponent('a cat & dog')}`);
  assert.equal(u.searchParams.get('width'), '2048');
  assert.equal(u.searchParams.get('height'), '64');
  assert.equal(u.searchParams.get('seed'), '7');
  assert.equal(u.searchParams.get('model'), 'flux');
  assert.equal(u.searchParams.get('nologo'), 'true');
});

test('pollinations image: non-image upstream gives 502 upstream', async () => {
  mock(() => new Response('<html>blocked</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
  const res = await post('/pollinations/image', { prompt: 'x', width: 512, height: 512 });
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: 'upstream' });
});

test('unknown path is 404', async () => {
  assert.equal((await post('/nope', {})).status, 404);
});

test('61st request from one IP within the window gets 429 with Retry-After', async () => {
  mock(() => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
  const ip = '7.7.7.7';
  for (let i = 0; i < 60; i++) assert.equal((await post('/pollinations/text', { a: 1 }, { ip })).status, 200);
  const res = await post('/pollinations/text', { a: 1 }, { ip });
  assert.equal(res.status, 429);
  assert.ok(Number(res.headers.get('retry-after')) > 0);
  assert.equal((await post('/pollinations/text', { a: 1 }, { ip: '7.7.7.8' })).status, 200);
});

test('body over 2 MB gives 413', async () => {
  mock(() => { throw new Error('no fetch'); });
  const big = JSON.stringify({ model: 'm', body: { x: 'a'.repeat(2 * 1024 * 1024 + 10) } });
  assert.equal((await post('/gemini/generate', null, { raw: big })).status, 413);
  assert.equal(calls.length, 0);
});

test('request without Origin is allowed and gets no CORS headers', async () => {
  mock(() => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
  const res = await worker.fetch(new Request('https://w.example/pollinations/text', {
    method: 'POST', headers: { 'CF-Connecting-IP': '5.5.5.5' }, body: '{"a":1}',
  }), env);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), null);
});

test('CORS headers (incl. Expose-Headers) are present on a 4xx response', async () => {
  const res = await post('/gemini/generate', { model: '../x', body: {} });
  assert.equal(res.status, 400);
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(res.headers.get('access-control-expose-headers'), 'Retry-After');
});

test('declared Content-Length over 2 MB gives 413 without reading', async () => {
  mock(() => { throw new Error('no fetch'); });
  const res = await worker.fetch(new Request('https://w.example/gemini/generate', {
    method: 'POST', headers: { Origin: ORIGIN, 'content-length': String(3 * 1024 * 1024), 'CF-Connecting-IP': '6.6.6.1' }, body: '{}',
  }), env);
  assert.equal(res.status, 413);
});

test('chunked oversize body (no Content-Length) gives 413 and cancels the stream', async () => {
  mock(() => { throw new Error('no fetch'); });
  let cancelled = false;
  let sent = 0;
  const stream = new ReadableStream({
    pull(c) { sent += 1; c.enqueue(new Uint8Array(512 * 1024).fill(97)); },
    cancel() { cancelled = true; },
  });
  const res = await worker.fetch(new Request('https://w.example/gemini/generate', {
    method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': '6.6.6.2' }, body: stream, duplex: 'half',
  }), env);
  assert.equal(res.status, 413);
  assert.equal(cancelled, true);
  assert.ok(sent < 20);
});

test('disallowed gemini models give 400; default app models pass', async () => {
  mock(() => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
  for (const model of ['gemini-2.5-pro', 'gemini-ultra', 'gpt-4', 'flash']) {
    const res = await post('/gemini/generate', { model, body: {} });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'model' });
  }
  assert.equal(calls.length, 0);
  for (const model of ['gemini-2.5-flash', 'gemini-2.5-flash-image']) {
    assert.equal((await post('/gemini/generate', { model, body: {} })).status, 200);
  }
});

test('image prompt over 4000 chars gives 400', async () => {
  mock(() => { throw new Error('no fetch'); });
  assert.equal((await post('/pollinations/image', { prompt: 'a'.repeat(4001), width: 512, height: 512 })).status, 400);
});

test('trailing slash in ALLOWED_ORIGINS is ignored', async () => {
  mock(() => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
  const res = await worker.fetch(new Request('https://w.example/pollinations/text', {
    method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': '5.5.5.6' }, body: '{"a":1}',
  }), { ALLOWED_ORIGINS: `${ORIGIN}/` });
  assert.equal(res.status, 200);
});

test('unexpected errors become 500 internal with CORS headers', async () => {
  mock(() => { throw new Error('boom'); });
  const res = await post('/gemini/generate', { model: 'gemini-2.5-flash', body: {} });
  assert.equal(res.status, 502); // fetch failures are mapped upstream
  const bad = await worker.fetch(new Request('https://w.example/pollinations/text', {
    method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': '5.5.5.7' },
    body: new ReadableStream({ start(c) { c.error(new Error('x')); } }), duplex: 'half',
  }), env);
  assert.equal(bad.status, 500);
  assert.deepEqual(await bad.json(), { error: 'internal' });
  assert.equal(bad.headers.get('access-control-allow-origin'), ORIGIN);
});
