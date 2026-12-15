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
const TEXT = { model: 'openai', messages: [{ role: 'user', content: 'hi' }] };
const TEXT_RAW = JSON.stringify(TEXT);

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
  assert.deepEqual(await res.json(), { error: 'upstream', status: 200 });
});

test('unknown path is 404', async () => {
  assert.equal((await post('/nope', {})).status, 404);
});

test('61st request from one IP within the window gets 429 with Retry-After', async () => {
  mock(() => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
  const ip = '7.7.7.7';
  for (let i = 0; i < 60; i++) assert.equal((await post('/pollinations/text', TEXT, { ip })).status, 200);
  const res = await post('/pollinations/text', TEXT, { ip });
  assert.equal(res.status, 429);
  assert.ok(Number(res.headers.get('retry-after')) > 0);
  assert.equal((await post('/pollinations/text', TEXT, { ip: '7.7.7.8' })).status, 200);
});

test('body over 2 MB gives 413', async () => {
  mock(() => { throw new Error('no fetch'); });
  const big = JSON.stringify({ model: 'm', body: { x: 'a'.repeat(2 * 1024 * 1024 + 10) } });
  assert.equal((await post('/gemini/generate', null, { raw: big })).status, 413);
  assert.equal(calls.length, 0);
});

test('POST without Origin is refused with 403 and no CORS headers', async () => {
  mock(() => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
  for (const path of ['/pollinations/text', '/gemini/generate', '/pollinations/image']) {
    const res = await worker.fetch(new Request(`https://w.example${path}`, {
      method: 'POST', headers: { 'CF-Connecting-IP': '5.5.5.5' }, body: TEXT_RAW,
    }), env);
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: 'origin' });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  }
  assert.equal(calls.length, 0);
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
    method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': '5.5.5.6' }, body: TEXT_RAW,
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

const withToken = { ...env, POLLINATIONS_TOKEN: 'POLL-TOKEN-ABC' };
const postEnv = (e, path, body) => worker.fetch(new Request(`https://w.example${path}`, {
  method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': `11.0.0.${++n}` }, body: JSON.stringify(body),
}), e);

test('pollinations text with token: gen host, Bearer header, token not in URL', async () => {
  mock(() => new Response('{"choices":[]}', { status: 200, headers: { 'content-type': 'application/json' } }));
  const req = { model: 'openai', messages: [{ role: 'user', content: 'hi' }] };
  const res = await postEnv(withToken, '/pollinations/text', req);
  assert.equal(res.status, 200);
  assert.equal(calls[0].url, 'https://gen.pollinations.ai/v1/chat/completions');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer POLL-TOKEN-ABC');
  assert.ok(!calls[0].url.includes('POLL-TOKEN-ABC'));
  assert.deepEqual(JSON.parse(calls[0].init.body), req);
});

test('without token the anonymous hosts are used and no Authorization is sent', async () => {
  mock((url) => (url.includes('/image/') || url.includes('/prompt/')
    ? new Response(new Uint8Array([1]), { status: 200, headers: { 'content-type': 'image/png' } })
    : new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })));
  await postEnv(env, '/pollinations/text', TEXT);
  await postEnv(env, '/pollinations/image', { prompt: 'cat', width: 512, height: 512 });
  assert.equal(calls[0].url, 'https://text.pollinations.ai/openai');
  assert.ok(calls[1].url.startsWith('https://image.pollinations.ai/prompt/cat?'));
  for (const c of calls) assert.ok(!JSON.stringify(c.init?.headers ?? {}).includes('Authorization'));
});

test('image model: vendor-prefixed accepted and URL-encoded; a/b/c and ../x rejected', async () => {
  mock(() => new Response(new Uint8Array([1]), { status: 200, headers: { 'content-type': 'image/png' } }));
  await post('/pollinations/image', { prompt: 'cat', width: 512, height: 512, model: 'black-forest-labs/flux.1-schnell' });
  assert.ok(calls[0].url.includes('model=black-forest-labs%2Fflux.1-schnell'));
  assert.equal(new URL(calls[0].url).searchParams.get('model'), 'black-forest-labs/flux.1-schnell');
  for (const model of ['a/b/c', '../x', 'a/', '/b']) {
    await post('/pollinations/image', { prompt: 'cat', width: 512, height: 512, model });
    assert.equal(new URL(calls.at(-1).url).searchParams.has('model'), false, model);
  }
});

const genJson = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
const b64 = (bytes) => Buffer.from(bytes).toString('base64');
const imgReq = (extra = {}) => ({ prompt: 'cat', width: 99999, height: 512, seed: 5, model: 'black-forest-labs/flux.1-schnell', ...extra });

test('token image: POST to generations with Bearer and the expected body', async () => {
  const png = [0x89, 0x50, 0x4e, 0x47, 1, 2];
  mock(() => genJson({ data: [{ b64_json: b64(png) }] }));
  const res = await postEnv(withToken, '/pollinations/image', imgReq());
  assert.equal(res.status, 200);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://gen.pollinations.ai/v1/images/generations');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer POLL-TOKEN-ABC');
  assert.ok(!calls[0].url.includes('POLL-TOKEN-ABC'));
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    model: 'black-forest-labs/flux.1-schnell', prompt: 'cat', size: '2048x512', n: 1, response_format: 'b64_json', seed: 5,
  });
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
  assert.ok(!(await res.clone().text()).includes('POLL-TOKEN-ABC'));
});

test('token image: b64 decoded to bytes with sniffed content type; bad model and missing seed use defaults', async () => {
  const cases = [
    [[0x89, 0x50, 0x4e, 0x47, 9], 'image/png'],
    [[0xff, 0xd8, 0xff, 0xe0, 9], 'image/jpeg'],
    [[0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], 'image/webp'],
    [[1, 2, 3], 'image/png'],
  ];
  for (const [bytes, type] of cases) {
    mock(() => genJson({ data: [{ b64_json: b64(bytes) }] }));
    const res = await postEnv(withToken, '/pollinations/image', { prompt: 'cat', width: 512, height: 512, model: '../x' });
    assert.equal(res.headers.get('content-type'), type);
    assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], bytes);
    const sent = JSON.parse(calls[0].init.body);
    assert.equal(sent.model, 'black-forest-labs/flux.1-schnell');
    assert.equal('seed' in sent, false);
  }
});

test('token image: url variant is fetched without auth and passed through', async () => {
  mock((url) => (url === 'https://cdn.example/i.jpg'
    ? new Response(new Uint8Array([7, 8]), { status: 200, headers: { 'content-type': 'image/jpeg' } })
    : genJson({ data: [{ url: 'https://cdn.example/i.jpg' }] })));
  const res = await postEnv(withToken, '/pollinations/image', imgReq());
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [7, 8]);
  assert.equal(calls.length, 2);
  assert.equal(JSON.stringify(calls[1].init ?? {}).includes('Authorization'), false);
});

test('token image: upstream error or missing image gives 502 with status, no token', async () => {
  for (const [resp, status] of [[genJson({ error: 'x' }, 401), 401], [genJson({ data: [] }), 200], [genJson({ data: [{}] }), 200]]) {
    mock(() => resp);
    const res = await postEnv(withToken, '/pollinations/image', imgReq());
    assert.equal(res.status, 502);
    const text = await res.text();
    const body = JSON.parse(text);
    assert.equal(body.error, 'upstream');
    assert.equal(body.status, status);
    assert.ok(!text.includes('POLL-TOKEN-ABC'));
  }
});

test('pollinations text: upstream body rebuilt from known fields only', async () => {
  mock(() => new Response('{"choices":[]}', { status: 200, headers: { 'content-type': 'application/json' } }));
  await post('/pollinations/text', {
    model: 'openai/gpt-5.4-nano', messages: [{ role: 'user', content: 'hi', name: 'x', tool_calls: [1] }],
    response_format: { type: 'json_object', schema: {} }, max_tokens: 99999, tools: [{}], stream: true, seed: 1,
  });
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    model: 'openai/gpt-5.4-nano', messages: [{ role: 'user', content: 'hi' }], response_format: { type: 'json_object' }, max_tokens: 4000,
  });
  await post('/pollinations/text', { model: 'gpt-5-pro-expensive', messages: [{ role: 'user', content: 'hi' }], response_format: { type: 'text' } });
  assert.deepEqual(JSON.parse(calls[1].init.body), { model: 'openai/gpt-5.4-nano', messages: [{ role: 'user', content: 'hi' }] });
});

test('pollinations text: bad or oversized messages give 400 without an upstream call', async () => {
  mock(() => { throw new Error('no fetch'); });
  const msg = (content) => ({ role: 'user', content });
  for (const body of [
    {}, { messages: [] }, { messages: 'hi' }, { messages: [msg(5)] }, { messages: [{ role: 'tool', content: 'x' }] },
    { messages: Array.from({ length: 21 }, () => msg('a')) },
    { messages: [msg('a'.repeat(15000)), msg('b'.repeat(5001))] },
  ]) {
    const res = await post('/pollinations/text', body);
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
  }
  assert.equal(calls.length, 0);
  mock(() => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
  assert.equal((await post('/pollinations/text', { messages: Array.from({ length: 20 }, () => msg('a'.repeat(1000))) })).status, 200);
});

test('gemini: body keeps text/image parts and the app generation config; strips tools and overrides', async () => {
  mock(() => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }));
  const image = {
    contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data: 'QUJD' } }, { text: 'draw' }] }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '3:4' } },
  };
  await post('/gemini/generate', { model: 'gemini-2.5-flash-image', body: image });
  assert.deepEqual(JSON.parse(calls[0].init.body), image);
  const text = { contents: [{ role: 'user', parts: [{ text: 'hi' }] }], generationConfig: { responseMimeType: 'application/json', temperature: 1 } };
  await post('/gemini/generate', { model: 'gemini-3.5-flash', body: text });
  assert.deepEqual(JSON.parse(calls[1].init.body), text);
  await post('/gemini/generate', { model: 'gemini-3.5-flash', body: {
    ...text,
    tools: [{ googleSearch: {} }], toolConfig: {}, cachedContent: 'cachedContents/x', safetySettings: [{}],
    systemInstruction: { parts: [{ text: 'be nice' }, { fileData: { fileUri: 'gs://x' } }] },
    generationConfig: { candidateCount: 8, maxOutputTokens: 100000, responseMimeType: 'text/x-evil' },
  } });
  assert.deepEqual(JSON.parse(calls[2].init.body), {
    contents: text.contents,
    systemInstruction: { parts: [{ text: 'be nice' }] },
    generationConfig: { candidateCount: 1, maxOutputTokens: 8192 },
  });
});

test('gemini: non-text/non-image parts give 400 body', async () => {
  mock(() => { throw new Error('no fetch'); });
  for (const body of [
    { contents: [{ parts: [{ fileData: { fileUri: 'gs://x' } }] }] },
    { contents: [{ parts: [{ inlineData: { mimeType: 'application/pdf', data: 'x' } }] }] },
    { contents: 'x' }, { contents: [{ parts: 'x' }] }, [],
  ]) {
    const res = await post('/gemini/generate', { model: 'gemini-2.5-flash', body });
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'body' });
  }
  assert.equal(calls.length, 0);
});

test('token image: only allow-listed models reach the generations endpoint', async () => {
  const png = [0x89, 0x50, 0x4e, 0x47, 1];
  for (const [model, sent] of [
    ['tongyi-mai/z-image-turbo', 'tongyi-mai/z-image-turbo'],
    ['black-forest-labs/flux.1-schnell', 'black-forest-labs/flux.1-schnell'],
    ['openai/gpt-image-1', 'black-forest-labs/flux.1-schnell'],
    ['flux-pro', 'black-forest-labs/flux.1-schnell'],
  ]) {
    mock(() => genJson({ data: [{ b64_json: b64(png) }] }));
    await postEnv(withToken, '/pollinations/image', { prompt: 'cat', width: 512, height: 512, model });
    assert.equal(JSON.parse(calls[0].init.body).model, sent, model);
  }
});

// ---- Workers AI image route (/cf/image)
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const aiEnv = (run) => ({ ...env, AI: { run: async (...a) => { aiEnv.calls.push(a); return run(...a); } } });
aiEnv.calls = [];

test('cf image: FLUX schnell with 4 steps and no seed (the model rejects one), base64 decoded to image/jpeg, size ignored', async () => {
  aiEnv.calls = [];
  mock(() => { throw new Error('no fetch'); });
  const e = aiEnv(async () => ({ image: Buffer.from(JPEG).toString('base64') }));
  const res = await postEnv(e, '/cf/image', { prompt: 'a cat', width: 640, height: 480, seed: 7.9, extra: 'x' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), JPEG);
  assert.deepEqual(aiEnv.calls[0], ['@cf/black-forest-labs/flux-1-schnell', { prompt: 'a cat', steps: 4 }]);
  assert.equal(calls.length, 0);
});

test('cf image: prompt clamped to 2048 chars; no or bad seed is left out; bad prompt is 400', async () => {
  aiEnv.calls = [];
  const e = aiEnv(async () => ({ image: Buffer.from(JPEG).toString('base64') }));
  await postEnv(e, '/cf/image', { prompt: 'x'.repeat(3000), seed: 'abc' });
  assert.equal(aiEnv.calls[0][1].prompt.length, 2048);
  assert.equal('seed' in aiEnv.calls[0][1], false);
  const bad = await postEnv(e, '/cf/image', { prompt: '  ' });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: 'prompt' });
  assert.equal(aiEnv.calls.length, 1);
});

test('cf image: a daily-allocation error is 429 quota, other AI errors and a missing image is 502 upstream', async () => {
  const quota = await postEnv(aiEnv(async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); }), '/cf/image', { prompt: 'p' });
  assert.equal(quota.status, 429);
  assert.equal((await quota.json()).error, 'quota');
  const schema = await postEnv(aiEnv(async () => { throw new Error('5006: Error: Additional or unevaluated properties'); }), '/cf/image', { prompt: 'p' });
  assert.equal(schema.status, 502);
  assert.equal((await schema.json()).error, 'upstream');
  const empty = await postEnv(aiEnv(async () => ({})), '/cf/image', { prompt: 'p' });
  assert.equal(empty.status, 502);
  assert.deepEqual(await empty.json(), { error: 'upstream' });
});

test('cf image: without the AI binding the route answers 501 unavailable', async () => {
  const res = await postEnv(env, '/cf/image', { prompt: 'p' });
  assert.equal(res.status, 501);
  assert.deepEqual(await res.json(), { error: 'unavailable' });
});

test('cf image: same origin and method protections as the other routes', async () => {
  const e = aiEnv(async () => ({ image: Buffer.from(JPEG).toString('base64') }));
  const evil = await worker.fetch(new Request('https://w.example/cf/image', { method: 'POST', headers: { Origin: 'https://evil.example' }, body: '{"prompt":"p"}' }), e);
  assert.equal(evil.status, 403);
  const noOrigin = await worker.fetch(new Request('https://w.example/cf/image', { method: 'POST', body: '{"prompt":"p"}' }), e);
  assert.equal(noOrigin.status, 403);
  const get = await worker.fetch(new Request('https://w.example/cf/image', { headers: { Origin: ORIGIN } }), e);
  assert.equal(get.status, 405);
});

test('cf image: steps from the body are clamped to 1..8, bad values give 4', async () => {
  const seen = [];
  const e = aiEnv(async (_m, input) => { seen.push(input.steps); return { image: btoa('jpg') }; });
  for (const steps of [6, 20, 0, 'x', 2.5]) await postEnv(e, '/cf/image', { prompt: 'p', steps });
  assert.deepEqual(seen, [6, 8, 1, 4, 4]);
});
