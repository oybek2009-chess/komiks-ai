import test from 'node:test';
import assert from 'node:assert/strict';
import { ProviderError } from '../js/ai/errors.js';
import { createProject } from '../js/core/project.js';
import { generateComic } from '../js/core/generate.js';

const err = (p, kind = 'server') => new ProviderError(`${p} ${kind}`, { provider: p, kind });

function panelsJson(n) {
  return JSON.stringify({
    panels: Array.from({ length: n }, (_, i) => ({
      description: `scene ${i + 1}`, characters: ['Ali'], location: null,
      dialogue: [{ character: 'Ali', text: `salom ${i + 1}`, kind: 'speech' }],
    })),
  });
}

// imageFn(providerId, callIndex, opts) may throw; default returns a blob.
function fake(id, { paid = false, configured = true, imageFn, n = 5 } = {}) {
  const p = {
    id, name: id, paid, calls: [], textCalls: [],
    isConfigured: () => configured,
    async generateText(prompt, opts) {
      p.textCalls.push({ prompt, opts });
      // fixed identities (made once, on the first draw)
      if (prompt.startsWith('Write a fixed visual identity')) return JSON.stringify(Object.fromEntries([...prompt.matchAll(/^([CL]\d+):/gm)].map((m) => [m[1], 'short black hair, brown eyes, red jacket'])));
      return opts.json ? panelsJson(n) : 'Generated script';
    },
    async generateImage(prompt, opts) {
      p.calls.push({ prompt, opts });
      if (imageFn) return imageFn(id, p.calls.length, opts);
      return new Blob([`img-${id}`], { type: 'image/png' });
    },
  };
  return p;
}

function env(over = {}) {
  const images = new Map();
  let seq = 0;
  const saved = [];
  const project = over.project ?? (() => {
    const pr = createProject('T');
    pr.script = 'A story';
    pr.panelCountTarget = 5;
    pr.defaultTemplate = 4; // legacy grid; the dynamic default has its own tests
    pr.characters = [{ id: 'c1', name: 'Ali', description: 'boy', seed: 77, refImageId: 'ref1' }];
    return pr;
  })();
  images.set('ref1', new Blob(['ref'], { type: 'image/png' }));
  const providers = over.providers ?? [fake('gemini', { paid: true }), fake('pollinations')];
  const opts = {
    settings: { order: ['gemini', 'openai', 'pollinations'], keys: {} },
    providers,
    saveImage: async (b) => { const id = `img${++seq}`; images.set(id, b); return id; },
    loadImage: async (id) => images.get(id),
    saveProject: async (p) => { saved.push(JSON.parse(JSON.stringify(p))); },
    confirmPaid: async () => true,
    onProgress: (e) => (over.progress ??= []).push(e),
    sleep: async () => {},
    mode: 'all',
    ...over.opts,
  };
  return { project, opts, saved, images, providers, progress: () => over.progress ?? [] };
}
const allPanels = (p) => p.pages.flatMap((pg) => pg.panels);

test('full run splits into ceil(n/template) pages, all done, saves after each panel', async () => {
  const e = env();
  const { project, failed } = await generateComic(e.project, e.opts);
  assert.equal(failed, 0);
  assert.equal(project.pages.length, 2);
  assert.deepEqual(project.pages.map((p) => p.panels.length), [4, 1]);
  const panels = allPanels(project);
  assert.ok(panels.every((p) => p.status === 'done' && p.imageId && p.provider === 'gemini' && p.error === null));
  const withImages = e.saved.filter((s) => allPanels(s).some((p) => p.imageId));
  assert.equal(withImages.length, 5);
  assert.deepEqual(withImages.map((s) => allPanels(s).filter((p) => p.imageId).length), [1, 2, 3, 4, 5]);
});

test('image call gets rect, refs, seed of first character, settings', async () => {
  const e = env();
  await generateComic(e.project, e.opts);
  const gem = e.providers[0].calls;
  assert.equal(gem.length, 5);
  assert.equal(gem[0].opts.seed, 77);
  assert.equal(gem[0].opts.refs.length, 1);
  assert.equal(await gem[0].opts.refs[0].text(), 'ref');
  assert.ok(gem[0].opts.rect.w > 0);
  assert.equal(gem[0].opts.settings, e.opts.settings);
  assert.match(gem[0].prompt, /wordless illustration/i);
  assert.match(gem[0].prompt, /no lettering, no signature, no watermark\.$/);
  assert.doesNotMatch(gem[0].prompt, /speech bubbles|captions/i);
});

test('reviewBeforeImages stops after split with no images', async () => {
  const e = env();
  e.project.reviewBeforeImages = true;
  const { project, failed } = await generateComic(e.project, e.opts);
  assert.equal(failed, 0);
  assert.equal(allPanels(project).length, 5);
  assert.ok(allPanels(project).every((p) => !p.imageId && p.status === 'empty'));
  assert.equal(e.providers[0].calls.length + e.providers[1].calls.length, 0);
});

test('provider exhausted at panel 3 -> panels 3+ use next provider', async () => {
  const gem = fake('gemini', { paid: true, imageFn: (id, i) => { if (i >= 3) throw err('gemini', 'auth'); return new Blob(['g']); } });
  const e = env({ providers: [gem, fake('pollinations')] });
  const { project, failed } = await generateComic(e.project, e.opts);
  assert.equal(failed, 0);
  assert.deepEqual(allPanels(project).map((p) => p.provider), ['gemini', 'gemini', 'pollinations', 'pollinations', 'pollinations']);
  assert.equal(gem.calls.length, 3);
});

test('all providers failing at panel 2 -> panel 1 done, rest error, failed === n-1', async () => {
  let total = 0;
  const imageFn = (id) => { total++; if (total >= 2) throw err(id, 'auth'); return new Blob(['x']); };
  const e = env({ providers: [fake('gemini', { paid: true, imageFn }), fake('pollinations', { imageFn })] });
  const { project, failed } = await generateComic(e.project, e.opts);
  const ps = allPanels(project);
  assert.equal(failed, 4);
  assert.equal(ps[0].status, 'done');
  assert.ok(ps.slice(1).every((p) => p.status === 'error' && p.error));
  assert.equal(total, 1 + 2); // panel1 ok, panel2 tried on both providers, no further calls
  assert.equal(e.saved.at(-1).pages[0].panels[3].status, 'error');
});

// Run a first full pass, then return panel/page ids and image ids for comparisons.
async function firstPass(e) {
  await generateComic(e.project, e.opts);
  return { pageIds: e.project.pages.map((p) => p.id), panelIds: allPanels(e.project).map((p) => p.id), imageIds: allPanels(e.project).map((p) => p.imageId) };
}
const textProviders = () => [fake('gemini', { paid: true }), fake('pollinations')];

test("mode 'missing' calls image gen only for error panels", async () => {
  const e = env();
  const before = await firstPass(e);
  allPanels(e.project)[2].status = 'error';
  const [gem, pol] = textProviders();
  await generateComic(e.project, { ...e.opts, mode: 'missing', providers: [gem, pol] });
  assert.equal(gem.calls.length, 1);
  assert.equal(gem.textCalls.length + pol.textCalls.length, 0);
  assert.deepEqual(e.project.pages.map((p) => p.id), before.pageIds);
  const ps = allPanels(e.project);
  assert.deepEqual(ps.map((p) => p.id), before.panelIds);
  ps.forEach((p, i) => (i === 2 ? assert.notEqual(p.imageId, before.imageIds[i]) : assert.equal(p.imageId, before.imageIds[i])));
});

test('empty script and idea rejects', async () => {
  const e = env();
  e.project.script = ''; e.project.idea = '';
  await assert.rejects(generateComic(e.project, e.opts), { message: "Ssenariy yoki g'oya kiriting" });
});

test('idea only: script stage generates script then splits', async () => {
  const e = env();
  e.project.script = ''; e.project.idea = 'a dog';
  const { project } = await generateComic(e.project, e.opts);
  assert.equal(project.script, 'Generated script');
  assert.equal(allPanels(project).length, 5);
  assert.ok(e.progress().some((x) => x.stage === 'script'));
});

test('no keys: gemini skipped silently, pollinations used, no confirm', async () => {
  let confirms = 0;
  const e = env({ providers: [fake('gemini', { paid: true, configured: false }), fake('pollinations')], opts: { confirmPaid: async () => { confirms++; return true; } } });
  const { project } = await generateComic(e.project, e.opts);
  assert.ok(allPanels(project).every((p) => p.provider === 'pollinations'));
  assert.equal(confirms, 0);
});

test('character sheet created for characters without ref; failure is non-fatal', async () => {
  const e = env();
  e.project.characters = [
    { id: 'c1', name: 'Ali', description: 'boy', seed: 5, refImageId: null },
    { id: 'c2', name: 'Vali', description: 'girl', seed: 6, refImageId: null },
  ];
  // Sheet 1 succeeds on gemini; sheet 2 fails on gemini and then on pollinations.
  const gem = fake('gemini', { paid: true, imageFn: (id, i) => { if (i === 2) throw err(id, 'blocked'); return new Blob(['g']); } });
  const pol = fake('pollinations', { imageFn: (id, i) => { if (i === 1) throw err(id, 'blocked'); return new Blob(['p']); } });
  const { project, failed } = await generateComic(e.project, { ...e.opts, providers: [gem, pol] });
  assert.ok(project.characters[0].refImageId);
  assert.ok(!project.characters[1].refImageId);
  assert.equal(failed, 0);
  assert.equal(allPanels(project).length, 5);
  assert.deepEqual(gem.calls[0].opts.rect, { x: 0, y: 0, w: 1024, h: 1024 });
  assert.equal(gem.calls[0].opts.seed, 5);
});

test('allOneProvider uses only first configured provider, redraws images only', async () => {
  const e = env();
  const before = await firstPass(e);
  e.project.script = ''; e.project.idea = '';
  const gem = fake('gemini', { paid: true, configured: false });
  const oa = fake('openai', { paid: true });
  const pol = fake('pollinations');
  const { project, failed } = await generateComic(e.project, { ...e.opts, mode: 'allOneProvider', providers: [gem, oa, pol] });
  assert.equal(failed, 0);
  assert.deepEqual(allPanels(project).map((p) => p.id), before.panelIds);
  assert.deepEqual(project.pages.map((p) => p.id), before.pageIds);
  assert.equal(gem.textCalls.length + oa.textCalls.length + pol.textCalls.length, 0);
  assert.ok(allPanels(project).every((p) => p.provider === 'openai'));
  assert.equal(oa.calls.length, 5);
  assert.equal(pol.calls.length, 0);
});

test('allOneProvider: provider failure does not fall back', async () => {
  const e = env();
  await firstPass(e);
  const oa = fake('openai', { paid: true, imageFn: () => { throw err('openai', 'auth'); } });
  const pol = fake('pollinations');
  const { failed } = await generateComic(e.project, { ...e.opts, mode: 'allOneProvider', providers: [oa, pol], settings: { order: ['openai', 'pollinations'] } });
  assert.equal(failed, 5);
  assert.equal(pol.calls.length, 0);
});

test("mode 'images' skips split and regenerates all", async () => {
  const e = env();
  await generateComic(e.project, e.opts);
  const ids = allPanels(e.project).map((p) => p.id);
  const gem = fake('gemini', { paid: true });
  const { project } = await generateComic(e.project, { ...e.opts, mode: 'images', providers: [gem, fake('pollinations')] });
  assert.deepEqual(allPanels(project).map((p) => p.id), ids);
  assert.equal(gem.calls.length, 5);
});

test('panelIds regenerates only listed panels', async () => {
  const e = env();
  const before = await firstPass(e);
  const [gem, pol] = textProviders();
  await generateComic(e.project, { ...e.opts, panelIds: [before.panelIds[1]], providers: [gem, pol] });
  assert.equal(gem.calls.length, 1);
  assert.equal(gem.textCalls.length + pol.textCalls.length, 0);
  assert.deepEqual(e.project.pages.map((p) => p.id), before.pageIds);
  const ps = allPanels(e.project);
  assert.deepEqual(ps.map((p) => p.id), before.panelIds);
  ps.forEach((p, i) => (i === 1 ? assert.notEqual(p.imageId, before.imageIds[i]) : assert.equal(p.imageId, before.imageIds[i])));
});

test('unreadable ref image is skipped, run continues', async () => {
  const e = env();
  e.opts.loadImage = async () => { throw new Error('gone'); };
  const { failed } = await generateComic(e.project, e.opts);
  assert.equal(failed, 0);
  assert.equal(e.providers[0].calls[0].opts.refs.length, 0);
});

test('abort saves project and rethrows AbortError', async () => {
  const ac = new AbortController();
  let n = 0;
  const gem = fake('gemini', { paid: true, imageFn: () => {
    if (++n === 2) { ac.abort(); throw new DOMException('Aborted', 'AbortError'); }
    return new Blob(['g']);
  } });
  const e = env({ providers: [gem, fake('pollinations')], opts: { signal: ac.signal } });
  await assert.rejects(generateComic(e.project, e.opts), { name: 'AbortError' });
  assert.equal(gem.calls.length, 2);
  const last = e.saved.at(-1);
  assert.equal(allPanels(last)[0].status, 'done');
  assert.notEqual(allPanels(last)[1].status, 'done');
});

test('progress reported at stage start and after each panel', async () => {
  const e = env();
  await generateComic(e.project, e.opts);
  const imgs = e.progress().filter((x) => x.stage === 'images');
  assert.equal(imgs[0].done, 0);
  assert.equal(imgs.at(-1).done, 5);
  assert.equal(imgs.at(-1).total, 5);
  assert.equal(imgs.at(-1).provider, 'gemini');
});

test('dynamic default: pages of 2..6 panels with assigned dynamic templates; image rect is the slot bounding box', async () => {
  const { pageSlots, isDynamic } = await import('../js/core/layout.js');
  const e = env();
  e.project.defaultTemplate = 'dyn';
  e.project.panelCountTarget = 9;
  delete e.project.pageCountTarget; // no page minimum here; tests/pages.test.js covers it
  e.providers.forEach((p) => { p.textCalls = []; });
  const providers = [fake('gemini', { paid: true, n: 9 }), fake('pollinations', { n: 9 })];
  const { project } = await generateComic(e.project, { ...e.opts, providers });
  assert.deepEqual(project.pages.map((p) => p.panels.length), [5, 4]);
  for (const pg of project.pages) assert.ok(isDynamic(pg.template), String(pg.template));
  assert.notEqual(project.pages[0].template, project.pages[1].template);
  const call = providers[0].calls[0];
  const slot = pageSlots(project.pages[0].template)[0];
  assert.deepEqual(call.opts.rect, slot.box);
});

// Fake whose image call refuses any prompt matching `re` (blocked never exhausts a provider).
function refusing(id, re, opts = {}) {
  const p = fake(id, opts);
  const orig = p.generateImage;
  p.generateImage = async (prompt, o) => {
    if (re.test(prompt)) { p.calls.push({ prompt, opts: o }); throw err(id, 'blocked'); }
    return orig.call(p, prompt, o);
  };
  return p;
}

test('one blocked panel is marked error and the run continues', async () => {
  const e = env({ providers: [refusing('gemini', /scene 2\b/, { paid: true }), refusing('pollinations', /scene 2\b/)] });
  const { project, failed } = await generateComic(e.project, e.opts);
  const ps = allPanels(project);
  assert.equal(failed, 1);
  assert.deepEqual(ps.map((p) => p.status), ['done', 'error', 'done', 'done', 'done']);
  assert.ok(ps[1].error);
  assert.deepEqual(ps.map((p) => p.provider ?? null), ['gemini', null, 'gemini', 'gemini', 'gemini']);
});

// A refused prompt ('blocked') never exhausts a provider, so retries can try the same panel again.
const flaky = (failures) => {
  let n = 0;
  return fake('pollinations', { imageFn: () => { if (n++ < failures) throw err('pollinations', 'blocked'); return new Blob(['ok'], { type: 'image/png' }); } });
};

test('comic.gen.retries: a failed panel image is retried that many times; default 0 retries nothing', async () => {
  const none = env({ providers: [flaky(1)] });
  const r0 = await generateComic(none.project, none.opts);
  assert.equal(r0.failed, 1); // today's behaviour: the first call failed, the panel is an error
  assert.equal(none.providers[0].calls.length, none.project.pages.flatMap((p) => p.panels).length);

  const two = env({ providers: [flaky(2)], opts: { settings: { order: ['pollinations'], keys: {}, comic: { gen: { retries: 2 } } } } });
  const r2 = await generateComic(two.project, two.opts);
  assert.equal(r2.failed, 0);
  assert.equal(two.project.pages.flatMap((p) => p.panels)[0].status, 'done');

  const one = env({ providers: [flaky(2)], opts: { settings: { order: ['pollinations'], keys: {}, comic: { gen: { retries: 1 } } } } });
  const r1 = await generateComic(one.project, one.opts);
  assert.equal(r1.failed, 1); // 1 retry is not enough for 2 failures
  assert.equal(one.project.pages.flatMap((p) => p.panels)[0].status, 'error');
});

test('createProject: review default comes from the comic.gen.review setting', () => {
  assert.equal(createProject('A').reviewBeforeImages, false);
  assert.equal(createProject('A', { review: true }).reviewBeforeImages, true);
});

test('a queued free route reports its queue through onStatus into the progress text', async () => {
  const horde = fake('horde', { imageFn: (id, n, opts) => { opts.onStatus?.('AI Horde navbati: 12 (≈40 s)'); return new Blob(['h'], { type: 'image/jpeg' }); } });
  const e = env({ providers: [horde], opts: { settings: { order: ['horde'], keys: {} } } });
  await generateComic(e.project, e.opts);
  assert.ok(e.progress().some((p) => p.stage === 'images' && p.message === 'AI Horde navbati: 12 (≈40 s)'));
  assert.equal(typeof horde.calls[0].opts.onStatus, 'function');
});

test('onSwitch is told once per pair when the chain moves to the next provider', async () => {
  const switches = [];
  const dead = fake('server', { imageFn: () => { throw err('server', 'quota'); } });
  const e = env({ providers: [dead, fake('pollinationsFree')], opts: { settings: { order: ['server', 'pollinationsFree'], keys: {} }, onSwitch: (a, b, x) => switches.push([a, b, x.kind]) } });
  await generateComic(e.project, e.opts);
  assert.deepEqual(switches, [['server', 'pollinationsFree', 'quota']]);
});
