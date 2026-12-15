import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../js/core/project.js';
import { generateComic } from '../js/core/generate.js';
import { checkItems, checkQuestion, parseCheckAnswer, emphasisFor } from '../js/core/imagecheck.js';
import { normalizeComicSettings, COMIC_DEFAULTS } from '../js/core/comicsettings.js';
import { autoCheck } from '../js/core/genopts.js';
import { ProviderError } from '../js/ai/errors.js';

const ALL = ['text', 'hands', 'people'];

test('check question: strict YES/NO per item; the people item names the expected count and is left out for 0', () => {
  assert.deepEqual(checkItems(2), ALL);
  assert.deepEqual(checkItems(0), ['text', 'hands']);
  const q = checkQuestion(2);
  assert.match(q, /YES or NO/);
  assert.match(q, /TEXT:/);
  assert.match(q, /HANDS:/);
  assert.match(q, /exactly 2/);
  assert.ok(!/PEOPLE/.test(checkQuestion(0)));
});

test('check answer parsing: labels, numbers, bare sequences and messy text', () => {
  assert.deepEqual(parseCheckAnswer('TEXT: NO\nHANDS: YES\nPEOPLE: NO', ALL), { text: false, hands: true, people: false });
  assert.deepEqual(parseCheckAnswer('text - no. hands = no; people: yes!', ALL), { text: false, hands: false, people: true });
  assert.deepEqual(parseCheckAnswer('1. No\n2) Yes\n3: no', ALL), { text: false, hands: true, people: false });
  assert.deepEqual(parseCheckAnswer('No, no, yes.', ALL), { text: false, hands: false, people: true });
  assert.deepEqual(parseCheckAnswer('**Text:** No, there is no writing.\n**Hands:** No\n**People:** No', ALL), { text: false, hands: false, people: false });
  assert.deepEqual(parseCheckAnswer('The image shows a boy. TEXT: yes', ALL), { text: true, hands: null, people: null });
  assert.deepEqual(parseCheckAnswer('I cannot tell.', ALL), { text: null, hands: null, people: null });
  assert.deepEqual(parseCheckAnswer('', ['text', 'hands']), { text: null, hands: null });
  assert.deepEqual(parseCheckAnswer(null, ['text', 'hands']), { text: null, hands: null });
  assert.deepEqual(parseCheckAnswer('NOTE: yesterday', ['text']), { text: null }, 'words that only start with yes/no do not count');
});

test('emphasis: one strong line per failed item', () => {
  const e = emphasisFor(['text', 'people'], 3);
  assert.equal(e.length, 2);
  assert.match(e[0], /no text/i);
  assert.match(e[1], /exactly 3 people/i);
  assert.match(emphasisFor(['hands'], 1)[0], /five fingers/);
});

test('setting "Rasmni avtomatik tekshirish": off by default, boolean only', () => {
  assert.equal(COMIC_DEFAULTS.gen.autoCheck, false);
  assert.equal(autoCheck(undefined), false);
  assert.equal(autoCheck({ gen: { autoCheck: true } }), true);
  assert.equal(normalizeComicSettings({ gen: { autoCheck: 'yes' } }).gen.autoCheck, false);
});

// ---- generate with a fake check provider ----
function setup({ check, comic = { gen: { autoCheck: true } }, panels = 2 }) {
  const project = createProject('T');
  project.script = 'story';
  project.panelCountTarget = panels;
  project.characters = [{ id: 'c1', name: 'Ali', description: 'boy', visual: 'boy', visualSource: 'boy', seed: 3, refImageId: 'ref', identity: 'boy with red cap', identitySource: 'boy' }];
  const list = Array.from({ length: panels }, (_, i) => ({ description: `scene ${i}`, characters: ['Ali'], dialogue: [] }));
  let n = 0;
  const provider = {
    id: 'gemini', name: 'gemini', paid: false, calls: [], isConfigured: () => true,
    async generateText(_p, opts) { return opts.json ? JSON.stringify({ panels: list }) : 'x'; },
    async generateImage(prompt, opts) { provider.calls.push({ prompt, seed: opts.seed }); return new Blob([`img${provider.calls.length}`]); },
  };
  const checks = [];
  const saved = [];
  const progress = [];
  const opts = {
    settings: { order: ['gemini'], keys: {}, comic }, providers: [provider],
    saveImage: async (b) => { saved.push(await b.text()); return `id${++n}`; }, loadImage: async () => null, saveProject: async () => {},
    confirmPaid: async () => true, sleep: async () => {},
    checkImage: async (blob, question) => { checks.push({ img: await blob.text(), question }); return check(checks.length, await blob.text(), question); },
    onProgress: (p) => progress.push(p),
  };
  return { project, opts, provider, checks, saved, progress };
}
const panelsOf = (pr) => pr.pages.flatMap((p) => p.panels);

test('auto check off: no check calls at all, panels carry no check mark', async () => {
  const e = setup({ check: () => 'TEXT: YES', comic: {} });
  await generateComic(e.project, e.opts);
  assert.equal(e.checks.length, 0);
  assert.equal(e.provider.calls.length, 2);
  assert.ok(panelsOf(e.project).every((p) => p.checked === undefined));
});

test('auto check: a clean image is kept and marked ok', async () => {
  const e = setup({ check: () => 'TEXT: NO\nHANDS: NO\nPEOPLE: NO' });
  await generateComic(e.project, e.opts);
  assert.equal(e.checks.length, 2);
  assert.match(e.checks[0].question, /exactly 1/);
  assert.equal(e.provider.calls.length, 2);
  assert.ok(panelsOf(e.project).every((p) => p.checked === 'ok' && p.status === 'done'));
});

test('auto check: a failed item redraws once with a stronger prompt; at most one redraw per panel', async () => {
  const e = setup({ check: () => 'TEXT: YES\nHANDS: NO\nPEOPLE: NO', panels: 1 });
  await generateComic(e.project, e.opts);
  assert.equal(e.provider.calls.length, 2, 'one redraw only, even though the second check also fails');
  assert.equal(e.checks.length, 2);
  assert.ok(!/Absolutely no text/.test(e.provider.calls[0].prompt));
  assert.match(e.provider.calls[1].prompt, /Absolutely no text/);
  assert.ok(e.provider.calls[1].prompt.length <= 2000);
  const [panel] = panelsOf(e.project);
  assert.equal(panel.checked, 'redrawn');
  assert.deepEqual(e.saved, ['img2'], 'equal result: the second image is kept, only the kept one is saved');
  assert.ok(e.progress.some((p) => /1 ta kadr qayta chizildi/.test(p.message ?? '')));
});

test('auto check: the better image is kept (the first one when the redraw is worse)', async () => {
  const e = setup({ check: (n) => (n === 1 ? 'TEXT: YES\nHANDS: NO\nPEOPLE: NO' : 'TEXT: YES\nHANDS: YES\nPEOPLE: NO'), panels: 1 });
  await generateComic(e.project, e.opts);
  assert.deepEqual(e.saved, ['img1']);
  assert.equal(panelsOf(e.project)[0].checked, 'redrawn');
  const unsure = setup({ check: (n) => { if (n === 1) return 'HANDS: YES'; throw new Error('down'); }, panels: 1 });
  await generateComic(unsure.project, unsure.opts);
  assert.deepEqual(unsure.saved, ['img2'], 'unsure: keep the second');
});

test('auto check: a failing or unreadable check is skipped silently and the image kept', async () => {
  const e = setup({ check: () => { throw new ProviderError('quota', { provider: 'server', kind: 'quota' }); } });
  const { failed } = await generateComic(e.project, e.opts);
  assert.equal(failed, 0);
  assert.equal(e.provider.calls.length, 2);
  assert.ok(panelsOf(e.project).every((p) => p.checked === 'skipped' && p.status === 'done'));
  assert.equal(e.checks.length, 1, 'after a quota error the run stops asking');
  const odd = setup({ check: () => 'I am not sure what you mean.' });
  await generateComic(odd.project, odd.opts);
  assert.ok(panelsOf(odd.project).every((p) => p.checked === 'skipped'));
  assert.equal(odd.provider.calls.length, 2);
});

// ---- the server provider's check call (POST /cf/check) ----
test('server.checkImage posts { image, question } to /cf/check and returns the answer; errors are classified', async () => {
  const { default: server } = await import('../js/ai/providers/server.js');
  const real = globalThis.fetch;
  const calls = [];
  const reply = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
  try {
    globalThis.fetch = async (url, init) => { calls.push({ url: String(url), body: JSON.parse(init.body) }); return reply({ answer: 'TEXT: NO' }); };
    const settings = { proxyUrl: 'https://proxy.example/' };
    assert.equal(await server.checkImage('QUJD', 'Any text?', { settings }), 'TEXT: NO');
    assert.deepEqual(calls, [{ url: 'https://proxy.example/cf/check', body: { image: 'QUJD', question: 'Any text?' } }]);
    globalThis.fetch = async () => reply({ error: 'quota' }, 429);
    await assert.rejects(server.checkImage('QUJD', 'q', { settings }), (e) => e.kind === 'quota');
    globalThis.fetch = async () => reply({}, 200);
    await assert.rejects(server.checkImage('QUJD', 'q', { settings }), (e) => e instanceof ProviderError);
  } finally { globalThis.fetch = real; }
});
