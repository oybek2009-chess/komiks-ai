import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bubbleShape, bubbleLayout, connectorLayout, clampSfx, placeSfx, sfxLayout, clampRotation,
  SFX_COLORS, SFX_FONT, fadeBands, CAPTION_FILL, normalizeSfxList,
} from '../js/core/comicmath.js';

const measure = (t, px) => t.length * px * 0.55;
const tailTip = (shape) => shape.shapes.find((s) => s.type === 'poly' && s.points.length === 3)?.points[2];

test('speech tail: legacy default unchanged, left/right/center sides, none', () => {
  const legacy = bubbleShape('speech', 300, 150);
  assert.deepEqual(bubbleShape('speech', 300, 150, { tail: 'left' }), legacy);
  assert.ok(tailTip(legacy)[0] < 150);
  assert.ok(tailTip(bubbleShape('speech', 300, 150, { tail: 'right' }))[0] > 150);
  assert.ok(Math.abs(tailTip(bubbleShape('speech', 300, 150, { tail: 'center' }))[0] - 150) < 1);
  const none = bubbleShape('speech', 300, 150, { tail: 'none' });
  assert.equal(tailTip(none), undefined);
  // body box is the same so a linked pair lines up
  const body = (s) => s.shapes.find((x) => x.type === 'rect');
  assert.deepEqual(body(none), body(legacy));
});

test('bubbleLayout passes the tail from the dialogue line', () => {
  const d = { kind: 'speech', text: 'Salom', x: 0.1, y: 0.1, w: 0.4, h: 0.2, tail: 'right' };
  const l = bubbleLayout(d, 1000, 1000, measure);
  assert.ok(tailTip(l)[0] > l.w / 2);
  const legacy = bubbleLayout({ ...d, tail: undefined }, 1000, 1000, measure);
  assert.ok(tailTip(legacy)[0] < legacy.w / 2);
});

test('caption: cream box, thin border, italic text, top-left', () => {
  const l = bubbleLayout({ kind: 'caption', text: 'Ertasi kuni...', x: 0, y: 0, w: 0.55, h: 0.13 }, 1000, 800, measure);
  assert.equal(l.shapes.length, 1);
  assert.equal(l.shapes[0].type, 'rect');
  assert.equal(l.shapes[0].fill, CAPTION_FILL);
  assert.ok(l.shapes[0].lw > 0 && l.shapes[0].lw < 4);
  assert.equal(l.fontStyle, 'italic');
  assert.equal(l.x, 0);
  assert.equal(l.y, 0);
  assert.equal(bubbleLayout({ kind: 'speech', text: 'a', x: 0, y: 0, w: 0.3, h: 0.2 }, 100, 100, measure).fontStyle, 'normal');
});

test('uppercase lettering is optional', () => {
  const d = { kind: 'speech', text: 'Salom dunyo', x: 0, y: 0, w: 0.5, h: 0.3 };
  assert.equal(bubbleLayout(d, 1000, 1000, measure).lines[0].text, 'Salom dunyo');
  assert.equal(bubbleLayout(d, 1000, 1000, measure, { upper: true }).lines[0].text, 'SALOM DUNYO');
});

test('connectorLayout: short bar between two bubble bodies', () => {
  const a = { kind: 'speech', x: 0.05, y: 0.05, w: 0.4, h: 0.2 };
  const b = { kind: 'speech', x: 0.15, y: 0.3, w: 0.4, h: 0.2 };
  const c = connectorLayout(a, b, 1000, 1000);
  assert.equal(c.points.length, 4);
  const [ax, ay] = c.from, [bx, by] = c.to;
  assert.ok(Math.abs(ax - 250) < 1 && Math.abs(bx - 350) < 1);
  assert.ok(ay > 50 && ay < 250 && by > 300 && by < 500);
  // the bar has a constant width
  const w1 = Math.hypot(c.points[0][0] - c.points[3][0], c.points[0][1] - c.points[3][1]);
  assert.ok(w1 > 10 && w1 < 30);
});

test('SFX: rotation clamp, box clamp allows a slight overflow', () => {
  assert.equal(clampRotation(40), 12);
  assert.equal(clampRotation(-40), -12);
  assert.equal(clampRotation(5), 5);
  assert.equal(clampRotation(NaN), 0);
  const s = clampSfx({ text: 'BAM', x: 2, y: -3, w: 0.4, h: 0.2, rot: 99, skew: 50, color: 'x' });
  assert.ok(s.x <= 1.08 - s.w + 1e-9 && s.x > 1 - s.w);
  assert.ok(s.y >= -0.08 - 1e-9 && s.y < 0);
  assert.equal(s.rot, 12);
  assert.ok(Math.abs(s.skew) <= 10);
  assert.ok(SFX_COLORS.includes(s.color));
  assert.equal(clampSfx({ text: ' ' }), null);
  assert.equal(clampSfx({ text: 'X'.repeat(40) }).text.length, 12);
});

test('placeSfx: corner opposite the bubbles, deterministic, palette colour', () => {
  const top = [{ kind: 'speech', x: 0.02, y: 0.02, w: 0.42, h: 0.2 }];
  const s = placeSfx(top, 'bum!', 3);
  assert.equal(s.text, 'BUM!');
  assert.ok(s.y > 0.5 && s.x > 0.5, 'bottom-right');
  assert.ok(s.x + s.w > 1, 'overflows slightly');
  assert.deepEqual(placeSfx(top, 'bum!', 3), s);
  const bottomRight = [{ kind: 'speech', x: 0.55, y: 0.7, w: 0.42, h: 0.2 }];
  const t = placeSfx(bottomRight, 'VUSH', 3);
  assert.ok(t.x < 0.2 && t.y < 0.2, 'top-left');
  assert.ok(Math.abs(s.rot) <= 12 && SFX_COLORS.includes(s.color));
  assert.ok(placeSfx([], 'X', 1).y > 0.5);
});

test('sfxLayout: centred text fitted to the box, thick outline', () => {
  const s = { text: 'BAM', x: 0.5, y: 0.6, w: 0.4, h: 0.2, rot: -8, skew: -6, color: SFX_COLORS[0] };
  const l = sfxLayout(s, 1000, 500, measure);
  assert.equal(l.cx, 700);
  assert.equal(l.cy, 350);
  assert.ok(l.fontPx <= 100 * 0.85 + 1e-9);
  assert.ok(measure('BAM', l.fontPx) <= 400);
  assert.ok(l.lineWidth >= 4);
  assert.equal(l.rot, -8);
  assert.equal(l.font, SFX_FONT);
  assert.equal(l.fill, SFX_COLORS[0]);
});

test('normalizeSfxList drops junk and clamps', () => {
  assert.deepEqual(normalizeSfxList(undefined), []);
  assert.deepEqual(normalizeSfxList('x'), []);
  const out = normalizeSfxList([{ text: 'Bam', x: 0.5, y: 0.5, w: 0.3, h: 0.2, rot: 30 }, null, { text: '' }, { x: 1 }]);
  assert.equal(out.length, 1);
  assert.equal(out[0].rot, 12);
});

test('fadeBands: four inward gradients from the page colour', () => {
  const bands = fadeBands({ x: 100, y: 200, w: 800, h: 400 }, '#ffffff');
  assert.equal(bands.length, 4);
  for (const b of bands) {
    assert.equal(b.from, 'rgba(255,255,255,1)');
    assert.equal(b.to, 'rgba(255,255,255,0)');
    assert.ok(b.w > 0 && b.h > 0);
  }
  const left = bands[0];
  assert.equal(left.x, 100);
  assert.equal(left.y, 200);
  assert.equal(left.h, 400);
  assert.deepEqual(left.g, [100, 0, 100 + left.w, 0].map((v, i) => (i % 2 ? 200 : v)));
  assert.equal(fadeBands({ x: 0, y: 0, w: 10, h: 10 }, '#000000')[0].from, 'rgba(0,0,0,1)');
});

test('dragIntent: mouse drags after 6px; touch scrolls on a quick move and drags after a 300ms hold', async () => {
  const { dragIntent, DRAG_SLOP, LONG_PRESS_MS } = await import('../js/core/comicmath.js');
  assert.equal(DRAG_SLOP, 6);
  assert.equal(LONG_PRESS_MS, 300);
  assert.equal(dragIntent({ dx: 3, dy: 3, ms: 50, touch: false }), 'wait');
  assert.equal(dragIntent({ dx: 6, dy: 0, ms: 50, touch: false }), 'drag');
  assert.equal(dragIntent({ dx: 0, dy: 8, ms: 50, touch: true }), 'scroll');
  assert.equal(dragIntent({ dx: 2, dy: 0, ms: 120, touch: true }), 'wait');
  assert.equal(dragIntent({ dx: 0, dy: 0, ms: 300, touch: true }), 'drag');
  assert.equal(dragIntent({ dx: 20, dy: 0, ms: 400, touch: true }), 'drag');
});
