import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampBox, moveBox, resizeBox, toFraction, defaultBubbleBox, templateOptions, imageCount,
  confirmPlan, runActions, coverRect, bubbleLayout, bubbleShape, MIN_W, MIN_H,
  MIN_BUBBLE_FONT,
} from '../js/core/comicmath.js';

const inside = (b) => b.x >= 0 && b.y >= 0 && b.x + b.w <= 1 + 1e-9 && b.y + b.h <= 1 + 1e-9;
const measure = (t, px) => t.length * px * 0.55;

test('clampBox keeps boxes in 0..1 with minimum size', () => {
  assert.ok(inside(clampBox({ x: 0.9, y: 0.95, w: 0.5, h: 0.5 })));
  const tiny = clampBox({ x: -1, y: -1, w: 0, h: 0 });
  assert.deepEqual(tiny, { x: 0, y: 0, w: MIN_W, h: MIN_H });
  assert.ok(inside(clampBox({ x: NaN, y: 5, w: 9, h: NaN })));
});

test('moveBox / resizeBox clamp to the panel', () => {
  const b = { x: 0.5, y: 0.5, w: 0.4, h: 0.3 };
  const m = moveBox(b, 0.9, -2);
  assert.equal(m.x, 0.6);
  assert.equal(m.y, 0);
  assert.deepEqual([m.w, m.h], [0.4, 0.3]);
  const r = resizeBox(b, 5, 5);
  assert.ok(inside(r));
  assert.equal(r.x, 0.5);
  const s = resizeBox(b, -5, -5);
  assert.deepEqual([s.w, s.h], [MIN_W, MIN_H]);
});

test('toFraction', () => {
  assert.equal(toFraction(50, 200), 0.25);
  assert.equal(toFraction(5, 0), 0);
});

test('defaultBubbleBox avoids existing boxes and falls back', () => {
  const first = defaultBubbleBox([], 'speech');
  const second = defaultBubbleBox([first], 'speech');
  assert.notDeepEqual(first, second);
  assert.ok(inside(first) && inside(second));
  assert.deepEqual(defaultBubbleBox([], 'narration'), { x: 0.02, y: 0.02, w: 0.96, h: 0.12 });
  const full = [{ x: 0, y: 0, w: 1, h: 1 }];
  assert.ok(inside(defaultBubbleBox(full, 'speech')));
});

test('templateOptions offers only templates with enough slots', () => {
  assert.deepEqual(templateOptions(3, 4), [3, 4, 6]);
  assert.deepEqual(templateOptions(5, 6), [6]);
  assert.deepEqual(templateOptions(4, 2), [2, 4, 6]); // legacy current kept
  assert.deepEqual(templateOptions(0, 1), [1, 2, 3, 4, 6]);
});

const proj = (statuses, target = 8) => ({
  panelCountTarget: target, script: 'bor', // a script exists: the plan only draws
  pages: [{ panels: statuses.map((s) => ({ status: s })) }],
});

test('imageCount per mode', () => {
  const p = proj(['done', 'empty', 'error']);
  assert.equal(imageCount(p, 'all'), 8);
  assert.equal(imageCount(p, 'images'), 3);
  assert.equal(imageCount(p, 'allOneProvider'), 3);
  assert.equal(imageCount(p, 'missing'), 2);
});

const prov = (id, name, paid, configured) => ({ id, name, paid, isConfigured: () => configured });
const providers = {
  gemini: prov('gemini', 'Google Gemini', true, false),
  openai: prov('openai', 'OpenAI', true, true),
  pollinations: prov('pollinations', 'Pollinations', false, true),
};
const settings = { order: ['gemini', 'openai', 'pollinations'], askBeforePaid: true };

test('confirmPlan mentions paid provider only when configured and asking', () => {
  const p = proj([], 6);
  const plan = confirmPlan(p, settings, providers, 'all');
  assert.equal(plan.count, 6);
  assert.match(plan.message, /^6 ta rasm chiziladi\./);
  assert.match(plan.message, /OpenAI pullik — taxminan 6 ta rasm/);
  assert.doesNotMatch(confirmPlan(p, { ...settings, askBeforePaid: false }, providers, 'all').message, /pullik/);
  const none = { ...providers, openai: prov('openai', 'OpenAI', true, false) };
  assert.doesNotMatch(confirmPlan(p, settings, none, 'all').message, /pullik/);
  // allOneProvider uses only the first configured provider
  const poll1 = { ...providers, openai: prov('openai', 'OpenAI', true, false) };
  assert.equal(confirmPlan(p, settings, poll1, 'allOneProvider').paid, null);
});

test('confirmPlan warns when existing panels get replaced', () => {
  assert.match(confirmPlan(proj(['done']), settings, providers, 'all').message, /qayta yaratiladi/);
  assert.doesNotMatch(confirmPlan(proj([]), settings, providers, 'all').message, /qayta yaratiladi/);
});

test('runActions', () => {
  assert.deepEqual(runActions(proj([])), []);
  assert.deepEqual(runActions(proj(['done', 'done'])), []);
  assert.deepEqual(runActions(proj(['empty', 'empty'])).map((a) => a.mode), ['images']);
  assert.deepEqual(runActions(proj(['done', 'empty'])).map((a) => a.mode), ['missing', 'allOneProvider']);
  assert.deepEqual(runActions(proj(['error', 'error'])).map((a) => a.mode), ['missing', 'allOneProvider']);
});

test('coverRect crops the longer side centered', () => {
  const c = coverRect(200, 100, 100, 100);
  assert.deepEqual(c, { sx: 50, sy: 0, sw: 100, sh: 100 });
  const t = coverRect(100, 200, 100, 100);
  assert.deepEqual(t, { sx: 0, sy: 50, sw: 100, sh: 100 });
});

test('bubbleShape: every kind yields shapes and a positive text box inside', () => {
  for (const kind of ['speech', 'thought', 'shout', 'narration']) {
    for (const [w, h] of [[300, 160], [40, 20], [1, 1]]) {
      const { shapes, text } = bubbleShape(kind, w, h);
      assert.ok(shapes.length >= 1, kind);
      assert.ok(text.w > 0 && text.h > 0, `${kind} ${w}x${h}`);
    }
  }
  assert.ok(bubbleShape('shout', 300, 200).shapes[0].points.length === 24);
});

test('bubbleLayout: long Uzbek text shrinks to fit, lines stay in the bubble', () => {
  const d = { x: 0.1, y: 0.2, w: 0.5, h: 0.25, kind: 'speech', text: "Oʻzbekiston gʻoyat goʻzal mamlakat, bu yerda toʻylar va bayramlar koʻp boʻladi, mehmonlar doim kutib olinadi" };
  const short = bubbleLayout({ ...d, text: 'Salom' }, 700, 900, measure);
  const long = bubbleLayout(d, 700, 900, measure);
  assert.ok(long.fontPx < short.fontPx);
  assert.ok(long.fontPx >= MIN_BUBBLE_FONT); // never unreadably small
  assert.equal(long.x, 70);
  assert.equal(long.w, 350);
  for (const l of long.lines) assert.ok(l.y > 0 && l.y < long.h, 'line inside bubble');
  const huge = bubbleLayout({ ...d, text: 'x '.repeat(500) }, 700, 900, measure);
  assert.equal(huge.fontPx, MIN_BUBBLE_FONT);
  assert.equal(huge.overflow, true);
});

test('imageCount adds reference sheets for characters without an image', () => {
  const p = { ...proj(['done', 'empty', 'error']), characters: [{ refImageId: null }, { refImageId: 'x' }, {}] };
  assert.equal(imageCount(p, 'all'), 10);
  assert.equal(imageCount(p, 'missing'), 4);
  assert.equal(imageCount(p, 'images'), 5);
  assert.equal(imageCount(p, 'images', { sheets: false }), 3);
});

test('confirmPlan with reviewBeforeImages: stops after split, no paid line', () => {
  const plan = confirmPlan({ ...proj([], 6), reviewBeforeImages: true }, settings, providers, 'all');
  assert.match(plan.message, /to'xtaydi/);
  assert.doesNotMatch(plan.message, /pullik/);
  assert.equal(plan.paid, null);
  assert.match(confirmPlan({ ...proj([], 6), reviewBeforeImages: true }, settings, providers, 'images').message, /pullik/);
});
