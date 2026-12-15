import test from 'node:test';
import assert from 'node:assert/strict';
import { ProviderError, classifyHttp } from '../js/ai/errors.js';
import { createChain } from '../js/ai/chain.js';

function fake(id, { paid = true, configured = true } = {}) {
  return { id, name: id, paid, isConfigured: () => configured, generateText() {}, generateImage() {} };
}
function setup(over = {}) {
  const providers = over.providers || [fake('gemini'), fake('openai'), fake('pollinations', { paid: false })];
  const sleeps = [];
  const confirms = [];
  const switches = [];
  const chain = createChain({
    providers,
    order: over.order || ['gemini', 'openai', 'pollinations'],
    settings: {},
    confirmPaid: async (p) => { confirms.push(p.id); return over.confirm ?? true; },
    onSwitch: (a, b, e) => switches.push([a, b, e.kind]),
    sleep: async (ms) => { sleeps.push(ms); },
  });
  return { chain, sleeps, confirms, switches };
}
const err = (p, kind, retryAfter = null) => new ProviderError(`${p} ${kind}`, { provider: p, kind, retryAfter });

test('classifyHttp maps statuses', () => {
  assert.equal(classifyHttp('g', 429, '', { get: () => '7' }).kind, 'quota');
  assert.equal(classifyHttp('g', 429, '', { get: () => '7' }).retryAfter, 7);
  assert.equal(classifyHttp('g', 401, '').kind, 'auth');
  assert.equal(classifyHttp('g', 403, '').kind, 'auth');
  assert.equal(classifyHttp('g', 400, 'blocked by SAFETY').kind, 'blocked');
  assert.equal(classifyHttp('g', 400, 'bad field').kind, 'badrequest');
  assert.equal(classifyHttp('g', 503, '').kind, 'server');
  assert.equal(classifyHttp('g', 429, '').retryAfter, null);
});

test('(a) first provider succeeds', async () => {
  const { chain } = setup();
  const r = await chain.run('text', async (p) => 'ok-' + p.id);
  assert.deepEqual(r, { value: 'ok-gemini', provider: 'gemini' });
});

test('(b) quota twice: one retry after 5000ms, then openai, sticky', async () => {
  const { chain, sleeps, switches } = setup();
  const calls = [];
  const fn = async (p) => { calls.push(p.id); if (p.id === 'gemini') throw err('gemini', 'quota'); return p.id; };
  const r = await chain.run('image', fn);
  assert.equal(r.provider, 'openai');
  assert.deepEqual(sleeps, [5000]);
  assert.deepEqual(calls, ['gemini', 'gemini', 'openai']);
  assert.ok(chain.exhausted.has('gemini'));
  assert.deepEqual(switches, [['gemini', 'openai', 'quota']]);
  calls.length = 0;
  await chain.run('image', fn);
  assert.deepEqual(calls, ['openai']);
});

test('quota retryAfter capped at 20s; retry can succeed', async () => {
  const { chain, sleeps } = setup();
  let n = 0;
  const r = await chain.run('text', async (p) => { if (n++ === 0) throw err(p.id, 'quota', 99); return 'x'; });
  assert.equal(r.provider, 'gemini');
  assert.deepEqual(sleeps, [20000]);
});

test('(c) no keys: only pollinations, confirmPaid never called', async () => {
  const { chain, confirms } = setup({ providers: [fake('gemini', { configured: false }), fake('openai', { configured: false }), fake('pollinations', { paid: false })] });
  const calls = [];
  const r = await chain.run('image', async (p) => { calls.push(p.id); return 1; });
  assert.equal(r.provider, 'pollinations');
  assert.deepEqual(calls, ['pollinations']);
  assert.deepEqual(confirms, []);
});

test('(d) confirmPaid false skips paid providers', async () => {
  const { chain, confirms } = setup({ confirm: false });
  const calls = [];
  const r = await chain.run('text', async (p) => { calls.push(p.id); return 1; });
  assert.equal(r.provider, 'pollinations');
  assert.deepEqual(calls, ['pollinations']);
  assert.deepEqual(confirms, ['gemini', 'openai']);
  await chain.run('text', async () => 1);
  assert.deepEqual(confirms, ['gemini', 'openai']);
});

test('(e) blocked does not exhaust', async () => {
  const { chain } = setup();
  const calls = [];
  const fn = async (p) => { calls.push(p.id); if (p.id === 'gemini' && calls.length === 1) throw err('gemini', 'blocked'); return p.id; };
  assert.equal((await chain.run('image', fn)).provider, 'openai');
  assert.equal(chain.exhausted.has('gemini'), false);
  assert.equal((await chain.run('image', fn)).provider, 'gemini');
});

test('auth/server/network/timeout exhaust immediately', async () => {
  for (const kind of ['auth', 'server', 'network', 'timeout']) {
    const { chain, sleeps } = setup();
    const r = await chain.run('text', async (p) => { if (p.id === 'gemini') throw err('gemini', kind); return p.id; });
    assert.equal(r.provider, 'openai');
    assert.ok(chain.exhausted.has('gemini'));
    assert.deepEqual(sleeps, []);
  }
});

test('(f) all fail -> Hech bir xizmat ishlamadi with last error kind', async () => {
  const { chain } = setup();
  await assert.rejects(
    chain.run('text', async (p) => { throw err(p.id, p.id === 'pollinations' ? 'timeout' : 'auth'); }),
    (e) => e instanceof ProviderError && e.message === 'Hech bir xizmat ishlamadi' && e.kind === 'timeout',
  );
});

test('(g) pollinations forced last', async () => {
  const { chain } = setup({ order: ['pollinations', 'gemini'] });
  const r = await chain.run('text', async (p) => p.id);
  assert.equal(r.provider, 'gemini');
});

test('final error keeps provenance when nothing is attempted', async () => {
  const { chain } = setup();
  const fail = async (p) => { throw err(p.id, 'auth'); };
  await assert.rejects(chain.run('text', fail));
  await assert.rejects(chain.run('text', async () => 1), (e) => e.kind === 'auth' && e.provider === 'pollinations' && e.message === 'Hech bir xizmat ishlamadi');
});

test('concurrent runs ask confirmPaid once', async () => {
  const providers = [fake('gemini'), fake('pollinations', { paid: false })];
  let n = 0;
  const chain = createChain({ providers, order: ['gemini'], settings: {}, sleep: async () => {},
    confirmPaid: async () => { n++; await new Promise((r) => setImmediate(r)); return true; } });
  await Promise.all([chain.run('text', async (p) => p.id), chain.run('text', async (p) => p.id)]);
  assert.equal(n, 1);
});

test('throwing confirmPaid counts as decline', async () => {
  const providers = [fake('gemini'), fake('pollinations', { paid: false })];
  const chain = createChain({ providers, order: ['gemini'], settings: {}, sleep: async () => {},
    confirmPaid: async () => { throw new Error('dialog failed'); } });
  const r = await chain.run('text', async (p) => p.id);
  assert.equal(r.provider, 'pollinations');
});

test('concurrent quota: second run does not retry after first exhausts', async () => {
  const providers = [fake('gemini'), fake('openai')];
  const releases = [];
  const chain = createChain({ providers, order: ['gemini', 'openai'], settings: {}, confirmPaid: async () => true,
    sleep: () => new Promise((r) => releases.push(r)) });
  const calls = [];
  const fn = async (p) => { calls.push(p.id); if (p.id === 'gemini') throw err('gemini', 'quota'); return p.id; };
  const a = chain.run('text', fn);
  const b = chain.run('text', fn);
  const tick = () => new Promise((r) => setImmediate(r));
  await tick();
  assert.equal(releases.length, 2);
  releases[0](); await tick();
  assert.ok(chain.exhausted.has('gemini'));
  releases[1]();
  const [ra, rb] = await Promise.all([a, b]);
  assert.equal(ra.provider, 'openai');
  assert.equal(rb.provider, 'openai');
  assert.equal(calls.filter((c) => c === 'gemini').length, 3);
});

test('allExhausted: false while any configured provider is left, true once all are spent', async () => {
  const { chain } = setup({ providers: [fake('gemini'), fake('openai', { configured: false }), fake('pollinations', { paid: false })] });
  assert.equal(chain.allExhausted(), false);
  await assert.rejects(chain.run('image', async (p) => { throw err(p.id, 'blocked'); }));
  assert.equal(chain.allExhausted(), false); // blocked is per-prompt, providers stay usable
  await assert.rejects(chain.run('image', async (p) => { throw err(p.id, 'auth'); }));
  assert.equal(chain.allExhausted(), true); // unconfigured openai does not count
});

test('classifyHttp: a spent balance (402, also as an upstream status in a 502) is quota', () => {
  assert.equal(classifyHttp('p', 402, 'Payment Required').kind, 'quota');
  assert.equal(classifyHttp('server', 502, '{"error":"upstream","status":402,"detail":"x"}').kind, 'quota');
  assert.equal(classifyHttp('server', 502, '{"error":"upstream","status":500}').kind, 'server');
});

test('every provider out of quota: the run says the free limit is used up', async () => {
  const { createChain } = await import('../js/ai/chain.js');
  const quota = (id) => ({ id, name: id, paid: false, isConfigured: () => true, generateText: async () => { throw new ProviderError('x', { provider: id, kind: 'quota', retryAfter: 0 }); } });
  const chain = createChain({ providers: [quota('server'), quota('pollinations')], order: ['server', 'pollinations'], settings: {}, sleep: async () => {} });
  await assert.rejects(chain.run('text', async (p) => p.generateText()), (e) => e.kind === 'quota' && e.message === 'Bepul limit tugadi');
});
