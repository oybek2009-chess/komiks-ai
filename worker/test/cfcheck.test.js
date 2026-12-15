import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const ORIGIN = 'https://oybek2009-chess.github.io';
const base = { ALLOWED_ORIGINS: ORIGIN };
let n = 0;
const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7]);
const B64 = Buffer.from(JPEG).toString('base64');
const aiEnv = (run) => {
  const calls = [];
  return { env: { ...base, AI: { run: async (...a) => { calls.push(a); return run(...a); } } }, calls };
};
const post = (e, body, { origin = ORIGIN, raw } = {}) => worker.fetch(new Request('https://w.example/cf/check', {
  method: 'POST',
  headers: { ...(origin ? { Origin: origin } : {}), 'CF-Connecting-IP': `12.0.0.${++n}` },
  body: raw ?? JSON.stringify(body),
}), e);

test('cf check: Llama 4 Scout with the image as a data URL in a chat message; returns { answer }', async () => {
  const { env, calls } = aiEnv(async () => ({ response: '  TEXT: NO\nHANDS: NO  ' }));
  const res = await post(env, { image: B64, question: 'Any text?', extra: 'x', model: '@cf/other' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
  assert.deepEqual(await res.json(), { answer: 'TEXT: NO\nHANDS: NO' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], '@cf/meta/llama-4-scout-17b-16e-instruct');
  assert.deepEqual(calls[0][1], { messages: [{ role: 'user', content: [
    { type: 'text', text: 'Any text?' },
    { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${B64}` } },
  ] }], max_tokens: 64 });
});

test('cf check: a data URL prefix is accepted; bad image or question is 400 and the model is not called', async () => {
  const { env, calls } = aiEnv(async () => ({ description: 'NO' }));
  assert.equal((await post(env, { image: `data:image/jpeg;base64,${B64}`, question: 'q' })).status, 200);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2]).toString('base64');
  for (const [body, error] of [
    [{ question: 'q' }, 'image'],
    [{ image: 'not base64 !!', question: 'q' }, 'image'],
    [{ image: png, question: 'q' }, 'image'],
    [{ image: B64, question: '   ' }, 'question'],
    [{ image: B64, question: 'q'.repeat(1001) }, 'question'],
    [{ image: B64 }, 'question'],
  ]) {
    const res = await post(env, body);
    assert.equal(res.status, 400, JSON.stringify(body).slice(0, 60));
    assert.deepEqual(await res.json(), { error });
  }
  assert.equal(calls.length, 1);
});

test('cf check: an image over the size limit is 413, the whole body over 2 MB too', async () => {
  const { env, calls } = aiEnv(async () => ({ description: 'NO' }));
  const big = Buffer.concat([Buffer.from(JPEG), Buffer.alloc(400 * 1024)]).toString('base64');
  const res = await post(env, { image: big, question: 'q' });
  assert.equal(res.status, 413);
  assert.deepEqual(await res.json(), { error: 'too_large' });
  const huge = await post(env, null, { raw: JSON.stringify({ image: 'A'.repeat(2 * 1024 * 1024 + 10), question: 'q' }) });
  assert.equal(huge.status, 413);
  assert.equal(calls.length, 0);
});

test('cf check: quota errors are 429 quota, other AI errors and a missing answer are 502 upstream', async () => {
  const quota = await post(aiEnv(async () => { throw new Error('4006: you have used up your daily free allocation of 10,000 neurons'); }).env, { image: B64, question: 'q' });
  assert.equal(quota.status, 429);
  assert.equal((await quota.json()).error, 'quota');
  const other = await post(aiEnv(async () => { throw new Error('5007: model not found'); }).env, { image: B64, question: 'q' });
  assert.equal(other.status, 502);
  assert.equal((await other.json()).error, 'upstream');
  const empty = await post(aiEnv(async () => ({})).env, { image: B64, question: 'q' });
  assert.equal(empty.status, 502);
  assert.deepEqual(await empty.json(), { error: 'upstream' });
});

test('cf check: Origin required, other origins refused, POST only, no AI binding is 501', async () => {
  const { env, calls } = aiEnv(async () => ({ description: 'NO' }));
  assert.equal((await post(env, { image: B64, question: 'q' }, { origin: null })).status, 403);
  assert.equal((await post(env, { image: B64, question: 'q' }, { origin: 'https://evil.example' })).status, 403);
  const get = await worker.fetch(new Request('https://w.example/cf/check', { headers: { Origin: ORIGIN } }), env);
  assert.equal(get.status, 405);
  assert.equal(calls.length, 0);
  const none = await post(base, { image: B64, question: 'q' });
  assert.equal(none.status, 501);
  assert.deepEqual(await none.json(), { error: 'unavailable' });
});

// ---- /cf/image: flux-schnell's false-positive NSFW refusals (8007) ----
const postImage = (e, body) => worker.fetch(new Request('https://w.example/cf/image', {
  method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': `13.0.0.${++n}` }, body: JSON.stringify(body),
}), e);
const NSFW = () => { throw new Error('8007: Input prompt contains NSFW content.'); };

test('cf image: an 8007 NSFW refusal is retried; a later success is returned', async () => {
  let k = 0;
  const { env, calls } = aiEnv(async () => (++k < 3 ? NSFW() : { image: B64 }));
  const res = await postImage(env, { prompt: 'a boy in a park' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2], calls[0], 'the same input every time');
});

test('cf image: after 3 NSFW refusals the answer is 422 blocked (not 502, not quota)', async () => {
  const { env, calls } = aiEnv(async () => NSFW());
  const res = await postImage(env, { prompt: 'a boy in a park' });
  assert.equal(res.status, 422);
  assert.equal((await res.json()).error, 'blocked');
  assert.equal(calls.length, 3);
});

test('cf image: other errors are not retried', async () => {
  const quota = aiEnv(async () => { throw new Error('4006: daily free allocation'); });
  assert.equal((await postImage(quota.env, { prompt: 'p' })).status, 429);
  assert.equal(quota.calls.length, 1);
  const other = aiEnv(async () => { throw new Error('5006: bad input'); });
  assert.equal((await postImage(other.env, { prompt: 'p' })).status, 502);
  assert.equal(other.calls.length, 1);
});

test('cf check: a numeric response (people count) becomes a string answer', async () => {
  const { env } = aiEnv(async () => ({ response: 2 }));
  assert.deepEqual(await (await post(env, { image: B64, question: 'How many?' })).json(), { answer: '2' });
});

test('cf text: reasoning text in <think> tags is removed from the answer', async () => {
  const { stripThinking } = await import('../src/cf.js');
  assert.equal(stripThinking('<think>plan the story</think>\n{"a":1}'), '{"a":1}');
  assert.equal(stripThinking('half a thought</think> Salom'), 'Salom');
  assert.equal(stripThinking('Oddiy javob'), 'Oddiy javob');
});
