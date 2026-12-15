import test from 'node:test';
import assert from 'node:assert/strict';
import { ProviderError } from '../js/ai/errors.js';
import { createProject } from '../js/core/project.js';
import { generateComic } from '../js/core/generate.js';
import { createChain } from '../js/ai/chain.js';
import { buildImagePrompt, buildCharacterSheetPrompt, buildIdeaPrompt, buildScriptPrompt, buildSplitPrompt } from '../js/ai/prompts.js';
import { normalizeComicSettings, COMIC_DEFAULTS } from '../js/core/comicsettings.js';
import { textTemperature, imageConcurrency, requestTimeoutMs, imageExtras } from '../js/core/genopts.js';
import { getRequestTimeout, TIMEOUT_MS } from '../js/ai/providers/http.js';
import { paidProviderFor } from '../js/core/comicmath.js';
import { mergeSettings } from '../js/store/settings.js';
import { pageSlots } from '../js/core/layout.js';

const story = (s) => normalizeComicSettings({ story: s }).story;
const DEF = COMIC_DEFAULTS.story;

// ---- prompts ----
test('image prompts: defaults unchanged; style extra and "Avoid:" words appended when set', () => {
  const project = { style: 'Manga', characters: [{ id: 'c', name: 'Ali', description: 'boy in red' }], locations: [] };
  const panel = { scene: 'a boy runs', characterIds: ['c'], shot: 'wide' };
  const base = buildImagePrompt(panel, project);
  assert.equal(buildImagePrompt(panel, project, imageExtras(COMIC_DEFAULTS)), base);
  const extra = buildImagePrompt(panel, project, imageExtras(normalizeComicSettings({ gen: { styleExtra: 'warm golden light', negative: 'blur, extra fingers' } })));
  assert.match(extra, /Style details: warm golden light\./);
  assert.match(extra, /Avoid: blur, extra fingers\./);
  assert.ok(extra.indexOf('Avoid:') > extra.indexOf('Scene:'));
  const sheet = buildCharacterSheetPrompt(project.characters[0], 'Manga');
  assert.equal(buildCharacterSheetPrompt(project.characters[0], 'Manga', imageExtras(COMIC_DEFAULTS)), sheet);
  assert.match(buildCharacterSheetPrompt(project.characters[0], 'Manga', { style: 'ink wash', avoid: 'hats' }), /Style details: ink wash\..*Avoid: hats\./);
});

test('story options: the default prompts are unchanged', () => {
  const ing = { genre: 'g', setting: 's', protagonist: 'p', twist: 't', tone: 'o' };
  assert.equal(buildIdeaPrompt({ language: 'uz', ingredients: ing, story: DEF }), buildIdeaPrompt({ language: 'uz', ingredients: ing }));
  assert.equal(buildScriptPrompt('idea', 'uz', 8, 2, DEF), buildScriptPrompt('idea', 'uz', 8, 2));
  const project = { script: 'x', language: 'uz', panelCountTarget: 4, characters: [], locations: [] };
  assert.equal(buildSplitPrompt(project, null, DEF), buildSplitPrompt(project));
});

test('story options: length, tone, audience, dialogue and words per bubble reach the prompts', () => {
  const ing = { genre: 'g', setting: 's', protagonist: 'p', twist: 't', tone: 'o' };
  const idea = buildIdeaPrompt({ language: 'uz', ingredients: ing, story: story({ ideaLength: '6-8', tone: 'horror', audience: 'kids' }) });
  assert.match(idea, /6-8 sentences/);
  assert.ok(!/4-5 sentences/.test(idea));
  assert.match(idea, /spooky/i);
  assert.match(idea, /children/i);
  assert.match(buildIdeaPrompt({ language: 'uz', ingredients: ing, story: story({ ideaLength: '3-4' }) }), /3-4 sentences/);
  const script = buildScriptPrompt('idea', 'uz', 8, 2, story({ tone: 'funny', audience: 'adults', dialogue: 'low', wordsLimit: true, maxWords: 9 }));
  assert.match(script, /funny/i);
  assert.match(script, /adults/i);
  assert.match(script, /little dialogue/i);
  assert.match(script, /at most 9 words/);
  const project = { script: 'x', language: 'uz', panelCountTarget: 4, characters: [], locations: [] };
  const split = buildSplitPrompt(project, null, story({ dialogue: 'high', wordsLimit: true, maxWords: 12 }));
  assert.match(split, /at most 12 words/);
  assert.match(split, /plenty of dialogue/i);
  // the words limit is off until switched on, even with a number stored
  assert.equal(buildSplitPrompt(project, null, story({ maxWords: 12 })), buildSplitPrompt(project));
});

test('generation helpers: temperature, concurrency and timeout from the settings', () => {
  assert.equal(textTemperature(COMIC_DEFAULTS), undefined);
  assert.equal(textTemperature(normalizeComicSettings({ gen: { temperature: 0.4 } })), 0.4);
  assert.equal(imageConcurrency(COMIC_DEFAULTS), 1);
  assert.equal(imageConcurrency(normalizeComicSettings({ gen: { concurrency: 3 } })), 3);
  assert.equal(requestTimeoutMs(COMIC_DEFAULTS), TIMEOUT_MS);
  assert.equal(requestTimeoutMs(normalizeComicSettings({ gen: { timeout: 45 } })), 45000);
});

// ---- providers ----
const fakeP = (id, { paid = false } = {}) => ({
  id, name: id, paid, calls: 0, isConfigured: () => true,
  async generateText() { this.calls++; return id; },
});

test('a provider switched off is skipped by the chain and by the paid-provider warning', async () => {
  const providers = [fakeP('server'), fakeP('gemini', { paid: true }), fakeP('pollinations')];
  const settings = { disabledProviders: ['server'] };
  const chain = createChain({ providers, order: ['server', 'gemini', 'pollinations'], settings, confirmPaid: async () => true, sleep: async () => {} });
  const out = await chain.run('text', (p) => p.generateText());
  assert.equal(out.provider, 'gemini');
  assert.equal(providers[0].calls, 0);
  const all = createChain({ providers, order: ['server', 'gemini', 'pollinations'], settings: {}, confirmPaid: async () => true });
  assert.equal((await all.run('text', (p) => p.generateText())).provider, 'server');
  const byId = Object.fromEntries(providers.map((p) => [p.id, p]));
  assert.equal(paidProviderFor({ askBeforePaid: true, order: ['gemini', 'pollinations'] }, byId, 'all')?.id, 'gemini');
  assert.equal(paidProviderFor({ askBeforePaid: true, order: ['gemini', 'pollinations'], disabledProviders: ['gemini'] }, byId, 'all'), null);
});

test('the request timeout follows the generation setting', () => {
  createChain({ providers: [], order: [], settings: mergeSettings({ comic: { gen: { timeout: 40 } } }) });
  assert.equal(getRequestTimeout(), 40000);
  createChain({ providers: [], order: [], settings: mergeSettings({}) });
  assert.equal(getRequestTimeout(), TIMEOUT_MS);
});

// ---- generateComic ----
function panelsJson(n) {
  return JSON.stringify({ panels: Array.from({ length: n }, (_, i) => ({ description: `scene ${i + 1}`, characters: [], location: null, dialogue: [] })) });
}
function fake(id, { imageFn, n = 6 } = {}) {
  const p = {
    id, name: id, paid: false, calls: [], textCalls: [], active: 0, maxActive: 0,
    isConfigured: () => true,
    async generateText(prompt, opts) { p.textCalls.push({ prompt, opts }); return opts.json ? panelsJson(n) : 'Generated script'; },
    async generateImage(prompt, opts) {
      p.calls.push({ prompt, opts });
      p.active++; p.maxActive = Math.max(p.maxActive, p.active);
      await new Promise((r) => setTimeout(r, 5));
      p.active--;
      if (imageFn) return imageFn(p.calls.length, opts);
      return new Blob(['img'], { type: 'image/png' });
    },
  };
  return p;
}
function env(comic = {}, over = {}) {
  const project = createProject('T');
  project.idea = 'An idea';
  project.panelCountTarget = 6;
  project.defaultTemplate = 'dyn';
  project.pageCountTarget = 1;
  const provider = over.provider ?? fake('server');
  let seq = 0;
  const opts = {
    settings: mergeSettings({ order: ['server'], comic }),
    providers: [provider],
    saveImage: async () => `img${++seq}`, loadImage: async () => null, saveProject: async () => {},
    confirmPaid: async () => true, sleep: async () => {}, mode: 'all',
  };
  return { project, opts, provider };
}

test('image concurrency: 1 draws one at a time (today), 3 draws up to three at once; all panels done', async () => {
  const one = env();
  await generateComic(one.project, one.opts);
  assert.equal(one.provider.maxActive, 1);
  const three = env({ gen: { concurrency: 3 } });
  const { failed } = await generateComic(three.project, three.opts);
  assert.equal(failed, 0);
  assert.equal(three.provider.maxActive, 3);
  assert.ok(three.project.pages.flatMap((p) => p.panels).every((p) => p.status === 'done'));
});

test('concurrency: once every provider is spent, panels not started yet are marked failed', async () => {
  const quota = () => { throw new ProviderError('down', { provider: 'server', kind: 'server' }); };
  const e = env({ gen: { concurrency: 2 } }, { provider: fake('server', { imageFn: quota }) });
  const { failed } = await generateComic(e.project, e.opts);
  assert.equal(failed, 6);
  assert.ok(e.project.pages.flatMap((p) => p.panels).every((p) => p.status === 'error'));
  assert.ok(e.provider.calls.length <= 2);
});

test('creativity: the script call gets the temperature only when it is set', async () => {
  const a = env();
  await generateComic(a.project, a.opts);
  assert.equal(a.provider.textCalls[0].opts.temperature, undefined);
  const b = env({ gen: { temperature: 0.9 } });
  await generateComic(b.project, b.opts);
  assert.equal(b.provider.textCalls[0].opts.temperature, 0.9);
});

test('lock seed: a regenerated comic repeats the same seed sequence; off keeps per-panel seeds', async () => {
  const seeds = async (comic, project) => {
    const e = env(comic);
    if (project) e.project = project;
    await generateComic(e.project, e.opts);
    return { seeds: e.provider.calls.map((c) => c.opts.seed), project: e.project };
  };
  const first = await seeds({ gen: { lockSeed: true } });
  const again = await seeds({ gen: { lockSeed: true } }, first.project);
  assert.deepEqual(again.seeds, first.seeds);
  const off1 = await seeds({});
  const off2 = await seeds({}, off1.project);
  assert.notDeepEqual(off2.seeds, off1.seeds); // new panel ids -> new seeds (today)
});

test('style extra and negative words reach every panel image prompt; story options reach the script', async () => {
  const e = env({ gen: { styleExtra: 'pastel', negative: 'blur' }, story: { tone: 'funny' } });
  await generateComic(e.project, e.opts);
  assert.ok(e.provider.calls.every((c) => /Style details: pastel\./.test(c.prompt) && /Avoid: blur\./.test(c.prompt)));
  assert.match(e.provider.textCalls[0].prompt, /funny/i);
});

test('frameless / inset off: new dynamic pages use plain layouts only', async () => {
  for (let i = 0; i < 4; i++) {
    const e = env({ panel: { frameless: false, inset: false } });
    e.project.panelCountTarget = 12;
    e.project.pageCountTarget = 3;
    e.provider = fake('server', { n: 12 });
    e.opts.providers = [e.provider];
    e.project.id = `seed-${i}`;
    await generateComic(e.project, e.opts);
    for (const pg of e.project.pages) assert.ok(pageSlots(pg.template).every((s) => !s.frameless && !s.inset), String(pg.template));
  }
});

test('Tab-for-idea can be switched off (Umumiy); on by default', async () => {
  const { shouldInterceptTab } = await import('../js/core/ideaseeds.js');
  assert.equal(shouldInterceptTab({ value: '' }), true);
  assert.equal(shouldInterceptTab({ value: '', enabled: true }), true);
  assert.equal(shouldInterceptTab({ value: '', enabled: false }), false);
});
