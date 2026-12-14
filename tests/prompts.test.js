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
  assert.match(pr, /no text/);
  assert.match(pr, /tall boy with red cap/);
  assert.match(pr, /sunny city park/);
  assert.match(pr, /manga/);
  assert.match(pr, /no text, no letters, no speech bubbles, no captions/);
});
test('split prompt has count; script prompt; sheet prompt', () => {
  assert.match(buildSplitPrompt(project), /exactly 5 panels/);
  assert.match(buildScriptPrompt('idea', 'uz', 7), /7/);
  assert.match(buildCharacterSheetPrompt(project.characters[0], 'manga'), /tall boy with red cap/);
});
