import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../js/core/project.js';
import { makeSequel, sequelName, buildSummaryPrompt, cleanSummary } from '../js/core/sequel.js';
import { parseChapterLine, scriptChapters, applyChapters, pageChapter } from '../js/core/chapters.js';
import { parseScriptDoc, serializeScriptDoc, cleanScript } from '../js/core/scriptdoc.js';
import { buildScriptPrompt, buildIdeaPrompt, buildSplitPrompt, parsePanels } from '../js/ai/prompts.js';
import { projectStory } from '../js/ai/storyprompt.js';
import { variantTemperatures, scriptVariants } from '../js/core/variants.js';
import { createChain } from '../js/ai/chain.js';
import { TEMPLATES, normalizeTemplate } from '../js/core/templates.js';
import { collectLines, batchLines, buildTranslatePrompt, parseTranslation, translateProject, TRANSLATE_BATCH } from '../js/core/translate.js';
import { mergeSettings, GENERAL_DEFAULTS } from '../js/store/settings.js';
import { speechCtor, speechAvailable, speechLang, insertAt } from '../js/core/voice.js';
import { normalizeComicSettings, comicLook } from '../js/core/comicsettings.js';
import { chapterStrip } from '../js/core/pagedeco.js';
import { drawPage } from '../js/export/render.js';
import { generateComic } from '../js/core/generate.js';
import { DEFAULTS } from '../js/core/defaults.js';

// ---------------------------------------------------------------- sequel
test('sequel: linked new project copying characters (with refs), locations and style', () => {
  const src = createProject('Tungi sarguzasht');
  src.style = 'Akvarel';
  src.language = 'ru';
  src.script = 'KADR 1\nAli: Salom';
  src.characters = [{ id: 'c1', name: 'Ali', description: 'boy', refImageId: 'img-ref', seed: 5 }];
  src.locations = [{ id: 'l1', name: 'Bozor', description: 'eski bozor' }];
  src.pages = [{ id: 'pg', template: 4, panels: [{ id: 'p1', imageId: 'x', dialogue: [] }] }];
  const s = makeSequel(src, { summary: 'Ali bozorga bordi.' });
  assert.notEqual(s.id, src.id);
  assert.equal(s.sequelOf, src.id);
  assert.equal(s.name, 'Tungi sarguzasht 2-qism');
  assert.equal(s.style, 'Akvarel');
  assert.equal(s.language, 'ru');
  assert.deepEqual(s.characters, src.characters);
  assert.notEqual(s.characters, src.characters); // a copy, not shared
  assert.equal(s.characters[0].refImageId, 'img-ref');
  assert.deepEqual(s.locations, src.locations);
  assert.equal(s.sequelSummary, 'Ali bozorga bordi.');
  assert.equal(s.script, '');
  assert.equal(s.pages.flatMap((p) => p.panels).length, 0);
  s.characters[0].name = 'X';
  assert.equal(src.characters[0].name, 'Ali');
});

test('sequel: name numbering and summary prompt / cleaning', () => {
  assert.equal(sequelName('Ertak'), 'Ertak 2-qism');
  assert.equal(sequelName('Ertak 2-qism'), 'Ertak 3-qism');
  const p = buildSummaryPrompt('KADR 1\nAli: Salom', 'uz');
  assert.match(p, /at most 5 sentences/);
  assert.match(p, /Uzbek/);
  assert.match(p, /Ali: Salom/);
  assert.equal(cleanSummary('  "Bir. Ikki. Uch. To\'rt. Besh. Olti. Yetti."  '), "Bir. Ikki. Uch. To'rt. Besh.");
  assert.equal(cleanSummary(''), '');
});

test('sequel: the summary reaches the idea and script prompts; nothing without one', () => {
  const sequel = makeSequel(createProject('A'), { summary: 'Ali dragonni yengdi.' });
  const story = projectStory(normalizeComicSettings({}).story, sequel);
  assert.match(buildIdeaPrompt({ language: 'uz', story }), /Ali dragonni yengdi\./);
  assert.match(buildScriptPrompt('idea', 'uz', 40, 10, story), /Ali dragonni yengdi\./);
  const plain = projectStory(normalizeComicSettings({}).story, createProject('B'));
  assert.equal(buildScriptPrompt('idea', 'uz', 40, 10, plain), buildScriptPrompt('idea', 'uz', 40, 10, normalizeComicSettings({}).story));
});

test('project story: a template tone/audience overrides the settings, bad values ignored', () => {
  const base = normalizeComicSettings({ story: { tone: 'funny' } }).story;
  const p = createProject('A');
  p.story = { tone: 'horror', audience: 'kids' };
  assert.equal(projectStory(base, p).tone, 'horror');
  assert.equal(projectStory(base, p).audience, 'kids');
  p.story = { tone: 'weird' };
  assert.equal(projectStory(base, p).tone, 'funny');
});

// ---------------------------------------------------------------- chapters
test('chapters: heading lines parse; ordinary lines do not', () => {
  assert.deepEqual(parseChapterLine('## 1-bob: Uyg\'onish'), { n: 1, title: "Uyg'onish", label: "1-bob: Uyg'onish" });
  assert.deepEqual(parseChapterLine('**2-bob. Qorong\'u**'), { n: 2, title: "Qorong'u", label: "2-bob: Qorong'u" });
  assert.equal(parseChapterLine('## Chapter 3: Night').n, 3);
  assert.equal(parseChapterLine('KADR 1'), null);
  assert.equal(parseChapterLine('Ali: 1-bob deb yozdi'), null);
  const s = '## 1-bob: Boshlanish\nKADR 1\nAli: Salom\n\n## 2-bob: Oxir\nKADR 2\nVali: Xayr';
  const ch = scriptChapters(s);
  assert.deepEqual(ch.map((c) => c.n), [1, 2]);
  assert.ok(ch[0].pos === 0 && ch[1].pos > 0.4 && ch[1].pos < 1);
});

test('chapters: the script doc keeps headings on the next panel and writes them back', () => {
  const text = '## 1-bob: Boshlanish\n\nKADR 1\nAli: Salom\n\n## 2-bob: Oxir\n\nKADR 2\nVali: Xayr';
  const doc = parseScriptDoc(text);
  assert.equal(doc.panels.length, 2);
  assert.equal(doc.panels[0].chapter, '1-bob: Boshlanish');
  assert.equal(doc.panels[1].chapter, '2-bob: Oxir');
  assert.ok(!doc.intro);
  const out = serializeScriptDoc(doc);
  assert.match(out, /## 2-bob: Oxir\nKADR 2/);
  assert.deepEqual(parseScriptDoc(out), doc);
  assert.equal(cleanScript(text), out);
});

test('chapters: AI hints are validated, else the chapters are spread by script position', () => {
  const script = '## 1-bob: A\nbir ikki uch\n\n## 2-bob: B\nturt besh olti';
  const mk = (hints) => hints.map((h, i) => ({ id: `p${i}`, ...(h ? { chapter: h } : {}) }));
  const a = applyChapters(mk(['1-bob: A', null, '2-bob: B', 'junk']), script);
  assert.deepEqual(a.map((p) => p.chapter ?? null), ['1-bob: A', null, '2-bob: B', null]);
  const b = applyChapters(mk([null, null, null, null]), script);
  assert.deepEqual(b.map((p) => p.chapter ?? null), ['1-bob: A', null, '2-bob: B', null]);
  const none = applyChapters(mk(['1-bob: A', null]), 'no chapters here');
  assert.ok(none.every((p) => !('chapter' in p)));
  assert.equal(pageChapter({ panels: [{}, { chapter: '2-bob: B' }] }), '2-bob: B');
  assert.equal(pageChapter({ panels: [{}] }), null);
});

test('chapters: prompts ask for them only when the setting is on (default off)', () => {
  const off = normalizeComicSettings({}).story;
  assert.equal(off.chapters, false);
  const on = normalizeComicSettings({ story: { chapters: true } }).story;
  assert.doesNotMatch(buildScriptPrompt('i', 'uz', 40, 10, off), /## 1-bob/);
  assert.match(buildScriptPrompt('i', 'uz', 40, 10, on), /## 1-bob/);
  const p = createProject('A');
  p.script = '## 1-bob: A\nx';
  assert.doesNotMatch(buildSplitPrompt(p, null, off), /"chapter"/);
  assert.match(buildSplitPrompt(p, null, on), /"chapter"/);
  const panels = parsePanels(JSON.stringify({ panels: [{ description: 'd', chapter: '1-bob: A' }] }), { ...p, panelCountTarget: 1 });
  assert.equal(panels[0].chapter, '1-bob: A');
});

test('chapters: generate marks the first panel of each chapter only when on', async () => {
  const run = async (chapters) => {
    const p = createProject('T');
    p.script = '## 1-bob: A\nbir\n\n## 2-bob: B\nikki';
    p.panelCountTarget = 4;
    p.defaultTemplate = 4;
    p.reviewBeforeImages = true;
    const json = JSON.stringify({ panels: [1, 2, 3, 4].map((i) => ({ description: `d${i}`, ...(i === 3 ? { chapter: '2-bob: B' } : {}), ...(i === 1 ? { chapter: '1-bob: A' } : {}) })) });
    const prov = { id: 'pollinations', name: 'p', isConfigured: () => true, generateText: async () => json, generateImage: async () => new Blob(['x']) };
    const { project } = await generateComic(p, {
      settings: { order: ['pollinations'], comic: { story: { chapters } } }, providers: [prov],
      saveImage: async () => 'i', loadImage: async () => null, saveProject: async () => {}, mode: 'all',
    });
    return project.pages.flatMap((pg) => pg.panels).map((x) => x.chapter ?? null);
  };
  assert.deepEqual(await run(true), ['1-bob: A', null, '2-bob: B', null]);
  assert.deepEqual(await run(false), [null, null, null, null]);
});

// render mock
function mockCtx() {
  const calls = [];
  return new Proxy({}, {
    get(t, k) {
      if (k === 'calls') return calls;
      if (k in t) return t[k];
      if (k === 'createLinearGradient') return () => ({ addColorStop() {} });
      return (...a) => { calls.push([k, ...a]); };
    },
    set(t, k, v) { t[k] = v; calls.push(['set:' + String(k), v]); return true; },
  });
}
const measure = (t, px) => t.length * px * 0.55;

test('chapters: the page draws a title strip at the top when on (same geometry as the screen)', () => {
  const page = { template: 4, panels: [{ id: 'a', dialogue: [], chapter: '2-bob: Oxir' }, { id: 'b', dialogue: [] }] };
  const on = mockCtx();
  drawPage(on, page, { measure, look: comicLook(normalizeComicSettings({ story: { chapters: true } })) });
  const strip = chapterStrip('2-bob: Oxir');
  assert.ok(strip.y + strip.h <= 48 && strip.w > 1000);
  assert.ok(on.calls.some((c) => c[0] === 'fillRect' && c[1] === strip.x && c[2] === strip.y && c[3] === strip.w && c[4] === strip.h));
  assert.ok(on.calls.some((c) => c[0] === 'fillText' && c[1] === strip.text));
  const off = mockCtx();
  drawPage(off, page, { measure, look: comicLook(normalizeComicSettings({})) });
  assert.ok(!off.calls.some((c) => c[0] === 'fillText' && c[1] === strip.text));
});

// ---------------------------------------------------------------- variants
test('variants: three temperatures around the creativity setting', () => {
  assert.deepEqual(variantTemperatures(normalizeComicSettings({ gen: { temperature: 0.6 } })), [0.4, 0.6, 0.8]);
  assert.deepEqual(variantTemperatures(normalizeComicSettings({ gen: { temperature: 1.2 } })), [0.8, 1, 1.2]);
  const auto = variantTemperatures(normalizeComicSettings({}));
  assert.equal(new Set(auto).size, 3);
});

test('variants: three parallel calls through the chain, cleaned; one failure leaves a gap', async () => {
  const calls = [];
  let n = 0;
  const prov = {
    id: 'pollinations', name: 'p', isConfigured: () => true,
    async generateText(prompt, opts) {
      calls.push({ prompt, t: opts.temperature });
      const k = ++n;
      if (k === 2) throw new Error('boom');
      return `**KADR 1**\n*Ko'rinish:* Variant ${k}`;
    },
  };
  const settings = { order: ['pollinations'], comic: normalizeComicSettings({ gen: { temperature: 0.6 } }) };
  const chain = createChain({ providers: [prov], order: ['pollinations'], settings, confirmPaid: async () => true, sleep: async () => {} });
  const project = createProject('A');
  project.idea = "Ali va ajdar";
  const out = await scriptVariants(project, { settings, chain, story: settings.comic.story });
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map((c) => c.t).sort(), [0.4, 0.6, 0.8]);
  assert.ok(calls.every((c) => c.prompt.includes('Ali va ajdar')));
  assert.equal(out.length, 3);
  assert.equal(out.filter((x) => x === null).length, 1);
  assert.ok(out.filter(Boolean).every((s) => s.startsWith("KADR 1\nKo'rinish: Variant")));
});

// ---------------------------------------------------------------- templates
test('templates: eight starters, all valid as they are', () => {
  assert.deepEqual(TEMPLATES.map((t) => t.name), ['Superqahramon', 'Maktab hikoyasi', 'Ertak', 'Detektiv', 'Kosmik sarguzasht', "Qo'rqinchli kecha", 'Hazil', 'Tarixiy']);
  assert.equal(new Set(TEMPLATES.map((t) => t.id)).size, 8);
  for (const t of TEMPLATES) {
    assert.deepEqual(normalizeTemplate(t), t, t.name);
    assert.ok(t.idea.length > 40);
    assert.ok(DEFAULTS.styles.includes(t.style));
  }
  const bad = normalizeTemplate({ id: 'x', name: 'X', idea: 5, style: 'nope', pages: 99, tone: 'odd', audience: 'cats' });
  assert.deepEqual(bad, { id: 'x', name: 'X', idea: '', style: DEFAULTS.styles[0], pages: 30, tone: 'any', audience: 'any' });
});

// ---------------------------------------------------------------- translation
function comicProject() {
  const p = createProject('Komiks');
  p.language = 'uz';
  p.pages = [{ id: 'pg', template: 4, panels: [
    { id: 'a', imageId: 'img-a', chapter: '1-bob: Boshi', dialogue: [{ kind: 'caption', text: 'Bir kuni' }, { kind: 'speech', text: 'Salom' }], sfx: [{ text: 'BAM', x: 0.1, y: 0.1, w: 0.2, h: 0.1 }] },
    { id: 'b', imageId: 'img-b', dialogue: [{ kind: 'speech', text: 'Xayr' }], sfx: [] },
  ] }];
  return p;
}

test('translate: lines collected and batched by ~30', () => {
  const lines = collectLines(comicProject());
  assert.deepEqual(lines.map((l) => l.text), ['1-bob: Boshi', 'Bir kuni', 'Salom', 'BAM', 'Xayr']);
  const many = Array.from({ length: 65 }, (_, i) => ({ text: String(i) }));
  assert.equal(TRANSLATE_BATCH, 30);
  assert.deepEqual(batchLines(many).map((b) => b.length), [30, 30, 5]);
  const pr = buildTranslatePrompt(['Salom', 'Xayr'], 'uz', 'en');
  assert.match(pr, /English/);
  assert.match(pr, /"1": "Salom"/);
  assert.match(pr, /JSON/);
});

test('translate: replies parsed by number; malformed or missing entries stay null', () => {
  assert.deepEqual(parseTranslation('```json\n{"1":"Hello","2":"Bye"}\n```', 2), ['Hello', 'Bye']);
  assert.deepEqual(parseTranslation('{"2":"Bye","9":"x","1":""}', 2), [null, 'Bye']);
  assert.deepEqual(parseTranslation('sorry, I cannot', 2), [null, null]);
  assert.deepEqual(parseTranslation('["Hello","Bye"]', 2), ['Hello', 'Bye']);
});

test('translate: a copy with translated text, same image ids, originals kept where unmapped', async () => {
  const src = comicProject();
  const before = JSON.stringify(src);
  const prompts = [];
  let refits = 0;
  const run = async (prompt) => { prompts.push(prompt); return '{"1":"Chapter 1: Start","2":"One day","3":"Hello","4":"BANG"}'; };
  const { project, translated, kept } = await translateProject(src, { to: 'en', run, refit: () => { refits++; } });
  assert.equal(JSON.stringify(src), before); // the source is untouched
  assert.equal(prompts.length, 1);
  assert.notEqual(project.id, src.id);
  assert.equal(project.translatedFrom, src.id);
  assert.equal(project.language, 'en');
  assert.equal(project.name, 'Komiks (EN)');
  const [a, b] = project.pages[0].panels;
  assert.equal(a.chapter, 'Chapter 1: Start');
  assert.deepEqual(a.dialogue.map((d) => d.text), ['One day', 'Hello']);
  assert.equal(a.sfx[0].text, 'BANG');
  assert.equal(b.dialogue[0].text, 'Xayr'); // the reply had no "5"
  assert.deepEqual([a.imageId, b.imageId], ['img-a', 'img-b']);
  assert.equal(translated, 4);
  assert.equal(kept, 1);
  assert.equal(refits, 1);
});

test('translate: one call per batch; a failing or garbage batch keeps its originals', async () => {
  const src = createProject('Uzun');
  src.pages = [{ id: 'pg', template: 6, panels: Array.from({ length: 35 }, (_, i) => ({ id: `p${i}`, imageId: `i${i}`, dialogue: [{ kind: 'speech', text: `gap ${i}` }], sfx: [] })) }];
  let call = 0;
  const run = async () => {
    call++;
    if (call === 1) return 'not json at all';
    return JSON.stringify(Object.fromEntries(Array.from({ length: 5 }, (_, i) => [String(i + 1), `line ${30 + i}`])));
  };
  const { project, translated, kept } = await translateProject(src, { to: 'ru', run });
  assert.equal(call, 2);
  const texts = project.pages[0].panels.map((p) => p.dialogue[0].text);
  assert.equal(texts[0], 'gap 0');
  assert.equal(texts[29], 'gap 29');
  assert.equal(texts[30], 'line 30');
  assert.equal(translated, 5);
  assert.equal(kept, 30);
  const thrown = await translateProject(src, { to: 'ru', run: async () => { throw new Error('down'); } });
  assert.equal(thrown.translated, 0);
  assert.equal(thrown.project.pages[0].panels[3].dialogue[0].text, 'gap 3');
});

// ---------------------------------------------------------------- theme
test('theme setting normalizes (default dark)', () => {
  assert.equal(GENERAL_DEFAULTS.theme, 'dark');
  assert.equal(mergeSettings({}).general.theme, 'dark');
  assert.equal(mergeSettings({ general: { theme: 'light' } }).general.theme, 'light');
  assert.equal(mergeSettings({ general: { theme: 'system' } }).general.theme, 'system');
  assert.equal(mergeSettings({ general: { theme: 'neon' } }).general.theme, 'dark');
});

// ---------------------------------------------------------------- voice
test('voice: availability detection and language are pure', () => {
  function Rec() {}
  assert.equal(speechCtor({ SpeechRecognition: Rec }), Rec);
  assert.equal(speechCtor({ webkitSpeechRecognition: Rec }), Rec);
  assert.equal(speechCtor({}), null);
  assert.equal(speechCtor(undefined), null);
  assert.equal(speechAvailable({ webkitSpeechRecognition: Rec }), true);
  assert.equal(speechAvailable({ SpeechRecognition: 'nope' }), false);
  assert.equal(speechLang('uz'), 'uz-UZ');
  assert.equal(speechLang('ru'), 'ru-RU');
  assert.equal(speechLang('en'), 'en-US');
  assert.equal(speechLang('xx'), 'uz-UZ');
});

test('voice: text goes in at the cursor with spaces where needed', () => {
  assert.deepEqual(insertAt('Salom dunyo', 5, 5, 'katta'), { value: 'Salom katta dunyo', caret: 11 });
  assert.deepEqual(insertAt('', 0, 0, 'salom'), { value: 'salom', caret: 5 });
  assert.deepEqual(insertAt('abc ', 4, 4, 'd'), { value: 'abc d', caret: 5 });
  assert.deepEqual(insertAt('ab XY cd', 3, 5, 'z'), { value: 'ab z cd', caret: 4 });
});
