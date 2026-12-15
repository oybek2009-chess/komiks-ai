import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MORE_DEFAULTS, normalizeMore, routeOrder, cfDailyImages, cfImageNeurons, hordeModels, CF_IMAGE_MODELS, CF_TEXT_MODELS,
} from '../js/core/moreopts.js';
import { COMIC_DEFAULTS, normalizeComicSettings } from '../js/core/comicsettings.js';
import { createChain } from '../js/ai/chain.js';
import { ProviderError } from '../js/ai/errors.js';
import server from '../js/ai/providers/server.js';
import { createHorde } from '../js/ai/providers/horde.js';
import { CF_IMAGE_MODELS as W_IMAGE, CF_TEXT_MODELS as W_TEXT } from '../worker/src/cf.js';

test('more options: defaults, clamp and invalid values', () => {
  assert.deepEqual(normalizeMore({}), {
    gen: { ...MORE_DEFAULTS.gen }, export: { ...MORE_DEFAULTS.export }, reader: { ...MORE_DEFAULTS.reader },
  });
  assert.equal(MORE_DEFAULTS.gen.imageRoute, 'auto');
  assert.equal(MORE_DEFAULTS.gen.cfImageModel, '@cf/black-forest-labs/flux-1-schnell');
  assert.equal(MORE_DEFAULTS.gen.cfTextModel, '@cf/meta/llama-3.3-70b-instruct-fp8-fast');
  const m = normalizeMore({
    gen: { imageRoute: 'cheap', textRoute: 'nopaid', cfImageModel: '@cf/evil', cfTextModel: 3, hordeModel: 'x' },
    export: { bleed: 4, spread: 'y' },
    reader: { transition: 'zoom', background: 'red', autoplay: 1, autoplaySecs: 99, pageNumbers: 'on' },
  });
  assert.deepEqual(m, {
    gen: { ...MORE_DEFAULTS.gen }, export: { bleed: 0, spread: false },
    reader: { transition: 'slide', background: 'black', autoplay: false, autoplaySecs: 20, pageNumbers: false },
  });
  assert.equal(normalizeMore({ reader: { autoplaySecs: 1 } }).reader.autoplaySecs, 3);
  assert.equal(normalizeMore({ export: { bleed: '5' } }).export.bleed, 5);
  assert.equal(normalizeMore({ gen: { textRoute: 'quality' } }).gen.textRoute, 'quality');
});

test('comic settings carry the new groups with today\'s defaults', () => {
  const c = normalizeComicSettings({});
  assert.deepEqual(c, COMIC_DEFAULTS);
  assert.equal(c.gen.imageRoute, 'auto');
  assert.equal(c.export.bleed, 0);
  assert.equal(c.export.spread, false);
  assert.deepEqual(c.reader, { ...MORE_DEFAULTS.reader });
  assert.equal(normalizeComicSettings({ gen: { imageRoute: 'fast' } }).gen.imageRoute, 'fast');
});

const IDS = ['server', 'gemini', 'openai', 'pollinationsFree', 'horde', 'puter', 'pollinations'];
const BY = new Map(IDS.map((id) => [id, { id, paid: id === 'gemini' || id === 'openai' }]));

test('route order per mode', () => {
  assert.deepEqual(routeOrder(IDS, 'image', {}, BY), IDS);
  assert.deepEqual(routeOrder(IDS, 'image', { imageRoute: 'quality' }, BY), ['server', 'gemini', 'openai', 'puter', 'pollinations']);
  assert.deepEqual(routeOrder(IDS, 'image', { imageRoute: 'fast' }, BY), ['pollinationsFree', 'server', 'gemini', 'openai', 'horde', 'puter', 'pollinations']);
  assert.deepEqual(routeOrder(IDS, 'image', { imageRoute: 'nopaid' }, BY), ['server', 'pollinationsFree', 'horde', 'pollinations']);
  assert.deepEqual(routeOrder(IDS, 'text', { imageRoute: 'quality' }, BY), IDS);
  assert.deepEqual(routeOrder(IDS, 'text', { textRoute: 'quality' }, BY), ['server', 'gemini', 'openai', 'pollinationsFree', 'puter', 'pollinations']);
  assert.deepEqual(routeOrder(IDS, 'text', { textRoute: 'fast' }, BY)[0], 'pollinationsFree');
});

const fake = (id, extra = {}) => ({ id, name: id, paid: false, isConfigured: () => true, generateText() {}, generateImage() {}, ...extra });
const quota = (id) => new ProviderError(`${id} quota`, { provider: id, kind: 'quota' });

function chainWith(gen, providers, extra = {}) {
  return createChain({
    providers, order: providers.map((p) => p.id), settings: { comic: { gen } },
    confirmPaid: async () => true, sleep: async () => {}, onUsage: () => {}, ...extra,
  });
}

test('chain: Tezkor tries Pollinations (free) first for images', async () => {
  const calls = [];
  const chain = chainWith({ imageRoute: 'fast' }, [fake('server'), fake('pollinationsFree'), fake('horde')]);
  const r = await chain.run('image', async (p) => { calls.push(p.id); return 1; });
  assert.equal(r.provider, 'pollinationsFree');
  assert.deepEqual(calls, ['pollinationsFree']);
});

test('chain: Faqat sifatli never uses the watermarked routes and stops with a clear message', async () => {
  const calls = [];
  const chain = chainWith({ imageRoute: 'quality' }, [fake('server'), fake('pollinationsFree'), fake('horde')]);
  await assert.rejects(chain.run('image', async (p) => { calls.push(p.id); throw quota(p.id); }), (e) => {
    assert.match(e.message, /Sifatli/);
    assert.equal(e.kind, 'quota');
    return true;
  });
  assert.deepEqual([...new Set(calls)], ['server']);
});

test('chain: Hech qachon pullik emas never offers Puter or a paid provider', async () => {
  const asked = [];
  const chain = chainWith({ imageRoute: 'nopaid' }, [
    fake('server'), fake('gemini', { paid: true }), fake('puter', { needsConsent: () => true }),
  ], { confirmPaid: async (p) => { asked.push(p.id); return true; }, confirmConsent: async (p) => { asked.push(p.id); return true; } });
  await assert.rejects(chain.run('image', async (p) => { throw quota(p.id); }));
  assert.deepEqual(asked, []);
});

test('chain: Puter consent still needs every free route before it spent, in the mode order', async () => {
  const asked = [];
  const chain = chainWith({ imageRoute: 'fast' }, [fake('server'), fake('pollinationsFree'), fake('puter', { needsConsent: () => true })],
    { confirmConsent: async (p) => { asked.push(p.id); return false; } });
  await assert.rejects(chain.run('image', async (p) => { throw new ProviderError('x', { provider: p.id, kind: p.id === 'server' ? 'server' : 'quota' }); }));
  assert.deepEqual(asked, []); // server failed with a server error, not quota
});

test('chain: text quality leaves AI Horde text out; image modes leave text alone', async () => {
  const calls = [];
  const chain = chainWith({ textRoute: 'quality', imageRoute: 'fast' }, [fake('server'), fake('pollinationsFree'), fake('horde')]);
  await assert.rejects(chain.run('text', async (p) => { calls.push(p.id); throw quota(p.id); }));
  assert.deepEqual([...new Set(calls)], ['server', 'pollinationsFree']);
});

test('chain: a success is counted for the meter', async () => {
  const seen = [];
  const chain = chainWith({}, [fake('server')], { onUsage: (id, cap) => seen.push([id, cap]) });
  await chain.run('image', async () => 1);
  await chain.run('text', async () => 't');
  assert.deepEqual(seen, [['server', 'image'], ['server', 'text']]);
});

test('Cloudflare estimate follows the steps and the model', () => {
  assert.equal(cfImageNeurons('@cf/black-forest-labs/flux-1-schnell', 6), 76.8);
  assert.equal(cfDailyImages('@cf/black-forest-labs/flux-1-schnell', 6), 130);
  assert.equal(cfDailyImages('@cf/black-forest-labs/flux-1-schnell', 4), 173);
  assert.equal(cfDailyImages('@cf/black-forest-labs/flux-2-klein-4b', 6), 95);
});

test('app and worker allow the same Workers AI models', () => {
  assert.deepEqual(Object.keys(CF_IMAGE_MODELS), Object.keys(W_IMAGE));
  assert.deepEqual(Object.keys(CF_TEXT_MODELS), Object.keys(W_TEXT));
});

const realFetch = globalThis.fetch;
test('server: the chosen Workers AI models go with /cf/image and /cf/text; the defaults send none', async () => {
  const bodies = {};
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname;
    bodies[path] = JSON.parse(init.body);
    if (path === '/gemini/generate') return new Response('{"error":"no_key"}', { status: 503 });
    if (path === '/cf/text') return new Response('{"text":"ok"}', { status: 200, headers: { 'content-type': 'application/json' } });
    return new Response(new Uint8Array([0xff, 0xd8, 0xff, 1]), { status: 200, headers: { 'content-type': 'image/jpeg' } });
  };
  try {
    const base = { proxyUrl: 'https://p.example' };
    await server.generateText('hi', { settings: base });
    await server.generateImage('cat', { settings: base, rect: { w: 1, h: 1 } });
    assert.equal(bodies['/cf/text'].model, undefined);
    assert.equal(bodies['/cf/image'].model, undefined);
    const s = { ...base, comic: { gen: { cfImageModel: '@cf/black-forest-labs/flux-2-klein-4b', cfTextModel: '@cf/mistralai/mistral-small-3.1-24b-instruct' } } };
    await server.generateText('hi', { settings: s });
    await server.generateImage('cat', { settings: s, rect: { w: 1, h: 1 } });
    assert.equal(bodies['/cf/text'].model, '@cf/mistralai/mistral-small-3.1-24b-instruct');
    assert.equal(bodies['/cf/image'].model, '@cf/black-forest-labs/flux-2-klein-4b');
  } finally { globalThis.fetch = realFetch; }
});

test('horde: the preferred model goes first; the default keeps today\'s list', async () => {
  assert.deepEqual(hordeModels('Juggernaut XL'), ['Juggernaut XL', 'AlbedoBase XL (SDXL)', 'SDXL 1.0', 'DreamShaper XL']);
  const sent = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).endsWith('/generate/async')) { sent.push(JSON.parse(init.body).models); return new Response('{"id":"j1"}', { status: 202, headers: { 'content-type': 'application/json' } }); }
    if (String(url).includes('/generate/check/')) return new Response('{"done":true}', { headers: { 'content-type': 'application/json' } });
    return new Response(JSON.stringify({ generations: [{ img: Buffer.from('x').toString('base64') }] }), { headers: { 'content-type': 'application/json' } });
  };
  try {
    const h = createHorde({ sleep: async () => {}, toJpeg: async (b) => b, pollMs: 0 });
    await h.generateImage('p', { rect: { w: 1, h: 1 } });
    await h.generateImage('p', { rect: { w: 1, h: 1 }, settings: { comic: { gen: { hordeModel: 'DreamShaper XL' } } } });
    assert.deepEqual(sent[0], ['AlbedoBase XL (SDXL)', 'SDXL 1.0', 'Juggernaut XL', 'DreamShaper XL']);
    assert.equal(sent[1][0], 'DreamShaper XL');
  } finally { globalThis.fetch = realFetch; }
});
