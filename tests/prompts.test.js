import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScriptPrompt, buildSplitPrompt, parsePanels, buildImagePrompt, buildCharacterSheetPrompt } from '../js/ai/prompts.js';

const project = {
  language: 'uz', style: 'manga', panelCountTarget: 5, script: 'Ali va Vali.',
  characters: [{ id: 'c1', name: 'Ali', description: 'tall boy with red cap' }, { id: 'c2', name: 'Vali', description: 'short girl' }],
  locations: [{ id: 'l1', name: 'Park', description: 'sunny city park' }],
};
const json = '{"panels":[{"description":"Ali waves","characters":["ali","Nobody"],"location":"park","dialogue":[{"character":"ali","text":"Salom!","kind":"speech"},{"character":null,"text":"Ertasi","kind":"weird"},{"character":"Vali","text":"  ","kind":"speech"}]}]}';

test('fenced JSON parses', () => {
  const p = parsePanels('```json\n' + json + '\n```', project);
  assert.equal(p.length, 1);
  assert.deepEqual(p[0].characterIds, ['c1']);
  assert.equal(p[0].locationId, 'l1');
  assert.equal(p[0].status, 'empty');
  assert.equal(p[0].imageId, null);
});
test('trailing prose parses', () => {
  assert.equal(parsePanels(json + '\nHope this helps {really}', project).length, 1);
});
test('dialogue: kinds, empty dropped, bubble boxes in 0..1', () => {
  const d = parsePanels(json, project)[0].dialogue;
  assert.equal(d.length, 2);
  assert.equal(d[0].characterId, 'c1');
  assert.equal(d[1].kind, 'speech');
  for (const b of d) for (const k of ['x', 'y', 'w', 'h']) assert.ok(b[k] >= 0 && b[k] <= 1);
  for (const b of d) { assert.ok(b.x + b.w <= 1 && b.y + b.h <= 1); }
});
test('narration strip and many bubbles stay in bounds', () => {
  const dl = Array.from({ length: 8 }, (_, i) => ({ character: null, text: 't' + i, kind: i === 0 ? 'narration' : 'speech' }));
  const p = parsePanels(JSON.stringify({ panels: [{ description: 'x', dialogue: dl }] }), project)[0];
  assert.equal(p.dialogue[0].w, 0.96);
  for (const b of p.dialogue) assert.ok(b.y + b.h <= 1 && b.x + b.w <= 1 && b.y >= 0);
});
test('invalid throws Uzbek error', () => {
  for (const t of ['salom', '{"panels":[]}', '{bad json}', '{"panels":[{"nodesc":1}]}'])
    assert.throws(() => parsePanels(t, project), { message: "AI javobini tushunib bo'lmadi" });
});
test('image prompt', () => {
  const pr = buildImagePrompt(parsePanels(json, project)[0], project);
  assertWordless(pr);
  assert.match(pr, /tall boy with red cap/);
  assert.match(pr, /sunny city park/);
  assert.match(pr, /manga/);
});
test('split prompt has count; script prompt; sheet prompt', () => {
  assert.match(buildSplitPrompt(project), /exactly 5 panels/);
  assert.match(buildScriptPrompt('idea', 'uz', 7), /7/);
  const sheet = buildCharacterSheetPrompt(project.characters[0], 'manga');
  assert.match(sheet, /tall boy with red cap/);
  assertWordless(sheet);
});

// Image prompts describe a wordless picture up front (FLUX has no negative prompt, so naming
// "speech bubbles"/"captions" tends to draw them) and end with a short no-writing clause.
function assertWordless(pr) {
  const head = pr.slice(0, 160);
  assert.match(head, /wordless illustration/i);
  assert.match(head, /^Wordless illustration/);
  assert.match(pr, /no lettering, no signature, no watermark\.$/);
  assert.doesNotMatch(pr, /speech bubbles|captions/i);
}

test('parsePanels caps the count at panelCountTarget, and at 180 at most', () => {
  const many = (n) => JSON.stringify({ panels: Array.from({ length: n }, (_, i) => ({ description: `s${i}` })) });
  assert.equal(parsePanels(many(12), { characters: [], panelCountTarget: 8 }).length, 8);
  assert.equal(parsePanels(many(5), { characters: [], panelCountTarget: 8 }).length, 5);
  assert.equal(parsePanels(many(40), { characters: [], panelCountTarget: 100 }).length, 40);
  assert.equal(parsePanels(many(40), { characters: [] }).length, 40);
});

test('image prompt: never the caption, SFX or dialogue, nor words that make the model draw boxes', () => {
  const project = { style: 'Manga', characters: [{ id: 'a', name: 'Mushuk', description: 'a black cat', visual: 'a black cat', visualSource: 'a black cat' }], locations: [] };
  const panel = {
    description: 'Mushuk sakraydi', characterIds: ['a'], shot: 'wide',
    scene: 'The cat leaps from the roof. A caption box at the bottom says the hunt is over. SFX: SHVVV! He shouts: "Here I come!" Sound effect lines around him.',
    dialogue: [{ kind: 'caption', text: 'Ov tugadi.' }, { kind: 'speech', text: 'Yana o\'sha tun' }],
    sfx: [{ text: 'TOPTOPTOP' }],
  };
  const pr = buildImagePrompt(panel, project);
  assert.doesNotMatch(pr, /caption|sfx|sound effect|SHVVV|TOPTOP|Ov tugadi|o'sha tun|Here I come|speech bubble/i);
  assert.match(pr, /leaps from the roof/);
  assert.match(pr, /single full-bleed illustration/i);
  assert.match(pr, /no frames, no borders, no inset pictures/i);
  assert.match(pr, /no page layout/i);
  assert.match(pr, /single figure, no duplicates, no twins, no reflection copies/i);
  assert.match(pr, /only the props named in the scene/i);
  assert.match(pr, /no lettering, no signature, no watermark\.$/);
  const two = buildImagePrompt({ ...panel, characterIds: ['a', 'b'] }, { ...project, characters: [...project.characters, { id: 'b', name: 'Bo\'ri', description: 'a grey wolf' }] });
  assert.doesNotMatch(two, /single figure/);
  assert.match(two, /\(1\) a black cat; \(2\) a grey wolf/); // two looks stay separate
});

test('locations: the split prompt lists them and every tagged panel draws the same place', () => {
  assert.match(buildSplitPrompt(project), /- Park: sunny city park/);
  const panels = parsePanels('{"panels":[{"description":"Ali runs","location":"Park"},{"description":"Ali sits","location":"PARK"}]}', project);
  for (const p of panels) assert.match(buildImagePrompt(p, project), /Location: Park - sunny city park\./);
});

test('a preset style puts its full preview prompt into image and character prompts; free text stays as typed', async () => {
  const { STYLE_INFO, DEFAULTS } = await import('../js/core/defaults.js');
  assert.deepEqual(Object.values(STYLE_INFO).map((i) => i.label), DEFAULTS.styles);
  const panel = { description: 'Ali waves', characterIds: [], dialogue: [] };
  const manga = buildImagePrompt(panel, { ...project, style: 'Manga' });
  assert.match(manga, /Style: Japanese manga style, black and white ink, screentone shading dots/);
  assert.match(buildCharacterSheetPrompt({ name: 'Ali', description: 'boy' }, 'Qora-oq noir'), /film noir graphic novel style/);
  assert.match(buildImagePrompt(panel, { ...project, style: 'pastel crayon' }), /Style: pastel crayon\./);
  for (const i of Object.values(STYLE_INFO)) assert.doesNotMatch(i.prompt, /young hero|rooftop/); // the preview scene is not part of it
});
