import test from 'node:test';
import assert from 'node:assert/strict';
import {
  movePanelToPage, reorderPanel, addPage, deletePage, duplicatePage, fitTemplate, MAX_PANELS,
} from '../js/core/pageops.js';
import { createHistory, HISTORY_MAX } from '../js/core/history.js';
import { snapBox, pointerAngle, rotateBy, canRotate, ROT_MAX } from '../js/core/overlaygeom.js';
import { clampSfx, bubbleLayout } from '../js/core/comicmath.js';
import { buildImagePrompt, cleanChange, CHANGE_MAX } from '../js/ai/prompts.js';
import { isDynamic, pageSlots } from '../js/core/layout.js';
import { drawPage } from '../js/export/render.js';

const P = (id, extra = {}) => ({ id, imageId: `img-${id}`, status: 'done', dialogue: [], ...extra });
const pages3 = () => [
  { id: 'A', template: 4, panels: [P('a1'), P('a2'), P('a3'), P('a4')] },
  { id: 'B', template: 2, panels: [P('b1'), P('b2')] },
  { id: 'C', template: 'd3a', panels: [P('c1'), P('c2'), P('c3')] },
];
const ids = (pages) => pages.map((pg) => pg.panels.map((p) => p.id));

// ---- page and panel operations ----

test('fitTemplate: fixed pages take the smallest grid that fits, dynamic pages a dynamic layout of that count', () => {
  assert.equal(fitTemplate({ template: 4, panels: [P(1), P(2), P(3)] }), 3);
  assert.equal(fitTemplate({ template: 2, panels: [P(1), P(2), P(3), P(4), P(5)] }), 6);
  assert.equal(fitTemplate({ template: 4, panels: [P(1)] }), 1);
  const dyn = fitTemplate({ template: 'd3a', panels: [P(1), P(2), P(3), P(4)] }, { seed: 2 });
  assert.ok(isDynamic(dyn));
  assert.equal(pageSlots(dyn).length, 4);
  assert.equal(fitTemplate({ template: 'd2a', panels: [P(1)] }), 1); // one panel: the plain page of 1
  // a page of 0/1 panels follows the project's DINAMIK default when it grows
  const grown = fitTemplate({ template: 1, panels: [P(1), P(2)] }, { preferDynamic: true });
  assert.ok(isDynamic(grown) && pageSlots(grown).length === 2);
  assert.equal(fitTemplate({ template: 1, panels: [P(1), P(2)] }), 2);
  assert.equal(fitTemplate({ template: 4, panels: [] }), 4); // an empty page keeps its template
});

test('movePanelToPage: to the previous page (appended) and the next page (first); templates re-chosen', () => {
  const src = pages3();
  const back = movePanelToPage(src, 'b1', -1);
  assert.deepEqual(ids(back), [['a1', 'a2', 'a3', 'a4', 'b1'], ['b2'], ['c1', 'c2', 'c3']]);
  assert.equal(back[0].template, 6);
  assert.equal(back[1].template, 1);
  assert.equal(back[2].template, 'd3a'); // untouched page keeps its layout
  assert.deepEqual(ids(src), ids(pages3())); // input not changed
  const fwd = movePanelToPage(src, 'b2', +1);
  assert.deepEqual(ids(fwd), [['a1', 'a2', 'a3', 'a4'], ['b1'], ['b2', 'c1', 'c2', 'c3']]);
  assert.ok(isDynamic(fwd[2].template) && pageSlots(fwd[2].template).length === 4);
  assert.equal(fwd[1].template, 1);
});

test('movePanelToPage: null at the ends, into a full page or for an unknown panel', () => {
  assert.equal(movePanelToPage(pages3(), 'a1', -1), null);
  assert.equal(movePanelToPage(pages3(), 'c3', +1), null);
  assert.equal(movePanelToPage(pages3(), 'zz', +1), null);
  const full = pages3();
  full[0].panels = Array.from({ length: MAX_PANELS }, (_, i) => P(`f${i}`));
  full[0].template = 6;
  assert.equal(movePanelToPage(full, 'b1', -1), null);
});

test('reorderPanel moves a panel within its page; template unchanged; null at the edges', () => {
  const out = reorderPanel(pages3(), 'a2', -1);
  assert.deepEqual(out[0].panels.map((p) => p.id), ['a2', 'a1', 'a3', 'a4']);
  assert.equal(out[0].template, 4);
  assert.deepEqual(reorderPanel(pages3(), 'c2', +1)[2].panels.map((p) => p.id), ['c1', 'c3', 'c2']);
  assert.equal(reorderPanel(pages3(), 'a1', -1), null);
  assert.equal(reorderPanel(pages3(), 'a4', +1), null);
});

test('addPage inserts an empty page after the given index (fixed, or dynamic-ready)', () => {
  const out = addPage(pages3(), 0);
  assert.equal(out.length, 4);
  assert.deepEqual(out[1].panels, []);
  assert.ok(out[1].id && !['A', 'B', 'C'].includes(out[1].id));
  assert.equal(out[1].template, 1);
  assert.equal(addPage(pages3(), 2).at(-1).panels.length, 0);
  assert.equal(addPage([], -1).length, 1);
});

test('deletePage removes one page; duplicatePage copies it after itself with new ids and the same images', () => {
  const del = deletePage(pages3(), 1);
  assert.deepEqual(del.map((p) => p.id), ['A', 'C']);
  assert.equal(deletePage(pages3(), 9), null);
  const dup = duplicatePage(pages3(), 1);
  assert.equal(dup.length, 4);
  assert.notEqual(dup[2].id, 'B');
  assert.equal(dup[2].template, 2);
  assert.deepEqual(dup[2].panels.map((p) => p.imageId), ['img-b1', 'img-b2']);
  assert.ok(dup[2].panels.every((p, i) => p.id !== dup[1].panels[i].id));
  dup[2].panels[0].dialogue.push({ text: 'x' }); // a deep copy
  assert.equal(dup[1].panels[0].dialogue.length, 0);
});

// ---- undo / redo ----

test('history: push, undo, redo; a new edit clears redo', () => {
  const h = createHistory();
  assert.equal(h.canUndo(), false);
  assert.equal(h.undo('s0'), null);
  h.push('s0'); // state before edit 1
  h.push('s1'); // state before edit 2 (current: s2)
  assert.equal(h.undo('s2'), 's1');
  assert.equal(h.undo('s1'), 's0');
  assert.equal(h.undo('s0'), null);
  assert.equal(h.redo('s0'), 's1');
  assert.equal(h.redo('s1'), 's2');
  assert.equal(h.redo('s2'), null);
  assert.equal(h.undo('s2'), 's1');
  h.push('s1'); // new edit after an undo
  assert.equal(h.canRedo(), false);
  assert.equal(h.redo('x'), null);
});

test('history keeps at most 50 snapshots (oldest dropped)', () => {
  assert.equal(HISTORY_MAX, 50);
  const h = createHistory();
  for (let i = 0; i < 60; i++) h.push(`s${i}`);
  let n = 0, last = null;
  for (let s; (s = h.undo('cur')) !== null;) { n++; last = s; }
  assert.equal(n, 50);
  assert.equal(last, 's10');
  h.clear();
  assert.equal(h.canUndo() || h.canRedo(), false);
});

// ---- bubble geometry ----

test('snapBox: a moved box snaps its nearest edge to a line within the threshold', () => {
  const lines = { xs: [0.05, 0.95], ys: [0.05, 0.95] };
  const b = snapBox({ x: 0.08, y: 0.5, w: 0.3, h: 0.2 }, { ...lines, tx: 0.04, ty: 0.04 });
  assert.deepEqual(b, { x: 0.05, y: 0.5, w: 0.3, h: 0.2 });
  const r = snapBox({ x: 0.62, y: 0.73, w: 0.3, h: 0.2 }, { ...lines, tx: 0.04, ty: 0.04 });
  assert.ok(Math.abs(r.x + r.w - 0.95) < 1e-9 && Math.abs(r.y + r.h - 0.95) < 1e-9);
  const far = { x: 0.3, y: 0.3, w: 0.3, h: 0.2 };
  assert.deepEqual(snapBox(far, { ...lines, tx: 0.04, ty: 0.04 }), far);
  // resize: only the right/bottom edge moves
  const s = snapBox({ x: 0.3, y: 0.3, w: 0.62, h: 0.3 }, { ...lines, tx: 0.04, ty: 0.04, resize: true });
  assert.ok(Math.abs(s.w - 0.65) < 1e-9 && s.x === 0.3 && s.h === 0.3);
});

test('rotation: pointer angle, relative drag, clamp and snap to level', () => {
  assert.equal(pointerAngle(0, 0, 0, -10), 0); // straight above the centre = 0
  assert.equal(Math.round(pointerAngle(0, 0, 10, 0)), 90);
  assert.equal(rotateBy(5, 0, 20), 25);
  assert.equal(rotateBy(0, 0, 200), -ROT_MAX); // wraps to -160, then clamps
  assert.equal(rotateBy(0, 0, 80), ROT_MAX);
  assert.equal(rotateBy(10, 0, -8), 0); // within 3 degrees of level: snaps flat
  assert.ok(canRotate({ kind: 'caption' }) && canRotate({ kind: 'narration' }));
  assert.ok(!canRotate({ kind: 'speech' }) && !canRotate({ kind: 'shout' }));
});

test('clampSfx: a placed SFX may turn up to ROT_MAX, an automatic one keeps the old +-12', () => {
  assert.equal(clampSfx({ text: 'bam', rot: 30 }).rot, 12);
  assert.equal(clampSfx({ text: 'bam', rot: 30, manual: true }).rot, 30);
  assert.equal(clampSfx({ text: 'bam', rot: 90, manual: true }).rot, ROT_MAX);
});

test('bubbleLayout carries a caption rotation; speech bubbles never rotate', () => {
  const m = (t, px) => t.length * px * 0.5;
  const cap = bubbleLayout({ kind: 'caption', text: 'Ertasi', x: 0.1, y: 0.1, w: 0.5, h: 0.2, rot: 20 }, 800, 600, m);
  assert.equal(cap.rot, 20);
  assert.equal(bubbleLayout({ kind: 'caption', text: 'E', x: 0, y: 0, w: 0.5, h: 0.2, rot: 99 }, 800, 600, m).rot, ROT_MAX);
  assert.equal(bubbleLayout({ kind: 'speech', text: 'Salom', x: 0, y: 0, w: 0.5, h: 0.2, rot: 20 }, 800, 600, m).rot, undefined);
  assert.equal(bubbleLayout({ kind: 'caption', text: 'E', x: 0, y: 0, w: 0.5, h: 0.2 }, 800, 600, m).rot, undefined);
});

// ---- redraw with your own words ----

test('cleanChange: one line, no quotes or brackets, Uzbek apostrophes kept, at most 200 chars', () => {
  assert.equal(CHANGE_MAX, 200);
  assert.equal(cleanChange("  endi yomg'ir \"yog'sin\"\n<b>  "), "endi yomg'ir yog'sin b");
  assert.equal(cleanChange('x'.repeat(300)).length, 200);
  assert.equal(cleanChange(null), '');
  assert.equal(cleanChange('   '), '');
});

test('buildImagePrompt appends "Change: ..." only when a change is given', () => {
  const project = { style: 'Manga', characters: [] };
  const panel = { description: 'A boy in a park', characterIds: [] };
  const plain = buildImagePrompt(panel, project);
  assert.doesNotMatch(plain, /Change:/);
  const changed = buildImagePrompt(panel, project, undefined, "endi yomg'ir yog'sin");
  assert.match(changed, /Change: endi yomg'ir yog'sin\./);
  assert.match(changed, /Scene: A boy in a park\./);
  assert.equal(changed.replace(/ Change: endi yomg'ir yog'sin\./, ''), plain);
  assert.equal(buildImagePrompt(panel, project, undefined, '  '), plain);
});

// ---- render.js draws the moved / rotated geometry ----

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

test('render.js: a moved caption is drawn at its box and turned around its centre', () => {
  const slot = pageSlots(1)[0].box;
  const d = { kind: 'caption', text: 'Ertasi kuni', x: 0.3, y: 0.4, w: 0.4, h: 0.1, rot: 20 };
  const ctx = mockCtx();
  drawPage(ctx, { template: 1, panels: [{ id: 'p', imageId: null, dialogue: [d] }] }, { measure });
  const tr = ctx.calls.filter((c) => c[0] === 'translate');
  const at = tr.findIndex((c) => Math.abs(c[1] - 0.3 * slot.w) < 1 && Math.abs(c[2] - 0.4 * slot.h) < 1);
  assert.ok(at >= 0, 'translated to the moved box');
  const [, cx, cy] = tr[at + 1];
  assert.ok(Math.abs(cx - 0.2 * slot.w) < 1 && Math.abs(cy - 0.05 * slot.h) < 1, 'then to its centre');
  assert.ok(ctx.calls.some((c) => c[0] === 'rotate' && Math.abs(c[1] - (20 * Math.PI) / 180) < 1e-9));
  // the same caption without rot is not rotated
  const ctx2 = mockCtx();
  drawPage(ctx2, { template: 1, panels: [{ id: 'p', imageId: null, dialogue: [{ ...d, rot: 0 }] }] }, { measure });
  assert.ok(!ctx2.calls.some((c) => c[0] === 'rotate'));
});

test('render.js: a turned SFX uses its own rotation', () => {
  const ctx = mockCtx();
  const sfx = [{ text: 'BAM', x: 0.5, y: 0.5, w: 0.3, h: 0.15, rot: 30, skew: 0, color: '#ff2d2d', manual: true }];
  drawPage(ctx, { template: 1, panels: [{ id: 'p', imageId: null, dialogue: [], sfx }] }, { measure });
  assert.ok(ctx.calls.some((c) => c[0] === 'rotate' && Math.abs(c[1] - (30 * Math.PI) / 180) < 1e-9));
});

// ---- generate.js: one panel redrawn with the user's words ----

import { generateComic } from '../js/core/generate.js';
import { ProviderError } from '../js/ai/errors.js';

function changeEnv(imageFn) {
  const project = {
    id: 'pr', style: 'Manga', script: 's', idea: '', characters: [], locations: [],
    pages: [{ id: 'A', template: 2, panels: [P('x1', { description: 'a cat' }), P('x2', { description: 'a dog' })] }],
  };
  const calls = [];
  const provider = {
    id: 'pollinations', name: 'p', paid: false, isConfigured: () => true,
    async generateText() { throw new Error('no text'); },
    async generateImage(prompt) { calls.push(prompt); if (imageFn) return imageFn(); return new Blob(['n']); },
  };
  const opts = {
    settings: { order: ['pollinations'] }, providers: [provider], mode: 'images', panelIds: ['x2'],
    changes: { x2: "endi yomg'ir yog'sin" }, saveImage: async () => 'new-img', loadImage: async () => null,
    saveProject: async () => {}, sleep: async () => {},
  };
  return { project, opts, calls };
}

test('generate: changes add "Change: ..." to that panel only; the new picture replaces the old', async () => {
  const e = changeEnv();
  await generateComic(e.project, e.opts);
  assert.equal(e.calls.length, 1);
  assert.match(e.calls[0], /Scene: a dog\. .*Change: endi yomg'ir yog'sin\./);
  const [a, b] = e.project.pages[0].panels;
  assert.equal(a.imageId, 'img-x1');
  assert.equal(b.imageId, 'new-img');
  assert.equal(b.description, 'a dog'); // the words are for this redraw only
});

test('generate: a failed change redraw keeps the old picture', async () => {
  const e = changeEnv(() => { throw new ProviderError('refused', { provider: 'pollinations', kind: 'auth' }); });
  const { failed } = await generateComic(e.project, e.opts);
  assert.equal(failed, 1);
  const b = e.project.pages[0].panels[1];
  assert.equal(b.imageId, 'img-x2');
  assert.match(e.calls[0], /Change:/);
});
