import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { CF_TEXT_MODEL } from '../src/cf.js';
import { TOGETHER_MODEL } from '../src/together.js';

const ORIGIN = 'https://oybek2009-chess.github.io';
const base = { ALLOWED_ORIGINS: ORIGIN };
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
let n = 0;
const post = (e, path, body, { origin = ORIGIN } = {}) => worker.fetch(new Request(`https://w.example${path}`, {
  method: 'POST',
  headers: { ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': `13.0.0.${++n}` },
  body: JSON.stringify(body),
}), e);
const aiEnv = (run) => {
  const calls = [];
  return { env: { ...base, AI: { run: async (...a) => { calls.push(a); return run(...a); } } }, calls };
};
const MSG = [{ role: 'system', content: 's' }, { role: 'user', content: 'hi' }];

// ---- /cf/text
test('cf text: a current JSON-mode Llama model; the body is rebuilt from known fields; returns { text }', async () => {
  assert.equal(CF_TEXT_MODEL, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
  const { env, calls } = aiEnv(async () => ({ response: '  hello  ' }));
  const res = await post(env, '/cf/text', { messages: [...MSG, { role: 'tool', content: 'x' }].slice(0, 2), temperature: 9, model: '@cf/other', extra: 1 });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
  assert.deepEqual(await res.json(), { text: 'hello' });
  assert.equal(calls[0][0], CF_TEXT_MODEL);
  assert.deepEqual(calls[0][1], { messages: MSG, max_tokens: 4096, temperature: 2 });
});

test('cf text: json asks for JSON mode; an already-parsed object answer is returned as JSON text', async () => {
  const { env, calls } = aiEnv(async () => ({ response: { panels: [1] } }));
  const res = await post(env, '/cf/text', { messages: MSG, json: true });
  assert.deepEqual(await res.json(), { text: '{"panels":[1]}' });
  assert.deepEqual(calls[0][1].response_format, { type: 'json_object' });
  assert.equal('temperature' in calls[0][1], false);
});

test('cf text: "JSON Mode couldn\'t be met" is retried once without JSON mode', async () => {
  let k = 0;
  const { env, calls } = aiEnv(async () => { if (k++ === 0) throw new Error("JSON Mode couldn't be met"); return { response: '{"a":1}' }; });
  const res = await post(env, '/cf/text', { messages: MSG, json: true });
  assert.deepEqual(await res.json(), { text: '{"a":1}' });
  assert.equal(calls.length, 2);
  assert.equal('response_format' in calls[1][1], false);
});

test('cf text: bad messages are 400 and the model is not called', async () => {
  const { env, calls } = aiEnv(async () => ({ response: 'x' }));
  for (const body of [{}, { messages: [] }, { messages: [{ role: 'tool', content: 'x' }] }, { messages: [{ role: 'user', content: 5 }] },
    { messages: Array.from({ length: 21 }, () => ({ role: 'user', content: 'x' })) }, { messages: [{ role: 'user', content: 'x'.repeat(20001) }] }]) {
    const res = await post(env, '/cf/text', body);
    assert.equal(res.status, 400);
    assert.deepEqual(await res.json(), { error: 'messages' });
  }
  assert.equal(calls.length, 0);
});

test('cf text: daily allocation is 429 quota, other errors and an empty answer are 502, no binding is 501', async () => {
  const quota = await post(aiEnv(async () => { throw new Error('4006: daily free allocation used'); }).env, '/cf/text', { messages: MSG });
  assert.equal(quota.status, 429);
  assert.equal((await quota.json()).error, 'quota');
  const other = await post(aiEnv(async () => { throw new Error('5000: boom'); }).env, '/cf/text', { messages: MSG });
  assert.equal(other.status, 502);
  const empty = await post(aiEnv(async () => ({ response: '  ' })).env, '/cf/text', { messages: MSG });
  assert.equal(empty.status, 502);
  const none = await post(base, '/cf/text', { messages: MSG });
  assert.equal(none.status, 501);
  assert.deepEqual(await none.json(), { error: 'unavailable' });
  const noOrigin = await post(aiEnv(async () => ({ response: 'x' })).env, '/cf/text', { messages: MSG }, { origin: null });
  assert.equal(noOrigin.status, 403);
});

// ---- /together/image
const keyEnv = { ...base, TOGETHER_API_KEY: 'TOG-SECRET-1' };
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
function mock(handler) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => { calls.push({ url: String(url), init }); return handler(String(url), init); };
  return calls;
}

test('together image: no secret is 501 unavailable and nothing is fetched', async () => {
  const calls = mock(() => { throw new Error('no fetch'); });
  const res = await post(base, '/together/image', { prompt: 'p' });
  assert.equal(res.status, 501);
  assert.deepEqual(await res.json(), { error: 'unavailable' });
  assert.equal(calls.length, 0);
});

test('together image: FLUX.1-schnell-Free with known fields, size in multiples of 16, base64 -> image bytes', async () => {
  assert.equal(TOGETHER_MODEL, 'black-forest-labs/FLUX.1-schnell-Free');
  const calls = mock(() => new Response(JSON.stringify({ data: [{ b64_json: Buffer.from(PNG).toString('base64') }] }), { status: 200 }));
  const res = await post(keyEnv, '/together/image', { prompt: 'a cat', width: 1000, height: 5000, seed: 3.7, model: 'x', steps: 50, extra: 1 });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), PNG);
  assert.equal(calls[0].url, 'https://api.together.xyz/v1/images/generations');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer TOG-SECRET-1');
  assert.deepEqual(JSON.parse(calls[0].init.body), { model: TOGETHER_MODEL, prompt: 'a cat', width: 992, height: 1440, steps: 4, n: 1, response_format: 'b64_json', seed: 3 });
});

test('together image: 429 is quota with Retry-After; other failures are 502 without the key; bad prompt 400', async () => {
  mock(() => new Response('{"error":{"message":"rate limit TOG-SECRET-1"}}', { status: 429, headers: { 'retry-after': '6' } }));
  const q = await post(keyEnv, '/together/image', { prompt: 'p' });
  assert.equal(q.status, 429);
  assert.equal(q.headers.get('retry-after'), '6');
  assert.equal((await q.json()).error, 'quota');
  mock(() => new Response('bad TOG-SECRET-1', { status: 500 }));
  const s = await post(keyEnv, '/together/image', { prompt: 'p' });
  assert.equal(s.status, 502);
  const text = await s.text();
  assert.ok(!text.includes('TOG-SECRET-1'));
  assert.equal(JSON.parse(text).status, 500);
  mock(() => new Response('{"error":{"message":"NSFW content detected"}}', { status: 422 }));
  const b = await post(keyEnv, '/together/image', { prompt: 'p' });
  assert.equal(b.status, 422);
  assert.equal((await b.json()).error, 'blocked');
  const bad = await post(keyEnv, '/together/image', { prompt: ' ' });
  assert.equal(bad.status, 400);
});
