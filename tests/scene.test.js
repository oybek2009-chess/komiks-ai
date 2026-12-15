import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSplitPrompt, parsePanels, parseAutoCharacters, buildImagePrompt, sanitizeScene } from '../js/ai/prompts.js';
import { createProject } from '../js/core/project.js';
import { generateComic } from '../js/core/generate.js';

const BOY = 'a 7-year-old boy with short black hair, blue school uniform, red backpack';
const split = {
  characters: [{ name: 'Botir', look: BOY }, { name: 'Ustoz', look: 'a woman in her 40s with glasses and a grey cardigan' }],
  panels: [{
    description: 'Botir maktabga keladi',
    scene: 'A 7-year-old boy walks through the school gate, saying "I am level 1000!", wide shot, morning light',
    characters: ['Botir'], location: null,
    dialogue: [{ character: 'Botir', text: 'Men 1000-darajali qahramonman!', kind: 'speech' }],
  }],
};
const project = (over = {}) => ({ language: 'uz', style: 'manga', panelCountTarget: 1, script: 's', characters: [], locations: [], ...over });

test('split prompt asks for an English scene without text, and auto characters when none exist', () => {
  const pr = buildSplitPrompt(project());
  assert.match(pr, /"scene"/);
  assert.match(pr, /English/);
  assert.match(pr, /no dialogue/i);
  assert.match(pr, /"characters":\[\{"name"/);
  const withChars = buildSplitPrompt(project({ characters: [{ id: 'c1', name: 'Ali', description: 'boy' }] }));
  assert.match(withChars, /"characters":\[\]/);
  assert.match(withChars, /- Ali: boy/);
});

test('parsePanels keeps a sanitized scene; missing scene falls back gracefully', () => {
  const p = parsePanels(JSON.stringify(split), project())[0];
  assert.equal(p.description, 'Botir maktabga keladi');
  assert.ok(p.scene.startsWith('A 7-year-old boy walks through the school gate'));
  assert.doesNotMatch(p.scene, /level 1000/);
  const old = parsePanels(JSON.stringify({ panels: [{ description: 'x' }] }), project())[0];
  assert.equal(old.scene, null);
});

test('sanitizeScene strips quoted text in several quote styles and speech after a colon', () => {
  assert.equal(sanitizeScene('A boy shouts "Hello there" at a cat.'), 'A boy shouts at a cat.');
  assert.equal(sanitizeScene('He says: I will win. Then he runs.'), 'He. Then he runs.');
  assert.equal(sanitizeScene('A sign «Maktab» above a door, the boy\'s bag'), 'A sign above a door, the boy\'s bag');
  assert.equal(sanitizeScene('a “quoted” word and ‘this’ too'), 'a word and too');
});

test('parseAutoCharacters reads English looks, marks auto, dedupes names, tolerates absence', () => {
  const list = parseAutoCharacters(JSON.stringify({ ...split, characters: [...split.characters, { name: 'botir', look: 'dup' }, { name: '' }] }), () => 0.5);
  assert.equal(list.length, 2);
  assert.deepEqual(Object.keys(list[0]).sort(), ['auto', 'description', 'id', 'name', 'refImageId', 'seed', 'visual', 'visualSource'].sort());
  assert.equal(list[0].auto, true);
  assert.equal(list[0].visual, BOY);
  assert.equal(list[0].visualSource, BOY);
  assert.equal(list[0].description, BOY);
  assert.deepEqual(parseAutoCharacters('{"panels":[]}'), []);
  assert.deepEqual(parseAutoCharacters('nonsense'), []);
});

test('buildImagePrompt: scene preferred, people count, no names/dialogue, composition and ending', () => {
  const pr0 = project({ characters: parseAutoCharacters(JSON.stringify(split), () => 0.5) });
  const panel = parsePanels(JSON.stringify(split), pr0)[0];
  const pr = buildImagePrompt(panel, pr0);
  assert.match(pr, /^Wordless illustration/);
  assert.match(pr, new RegExp(`exactly one person: ${BOY}`));
  assert.match(pr, /walks through the school gate/);
  assert.doesNotMatch(pr, /maktabga|qahramonman|1000|Botir/);
  assert.match(pr, /leave clear empty space in the upper part of the frame/i);
  assert.match(pr, /no lettering, no signature, no watermark\.$/);
  assert.doesNotMatch(pr, /speech bubble|balloon|caption/i);
  const two = buildImagePrompt({ ...panel, characterIds: pr0.characters.map((c) => c.id) }, pr0);
  assert.match(two, /exactly two people: \(1\) a 7-year-old boy.*\(2\) a woman in her 40s/);
});

function fake(splitJson) {
  const p = {
    id: 'gemini', name: 'gemini', paid: false, calls: [], textCalls: [],
    isConfigured: () => true,
    async generateText(prompt, opts) { p.textCalls.push(prompt); return opts.json ? splitJson : 'english look'; },
    async generateImage(prompt) { p.calls.push(prompt); return new Blob(['i']); },
  };
  return p;
}
const opts = (gem) => {
  let n = 0;
  return { settings: { order: ['gemini'], keys: {} }, providers: [gem], saveImage: async () => `i${++n}`, loadImage: async () => null,
    saveProject: async () => {}, confirmPaid: async () => true, sleep: async () => {} };
};

test('generate creates auto characters only when none exist and never duplicates them', async () => {
  const gem = fake(JSON.stringify(split));
  const pr = createProject('T'); pr.script = 's'; pr.panelCountTarget = 1;
  await generateComic(pr, opts(gem));
  assert.deepEqual(pr.characters.map((c) => c.name), ['Botir', 'Ustoz']);
  assert.ok(pr.characters.every((c) => c.auto));
  const botir = pr.characters[0].id;
  assert.deepEqual(pr.pages[0].panels[0].characterIds, [botir]);
  assert.equal(gem.textCalls.filter((t) => t.startsWith('Rewrite as a concise English')).length, 0, 'auto looks are already English');
  await generateComic(pr, opts(gem));
  assert.equal(pr.characters.length, 2);
  assert.equal(pr.characters[0].id, botir);
});

test('generate keeps existing characters and ignores the model list', async () => {
  const gem = fake(JSON.stringify(split));
  const pr = createProject('T'); pr.script = 's'; pr.panelCountTarget = 1;
  pr.characters = [{ id: 'x', name: 'Botir', description: 'bola', seed: 1, refImageId: 'r' }];
  await generateComic(pr, opts(gem));
  assert.equal(pr.characters.length, 1);
  assert.deepEqual(pr.pages[0].panels[0].characterIds, ['x']);
});
