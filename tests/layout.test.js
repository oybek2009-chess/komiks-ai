import test from 'node:test';
import assert from 'node:assert/strict';
import { PAGE, panelRects, imageSizeFor } from '../js/core/layout.js';
import { fitText } from '../js/core/bubbles.js';

const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('panelRects: counts, inside margins, no overlap', () => {
  for (const n of [1, 2, 3, 4, 6]) {
    const rects = panelRects(n);
    assert.equal(rects.length, n);
    for (const r of rects) {
      assert.ok(r.x >= PAGE.margin && r.y >= PAGE.margin);
      assert.ok(r.x + r.w <= PAGE.width - PAGE.margin);
      assert.ok(r.y + r.h <= PAGE.height - PAGE.margin);
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.ok(!overlap(rects[i], rects[j]), `${n}: ${i}/${j}`);
  }
});

test('panelRects: 3 = wide top + two bottom', () => {
  const [a, b, c] = panelRects(3);
  assert.ok(a.w > b.w);
  assert.equal(b.y, c.y);
  assert.ok(b.y >= a.y + a.h + PAGE.gutter);
});

test('imageSizeFor', () => {
  assert.deepEqual(imageSizeFor({ x: 0, y: 0, w: 1500, h: 700 }, 'openai'), { width: 1536, height: 1024, aspect: '3:2' });
  assert.deepEqual(imageSizeFor({ x: 0, y: 0, w: 700, h: 1500 }, 'openai'), { width: 1024, height: 1536, aspect: '2:3' });
  assert.deepEqual(imageSizeFor({ x: 0, y: 0, w: 800, h: 800 }, 'openai'), { width: 1024, height: 1024, aspect: '1:1' });
  const g = imageSizeFor({ x: 0, y: 0, w: 1500, h: 700 }, 'gemini');
  assert.equal(g.aspect, '16:9');
  assert.equal(g.width, 1024);
  assert.equal(g.height, 576);
  assert.equal(imageSizeFor({ x: 0, y: 0, w: 750, h: 1000 }, 'gemini').aspect, '3:4');
  const p = imageSizeFor({ x: 0, y: 0, w: 1500, h: 750 }, 'pollinations');
  assert.equal(p.width, 1024);
  assert.equal(p.height, 512);
  assert.equal(imageSizeFor({ x: 0, y: 0, w: 500, h: 1000 }, 'weird').height, 1024);
});

const measure = (t, f) => t.length * f * 0.55;

test('fitText: short text keeps max font', () => {
  const r = fitText('Salom!', { w: 200, h: 80 }, measure);
  assert.equal(r.fontPx, 32);
  assert.equal(r.overflow, false);
  assert.deepEqual(r.lines, ['Salom!']);
});

test('fitText: long Uzbek text shrinks, overflow only at min', () => {
  const text = ('Oʻzbekiston gʻoyat go\'zal mamlakat, bu yerda ').repeat(9).slice(0, 400);
  const r = fitText(text, { w: 200, h: 80 }, measure);
  assert.ok(r.fontPx >= 10);
  if (r.overflow) assert.equal(r.fontPx, 10);
  else assert.ok(r.lines.length * r.fontPx * 1.2 <= 80);
  assert.equal(r.lines.join(' ').replace(/\s+/g, ' ').trim(), text.replace(/\s+/g, ' ').trim());
});

test('fitText: fits without overflow when it can', () => {
  const r = fitText('Oʻzbekiston gʻoyat goʻzal mamlakat', { w: 200, h: 80 }, measure);
  assert.equal(r.overflow, false);
  assert.ok(r.lines.every((l) => measure(l, r.fontPx) <= 200));
});

test('fitText: long word is broken by characters', () => {
  const r = fitText('A'.repeat(60), { w: 100, h: 400 }, measure);
  assert.ok(r.lines.length > 1);
  assert.ok(r.lines.every((l) => measure(l, r.fontPx) <= 100));
  assert.equal(r.lines.join(''), 'A'.repeat(60));
});

test('pointInPolygon: inside, outside, either winding', async () => {
  const { pointInPolygon } = await import('../js/core/layout.js');
  const sq = [[0, 0], [100, 0], [100, 100], [0, 100]];
  assert.equal(pointInPolygon([50, 50], sq), true);
  assert.equal(pointInPolygon([150, 50], sq), false);
  assert.equal(pointInPolygon([50, 50], [...sq].reverse()), true);
});

test('interiorAnchor: near the top-right, inset from every edge, inside the polygon', async () => {
  const { interiorAnchor, pointInPolygon } = await import('../js/core/layout.js');
  const sq = [[0, 0], [400, 0], [400, 300], [0, 300]];
  const [x, y] = interiorAnchor(sq, { inset: 20 });
  assert.ok(Math.abs(x - 380) <= 10 && Math.abs(y - 20) <= 10, `${x},${y}`);
  // slanted right edge: the bbox top-right corner (400,0) lies outside
  const slant = [[0, 0], [300, 0], [400, 300], [0, 300]];
  const p = interiorAnchor(slant, { inset: 20 });
  assert.equal(pointInPolygon(p, slant), true);
  assert.ok(p[0] < 300 && p[1] < 80, String(p));
  // every dynamic slot gets an anchor inside its own polygon
  const { dynamicVariants, pageSlots } = await import('../js/core/layout.js');
  for (const n of [2, 3, 4, 5, 6]) {
    for (const v of dynamicVariants(n)) {
      for (const s of pageSlots(v.id)) assert.equal(pointInPolygon(interiorAnchor(s.pts), s.pts), true, v.id);
    }
  }
});

test('interiorAnchor: a sliver too thin for the inset still yields an inside point', async () => {
  const { interiorAnchor, pointInPolygon } = await import('../js/core/layout.js');
  const thin = [[0, 0], [400, 0], [400, 10], [0, 10]];
  assert.equal(pointInPolygon(interiorAnchor(thin, { inset: 40 }), thin), true);
});
