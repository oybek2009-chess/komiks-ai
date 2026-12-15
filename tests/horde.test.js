import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHorde, HORDE_MODELS, HORDE_TIERS, HORDE_HEADERS } from '../js/ai/providers/horde.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
const B = 'https://aihorde.net/api/v2';
const IMG = 'https://r2.example/img.webp';
const json = (o, status = 200, headers = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...headers } });
const webp = () => new Response(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]), { status: 200, headers: { 'content-type': 'image/webp' } });

// checks: list of check bodies returned in turn (the last one repeats)
function server({ submit = () => json({ id: 'job1' }, 202), checks = [{ done: true }], status = () => json({ generations: [{ img: IMG, censored: false }] }) } = {}) {
  const calls = [];
  let k = 0;
  globalThis.fetch = async (url, init = {}) => {
    url = String(url);
    const method = init.method ?? 'GET';
    calls.push({ url, method, init });
    if (url === `${B}/generate/async`) return submit(calls.filter((c) => c.url === url).length, JSON.parse(init.body));
    if (url.startsWith(`${B}/generate/check/`)) return json({ is_possible: true, faulted: false, ...checks[Math.min(k++, checks.length - 1)] });
    if (url.startsWith(`${B}/generate/status/`)) return method === 'DELETE' ? json({ ok: true }) : status();
    if (url === IMG) return webp();
    throw new Error(`unexpected ${url}`);
  };
  return calls;
}
function clock() {
  const c = { t: 0, sleeps: [] };
  c.now = () => c.t;
  c.sleep = async (ms, signal) => { if (signal?.aborted) throw new DOMException('Aborted', 'AbortError'); c.sleeps.push(ms); c.t += ms; };
  return c;
}
const toJpeg = async (blob) => new Blob([await blob.arrayBuffer()], { type: 'image/jpeg' });
const make = (c, extra = {}) => createHorde({ now: c.now, sleep: c.sleep, toJpeg, ...extra });
const rect = { w: 800, h: 600 };

test('submit: anonymous key, Client-Agent, SDXL models, size from rect on the first tier, no NSFW', async () => {
  const c = clock();
  const calls = server();
  const blob = await make(c).generateImage('a fox', { rect, seed: 5 });
  assert.equal(blob.type, 'image/jpeg');
  const sub = calls[0];
  assert.equal(sub.url, `${B}/generate/async`);
  assert.equal(sub.init.headers.apikey, '0000000000');
  assert.equal(sub.init.headers['Client-Agent'], 'komiks-ai:1.0:github.com/oybek2009-chess/komiks-ai');
  assert.deepEqual(HORDE_HEADERS, sub.init.headers);
  const body = JSON.parse(sub.init.body);
  assert.equal(body.prompt, 'a fox');
  assert.deepEqual(body.models, HORDE_MODELS);
  assert.equal(body.nsfw, false);
  assert.equal(body.censor_nsfw, true);
  assert.equal(body.params.n, 1);
  assert.equal(body.params.seed, '5');
  assert.equal(Math.max(body.params.width, body.params.height), HORDE_TIERS[0].long);
  assert.equal(body.params.width % 64, 0);
  assert.equal(body.params.height % 64, 0);
  assert.deepEqual(calls.map((x) => `${x.method} ${x.url.replace(B, '')}`), ['POST /generate/async', 'GET /generate/check/job1', 'GET /generate/status/job1', `GET ${IMG}`]);
});

test('poll: every 5 s until done, queue position and wait time reported in Uzbek', async () => {
  const c = clock();
  server({ checks: [{ done: false, queue_position: 12, wait_time: 40 }, { done: false, queue_position: 3, wait_time: 9, processing: 1 }, { done: true }] });
  const seen = [];
  await make(c).generateImage('x', { rect, onStatus: (m) => seen.push(m) });
  assert.deepEqual(seen, ['AI Horde navbati: 12 (≈40 s)', 'AI Horde navbati: 3 (≈9 s)']);
  assert.ok(c.sleeps.every((ms) => ms >= 4000 && ms <= 6000));
  assert.equal(c.sleeps.length, 3);
});

test('kudos refusal (403 KudosUpfront) steps down the size ladder and remembers the working tier', async () => {
  const c = clock();
  const kudos = () => json({ message: 'requires 21 kudos', rc: 'KudosUpfront' }, 403);
  const sizes = [];
  const h = make(c);
  server({ submit: (n, body) => { sizes.push([body.params.width, body.params.height, body.models]); return n < 3 ? kudos() : json({ id: 'j' }, 202); } });
  await h.generateImage('x', { rect: { w: 1, h: 1 } });
  assert.deepEqual(sizes.map((s) => s[0]), HORDE_TIERS.slice(0, 3).map((t) => t.long));
  sizes.length = 0;
  server({ submit: (n, body) => { sizes.push([body.params.width]); return json({ id: 'j' }, 202); } });
  await h.generateImage('x', { rect: { w: 1, h: 1 } });
  assert.deepEqual(sizes, [[HORDE_TIERS[2].long]]);
  assert.ok(HORDE_TIERS.at(-1).long <= 768 && HORDE_TIERS.at(-1).long >= 512);
});

test('every tier refused for kudos: quota-free server error, no job left behind', async () => {
  const c = clock();
  const calls = server({ submit: () => json({ rc: 'KudosUpfront' }, 403) });
  await assert.rejects(make(c).generateImage('x', { rect }), (e) => e.kind === 'server' && e.provider === 'horde');
  assert.equal(calls.filter((x) => x.method === 'DELETE').length, 0);
});

test('too many anonymous prompts (429) is quota', async () => {
  const c = clock();
  server({ submit: () => json({ rc: 'TooManyPrompts' }, 429, { 'retry-after': '30' }) });
  await assert.rejects(make(c).generateImage('x', { rect }), (e) => e.kind === 'quota' && e.retryAfter === 30);
});

test('faulted job is a server error and is cancelled', async () => {
  const c = clock();
  const calls = server({ checks: [{ done: false, faulted: true }] });
  await assert.rejects(make(c).generateImage('x', { rect }), (e) => e.kind === 'server');
  assert.equal(calls.filter((x) => x.method === 'DELETE' && x.url === `${B}/generate/status/job1`).length, 1);
});

test('after 6 minutes the job is cancelled with DELETE and the error is server', async () => {
  const c = clock();
  const calls = server({ checks: [{ done: false, queue_position: 99, wait_time: 900 }] });
  await assert.rejects(make(c).generateImage('x', { rect }), (e) => e.kind === 'server' && /6 daqiqa|timeout/i.test(e.message));
  assert.ok(c.t >= 6 * 60 * 1000 && c.t <= 6 * 60 * 1000 + 6000);
  assert.equal(calls.filter((x) => x.method === 'DELETE').length, 1);
});

test('abort while polling cancels the job and rethrows AbortError', async () => {
  const c = clock();
  const ac = new AbortController();
  const calls = server({ checks: [{ done: false, queue_position: 1, wait_time: 5 }] });
  const p = make(c).generateImage('x', { rect, signal: ac.signal, onStatus: () => ac.abort() });
  await assert.rejects(p, (e) => e.name === 'AbortError');
  assert.equal(calls.filter((x) => x.method === 'DELETE').length, 1);
});

test('a censored result is a refused prompt; a missing image is a server error', async () => {
  const c = clock();
  server({ status: () => json({ generations: [{ img: IMG, censored: true }] }) });
  await assert.rejects(make(c).generateImage('x', { rect }), (e) => e.kind === 'blocked');
  server({ status: () => json({ generations: [] }) });
  await assert.rejects(make(c).generateImage('x', { rect }), (e) => e.kind === 'server');
});

test('jobs run one at a time (anonymous queue), without blocking other code', async () => {
  const c = clock();
  const order = [];
  server({ submit: (n) => { order.push(`submit${n}`); return json({ id: `j${n}` }, 202); } });
  const h = make(c);
  await Promise.all([h.generateImage('a', { rect }), h.generateImage('b', { rect })]);
  assert.deepEqual(order, ['submit1', 'submit2']);
});

test('the default converter keeps the blob when there is no canvas (Node)', async () => {
  const c = clock();
  server();
  const blob = await createHorde({ now: c.now, sleep: c.sleep }).generateImage('x', { rect });
  assert.equal(blob.type, 'image/webp');
});

// ---- text (anonymous, slow last resort)
function textServer(statuses) {
  const calls = [];
  let k = 0;
  globalThis.fetch = async (url, init = {}) => {
    url = String(url);
    const method = init.method ?? 'GET';
    calls.push({ url, method, body: init.body ? JSON.parse(init.body) : null });
    if (url === `${B}/generate/text/async`) return json({ id: 't1' }, 202);
    if (url === `${B}/generate/text/status/t1`) return method === 'DELETE' ? json({ ok: true }) : json({ is_possible: true, faulted: false, ...statuses[Math.min(k++, statuses.length - 1)] });
    throw new Error(`unexpected ${url}`);
  };
  return calls;
}

test('horde text: gemma chat template, listed instruct model only, code fence removed, queue shown', async () => {
  const { HORDE_TEXT_MODELS } = await import('../js/ai/providers/horde.js');
  const c = clock();
  const calls = textServer([{ done: false, queue_position: 3, wait_time: 40 }, { done: true, generations: [{ text: '```json\n{"idea": "Salom"}\n```' }] }]);
  const seen = [];
  const out = await make(c).generateText('Write an idea', { json: true, onStatus: (s) => seen.push(s) });
  assert.equal(out, '{"idea": "Salom"}');
  const body = calls[0].body;
  assert.deepEqual(body.models, HORDE_TEXT_MODELS);
  assert.ok(!HORDE_TEXT_MODELS.some((m) => /heretic|uncensored/i.test(m)));
  assert.ok(body.prompt.startsWith('<start_of_turn>user\nWrite an idea\n\nRespond with valid JSON only.<end_of_turn>'));
  assert.ok(body.prompt.endsWith('<start_of_turn>model\n'));
  assert.deepEqual(body.params.stop_sequence, ['<end_of_turn>']);
  assert.ok(seen.some((s) => /navbati: 3/.test(s)));
  assert.ok(!calls.some((x) => x.method === 'DELETE'));
});

test('horde text: timeout cancels the job; faulted is a server error', async () => {
  const c = clock();
  const calls = textServer([{ done: false }]);
  await assert.rejects(make(c).generateText('x'), (e) => e.kind === 'server' && /timeout/.test(e.message));
  assert.ok(calls.some((x) => x.method === 'DELETE' && x.url.endsWith('/generate/text/status/t1')));
  textServer([{ faulted: true }]);
  await assert.rejects(make(clock()).generateText('x'), (e) => e.kind === 'server');
});
