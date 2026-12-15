import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePanels, buildSplitPrompt, buildImagePrompt, SHOTS, shotPrompt } from '../js/ai/prompts.js';

const project = {
  language: 'uz', style: 'Manga', panelCountTarget: 3, script: 's', locations: [],
  characters: [{ id: 'a', name: 'Aziz', description: 'boy' }, { id: 'b', name: 'Laylo', description: 'girl' }],
};
const parse = (panels) => parsePanels(JSON.stringify({ panels }), project);

test('split prompt asks for shot, emphasis, sfx, caption, speakerSide with the direction rules', () => {
  const p = buildSplitPrompt(project);
  for (const k of ['"shot"', '"emphasis"', '"sfx"', '"caption"', '"speakerSide"']) assert.ok(p.includes(k), k);
  for (const s of SHOTS) assert.ok(p.includes(s), s);
  assert.match(p, /establishing shot/i);
  assert.match(p, /extreme close-up/i);
  assert.match(p, /same shot/i);
  assert.match(p, /one panel per page.*high/i);
  assert.match(p, /sfx/i);
  assert.match(p, /thought/i);
});

test('parsePanels: shot/emphasis fall back, sfx trimmed and capped, caption kept as a caption line', () => {
  const [a, b, c] = parse([
    { description: 'd1', shot: 'establishing', emphasis: 'high', sfx: 'bang!', caption: 'Bir kuni ertalab...', dialogue: [] },
    { description: 'd2', shot: 'drone-shot', emphasis: 'huge', sfx: '   ', caption: 5 },
    { description: 'd3', sfx: 'KABOOOOOOOOOOOOOOM' },
  ]);
  assert.equal(a.shot, 'establishing');
  assert.equal(a.emphasis, 'high');
  assert.equal(b.shot, 'medium');
  assert.equal(b.emphasis, 'normal');
  assert.equal(c.shot, 'medium');
  assert.equal(a.sfx.length, 1);
  assert.equal(a.sfx[0].text, 'BANG!');
  assert.ok(Math.abs(a.sfx[0].rot) <= 12);
  assert.deepEqual(b.sfx, []);
  assert.ok(c.sfx[0].text.length <= 12);
  const cap = a.dialogue.find((d) => d.kind === 'caption');
  assert.equal(cap.text, 'Bir kuni ertalab...');
  assert.equal(cap.x, 0);
  assert.equal(cap.y, 0);
  assert.equal(b.dialogue.length, 0);
});

test('parsePanels: speakerSide sets tails, second speaker opposite; legacy panels keep no tail', () => {
  const [p, q] = parse([
    {
      description: 'd', speakerSide: 'right',
      dialogue: [{ character: 'Aziz', text: 'Salom' }, { character: 'Laylo', text: 'Va alaykum' }, { character: null, text: 'Shunday', kind: 'narration' }],
    },
    { description: 'd', dialogue: [{ character: 'Aziz', text: 'Salom' }] },
  ]);
  assert.equal(p.speakerSide, 'right');
  assert.equal(p.dialogue[0].tail, 'right');
  assert.ok(p.dialogue[0].x > 0.4, 'right speaker bubble on the right');
  assert.equal(p.dialogue[1].tail, 'left');
  assert.ok(p.dialogue[1].x < 0.3);
  assert.equal(p.dialogue[2].tail, undefined);
  assert.equal(q.speakerSide, null);
  assert.equal(q.dialogue[0].tail, undefined);
});

test('parsePanels: two consecutive lines of one speaker become linked bubbles', () => {
  const [p] = parse([{
    description: 'd', speakerSide: 'left',
    dialogue: [{ character: 'Aziz', text: 'Salom' }, { character: 'Aziz', text: 'Qalaysan?' }, { character: 'Laylo', text: 'Yaxshi' }],
  }]);
  const [a, b, c] = p.dialogue;
  assert.equal(a.tail, 'none');
  assert.equal(b.link, true);
  assert.equal(b.tail, 'left');
  assert.ok(!c.link);
  assert.ok(b.y > a.y);
  for (const d of p.dialogue) assert.ok(d.x >= 0 && d.y >= 0 && d.x + d.w <= 1 + 1e-9 && d.y + d.h <= 1 + 1e-9);
});

test('thought lines stay thought bubbles', () => {
  const [p] = parse([{ description: 'd', dialogue: [{ character: 'Aziz', text: 'Hmm', kind: 'thought' }] }]);
  assert.equal(p.dialogue[0].kind, 'thought');
});

test('shot -> camera language in the image prompt, sfx and captions never reach it', () => {
  for (const s of SHOTS) assert.ok(shotPrompt(s).length > 10, s);
  assert.equal(shotPrompt('nope'), '');
  const panel = { description: 'd', scene: 'A boy runs through a market', shot: 'low-angle', characterIds: [], sfx: [{ text: 'VUSH' }], dialogue: [{ kind: 'caption', text: 'Ertasi kuni' }] };
  const prompt = buildImagePrompt(panel, project);
  assert.match(prompt, /low-angle/i);
  assert.match(prompt, /dynamic composition, expressive acting, strong silhouette/i);
  assert.ok(!prompt.includes('VUSH'));
  assert.ok(!prompt.includes('Ertasi'));
  assert.ok(prompt.startsWith('Wordless illustration'));
  assert.ok(prompt.endsWith('no lettering, no signature, no watermark.'));
  const ecu = buildImagePrompt({ ...panel, shot: 'extreme-close-up' }, project);
  assert.match(ecu, /extreme close-up/i);
  // legacy panels without a shot are unchanged
  const legacy = buildImagePrompt({ ...panel, shot: undefined }, project);
  assert.ok(!/dynamic composition/i.test(legacy));
});
