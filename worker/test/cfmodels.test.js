import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { CF_IMAGE_MODEL, CF_TEXT_MODEL, CF_IMAGE_MODELS, CF_TEXT_MODELS } from '../src/cf.js';

const ORIGIN = 'https://oybek2009-chess.github.io';
let n = 0;
const post = (env, path, body) => worker.fetch(new Request(`https://w.example${path}`, {
  method: 'POST', headers: { Origin: ORIGIN, 'CF-Connecting-IP': `14.0.0.${++n}` }, body: JSON.stringify(body),
}), env);
const aiEnv = (run) => {
  const calls = [];
  return { env: { ALLOWED_ORIGINS: ORIGIN, AI: { run: async (...a) => { calls.push(a); return run(...a); } } }, calls };
};
const JPEG_B64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]).toString('base64');
const PNG_B64 = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]).toString('base64');
const MSG = [{ role: 'user', content: 'hi' }];
const KLEIN = '@cf/black-forest-labs/flux-2-klein-4b';
const MISTRAL = '@cf/mistralai/mistral-small-3.1-24b-instruct';
const GEMMA = '@cf/google/gemma-4-26b-a4b-it';

test('allow-lists: the defaults first, only current catalog models', () => {
  assert.deepEqual(Object.keys(CF_IMAGE_MODELS), [CF_IMAGE_MODEL, KLEIN]);
  assert.deepEqual(Object.keys(CF_TEXT_MODELS), [CF_TEXT_MODEL, MISTRAL, GEMMA]);
});

test('cf image: an unknown model is ignored (the default runs with today\'s input)', async () => {
  const { env, calls } = aiEnv(async () => ({ image: JPEG_B64 }));
  const res = await post(env, '/cf/image', { prompt: 'a cat', steps: 6, model: '@cf/stabilityai/evil', seed: 3 });
  assert.equal(res.status, 200);
  assert.equal(calls[0][0], CF_IMAGE_MODEL);
  assert.deepEqual(calls[0][1], { prompt: 'a cat', steps: 6 });
});

test('cf image: FLUX.2 klein gets a multipart form with prompt, size and seed; PNG bytes come back as PNG', async () => {
  const { env, calls } = aiEnv(async () => ({ image: PNG_B64 }));
  const res = await post(env, '/cf/image', { prompt: 'a cat', steps: 8, model: KLEIN, width: 1000, height: 3000, seed: 7 });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/png');
  const [model, input] = calls[0];
  assert.equal(model, KLEIN);
  assert.match(input.multipart.contentType, /^multipart\/form-data; boundary=/);
  const form = await new Response(input.multipart.body, { headers: { 'content-type': input.multipart.contentType } }).formData();
  assert.equal(form.get('prompt'), 'a cat');
  assert.equal(form.get('width'), '992');
  assert.equal(form.get('height'), '1920');
  assert.equal(form.get('seed'), '7');
  assert.equal(form.get('steps'), null, 'klein has fixed steps');
});

test('cf image: klein keeps the NSFW retry and quota classification', async () => {
  let k = 0;
  const { env, calls } = aiEnv(async () => { if (k++ < 1) throw new Error('8007: NSFW'); return { image: JPEG_B64 }; });
  assert.equal((await post(env, '/cf/image', { prompt: 'p', model: KLEIN })).status, 200);
  assert.equal(calls.length, 2);
  const q = aiEnv(async () => { throw new Error('4006: daily free allocation used up'); });
  assert.equal((await post(q.env, '/cf/image', { prompt: 'p', model: KLEIN })).status, 429);
});

test('cf text: Mistral Small runs without JSON mode; the answer is { response }', async () => {
  const { env, calls } = aiEnv(async () => ({ response: ' ok ' }));
  const res = await post(env, '/cf/text', { messages: MSG, json: true, temperature: 0.5, model: MISTRAL });
  assert.deepEqual(await res.json(), { text: 'ok' });
  assert.equal(calls[0][0], MISTRAL);
  assert.deepEqual(calls[0][1], { messages: MSG, max_tokens: 4096, temperature: 0.5 });
});

test('cf text: Gemma 4 takes max_completion_tokens and answers in choices[]', async () => {
  const { env, calls } = aiEnv(async () => ({ choices: [{ message: { role: 'assistant', content: ' {"a":1} ' } }] }));
  const res = await post(env, '/cf/text', { messages: MSG, json: true, model: GEMMA });
  assert.deepEqual(await res.json(), { text: '{"a":1}' });
  assert.equal(calls[0][0], GEMMA);
  assert.deepEqual(calls[0][1], { messages: MSG, max_completion_tokens: 4096, response_format: { type: 'json_object' } });
});

test('cf text: an unknown model is ignored', async () => {
  const { env, calls } = aiEnv(async () => ({ response: 'x' }));
  await post(env, '/cf/text', { messages: MSG, model: '@cf/meta/llama-3.1-8b-instruct-fp8' });
  assert.equal(calls[0][0], CF_TEXT_MODEL);
});
