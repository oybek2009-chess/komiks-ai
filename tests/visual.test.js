import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCharacterSheetPrompt, buildImagePrompt, buildVisualDescriptionPrompt,
  parseVisualDescription, characterLook, needsVisual,
} from '../js/ai/prompts.js';
import { createProject } from '../js/core/project.js';
import { generateComic } from '../js/core/generate.js';

const UZ = 'qora niqobli, boyi uzun, korean, judda kuchli bodybuilder, va sochlari judda kalta';

test('sheet prompt asks for exactly one person, no turnaround wording', () => {
  const pr = buildCharacterSheetPrompt({ name: 'john', description: UZ }, 'manga');
  assert.match(pr, /^Wordless illustration/);
  assert.match(pr, /Single character portrait of one person only, full body, front view, standing, centered, plain white background/);
  assert.match(pr, /Style: manga/);
  assert.match(pr, /no lettering, no signature, no watermark\.$/);
  assert.doesNotMatch(pr, /turnaround|several views|multiple views|reference sheet/i);
});

test('sheet prompt uses a fresh visual, falls back to the description', () => {
  const fresh = { name: 'john', description: UZ, visual: 'tall Korean man in a black mask', visualSource: UZ };
  assert.match(buildCharacterSheetPrompt(fresh, 'manga'), /tall Korean man in a black mask/);
  assert.doesNotMatch(buildCharacterSheetPrompt(fresh, 'manga'), /niqobli/);
  assert.match(buildCharacterSheetPrompt({ name: 'john', description: UZ }, 'manga'), /niqobli/);
});

test('visual description prompt asks for one person in English and includes the text', () => {
  const pr = buildVisualDescriptionPrompt({ name: 'john', description: UZ });
  assert.match(pr, /Rewrite as a concise English visual description of ONE person for an image generator \(appearance, clothing, accessories, build, hair\)\. Output only the description\./);
  assert.ok(pr.includes(UZ));
});

test('parseVisualDescription trims and caps at 400 chars', () => {
  assert.equal(parseVisualDescription('  tall man \n'), 'tall man');
  assert.equal(parseVisualDescription('x'.repeat(500)).length, 400);
  assert.equal(parseVisualDescription(null), '');
});

test('needsVisual / characterLook: stale vs fresh', () => {
  const c = { description: UZ };
  assert.equal(needsVisual(c), true);
  c.visual = 'tall man'; c.visualSource = UZ;
  assert.equal(needsVisual(c), false);
  assert.equal(characterLook(c), 'tall man');
  c.description = 'short man';
  assert.equal(needsVisual(c), true, 'description changed -> stale');
  assert.equal(characterLook(c), 'short man', 'stale visual is not used');
  assert.equal(needsVisual({ description: '   ' }), false, 'nothing to translate');
});

test('buildImagePrompt prefers a fresh visual for character lines', () => {
  const project = {
    style: 'manga', locations: [],
    characters: [{ id: 'c1', name: 'john', description: UZ, visual: 'tall Korean man in a black mask', visualSource: UZ }],
  };
  const pr = buildImagePrompt({ description: 'john stands', characterIds: ['c1'] }, project);
  assert.match(pr, /exactly one person: tall Korean man in a black mask/);
  assert.doesNotMatch(pr, /niqobli/);
});

function fakeProvider({ textFn } = {}) {
  const p = {
    id: 'gemini', name: 'gemini', paid: false, calls: [], textCalls: [],
    isConfigured: () => true,
    async generateText(prompt, opts) {
      p.textCalls.push(prompt);
      if (textFn) return textFn(prompt, opts);
      return opts.json ? JSON.stringify({ panels: [{ description: 'scene', characters: ['john'], dialogue: [] }] }) : '  tall Korean man in a black mask  ';
    },
    async generateImage(prompt) { p.calls.push(prompt); return new Blob(['i'], { type: 'image/png' }); },
  };
  return p;
}
function setup(provider) {
  const project = createProject('T');
  project.script = 'story';
  project.panelCountTarget = 1;
  project.characters = [{ id: 'c1', name: 'john', description: UZ, seed: 3, refImageId: null }];
  let n = 0;
  const opts = {
    settings: { order: ['gemini'], keys: {} }, providers: [provider],
    saveImage: async () => `img${++n}`, loadImage: async () => null, saveProject: async () => {},
    confirmPaid: async () => true, sleep: async () => {},
  };
  return { project, opts };
}
const visualCalls = (p) => p.textCalls.filter((t) => t.startsWith('Rewrite as a concise English')).length;

test('generate translates a missing visual once and uses it for sheet and panels', async () => {
  const gem = fakeProvider();
  const { project, opts } = setup(gem);
  await generateComic(project, opts);
  assert.equal(visualCalls(gem), 1);
  assert.equal(project.characters[0].visual, 'tall Korean man in a black mask');
  assert.equal(project.characters[0].visualSource, UZ);
  assert.ok(gem.calls.every((pr) => pr.includes('tall Korean man in a black mask') && !pr.includes('niqobli')));
  await generateComic(project, { ...opts, mode: 'images' });
  assert.equal(visualCalls(gem), 1, 'fresh visual is reused');
});

test('generate tolerates a failed translation and uses the raw description', async () => {
  const gem = fakeProvider({ textFn: (prompt, opts) => {
    if (prompt.startsWith('Rewrite as a concise English')) throw new Error('down');
    return opts.json ? JSON.stringify({ panels: [{ description: 'scene', characters: ['john'], dialogue: [] }] }) : 'x';
  } });
  const { project, opts } = setup(gem);
  const { failed } = await generateComic(project, opts);
  assert.equal(failed, 0);
  assert.equal(project.characters[0].visual, undefined);
  assert.ok(gem.calls.length >= 2 && gem.calls.every((pr) => pr.includes('niqobli')));
});
