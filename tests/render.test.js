import test from 'node:test';
import assert from 'node:assert/strict';
import { drawPage } from '../js/export/render.js';
import { pageSlots } from '../js/core/layout.js';

// Records every call/assignment on a fake 2D context.
function mockCtx() {
  const calls = [];
  const target = {};
  const ctx = new Proxy(target, {
    get(t, k) {
      if (k === 'calls') return calls;
      if (k in t) return t[k];
      if (k === 'createLinearGradient') return (...a) => { calls.push([k, ...a]); return { addColorStop: (...s) => calls.push(['addColorStop', ...s]) }; };
      return (...a) => { calls.push([k, ...a]); };
    },
    set(t, k, v) { t[k] = v; calls.push(['set:' + String(k), v]); return true; },
  });
  return ctx;
}
const measure = (t, px) => t.length * px * 0.55;
const names = (ctx) => ctx.calls.map((c) => c[0]);
const panel = (extra = {}) => ({ id: 'p', imageId: null, dialogue: [], ...extra });

test('legacy rect page draws exactly as before: rect clip + strokeRect, no polygon path', () => {
  const ctx = mockCtx();
  drawPage(ctx, { template: 4, panels: [panel(), panel(), panel(), panel()] }, { bitmaps: new Map(), measure });
  const n = names(ctx);
  assert.equal(n.filter((x) => x === 'rect').length, 4);
  assert.equal(n.filter((x) => x === 'strokeRect').length, 4);
  assert.equal(n.filter((x) => x === 'clip').length, 4);
  assert.ok(!n.includes('lineTo'));
  assert.ok(ctx.calls.some((c) => c[0] === 'set:fillStyle' && c[1] === '#ffffff'));
});

test('dynamic page: polygon clip with moveTo/lineTo, stroked borders', () => {
  const ctx = mockCtx();
  const slots = pageSlots('d4a');
  drawPage(ctx, { template: 'd4a', panels: [panel(), panel(), panel(), panel()] }, { bitmaps: new Map(), measure });
  const n = names(ctx);
  assert.equal(n.filter((x) => x === 'clip').length, 4);
  assert.ok(n.filter((x) => x === 'moveTo').length >= 8); // clip path + border path per slot
  assert.ok(n.filter((x) => x === 'lineTo').length >= 8 * 3);
  assert.equal(n.filter((x) => x === 'stroke').length, 4);
  assert.ok(!n.includes('strokeRect'));
  const first = ctx.calls.find((c) => c[0] === 'moveTo');
  const z0 = [...slots].sort((a, b) => a.z - b.z)[0];
  assert.deepEqual(first.slice(1), z0.pts[0]);
});

test('frameless slot: no border and no fade (clean polygon clip); inset: white ring over dark outline; black page', () => {
  const ctx = mockCtx();
  const four = [panel(), panel(), panel(), panel()];
  drawPage(ctx, { template: 'd4d', bg: 'black', panels: four }, { bitmaps: new Map(), measure });
  const n = names(ctx);
  assert.equal(n.filter((x) => x === 'createLinearGradient').length, 0);
  assert.equal(n.filter((x) => x === 'stroke').length, 3); // 4 slots, 1 frameless
  assert.ok(ctx.calls.some((c) => c[0] === 'set:fillStyle' && c[1] === '#000000'));

  const ctx2 = mockCtx();
  drawPage(ctx2, { template: 'd4c', panels: four }, { bitmaps: new Map(), measure });
  const widths = ctx2.calls.filter((c) => c[0] === 'set:lineWidth').map((c) => c[1]);
  assert.ok(widths.includes(12) && widths.includes(6));
  const strokes = ctx2.calls.filter((c) => c[0] === 'set:strokeStyle').map((c) => c[1]);
  assert.ok(strokes.includes('#ffffff'));
});

test('overlays: bubbles, connector and SFX are drawn; SFX rotated with stroked + filled text', () => {
  const ctx = mockCtx();
  const p = panel({
    dialogue: [
      { kind: 'speech', text: 'Salom', x: 0.02, y: 0.02, w: 0.4, h: 0.2, tail: 'none', characterId: 'a' },
      { kind: 'speech', text: 'Qalaysan?', x: 0.1, y: 0.25, w: 0.4, h: 0.2, link: true, tail: 'right', characterId: 'a' },
      { kind: 'caption', text: 'Ertasi kuni', x: 0, y: 0, w: 0.5, h: 0.12 },
    ],
    sfx: [{ text: 'BAM', x: 0.6, y: 0.8, w: 0.4, h: 0.2, rot: 9, skew: -5, color: '#ff2d2d' }],
  });
  drawPage(ctx, { template: 'd2a', panels: [p, panel()] }, { bitmaps: new Map(), measure, upper: true });
  const n = names(ctx);
  assert.ok(n.includes('rotate'));
  assert.ok(ctx.calls.some((c) => c[0] === 'rotate' && Math.abs(c[1] - (9 * Math.PI) / 180) < 1e-9));
  assert.ok(ctx.calls.some((c) => c[0] === 'strokeText' && c[1] === 'BAM'));
  assert.ok(ctx.calls.some((c) => c[0] === 'fillText' && c[1] === 'BAM'));
  assert.ok(ctx.calls.some((c) => c[0] === 'fillText' && c[1] === 'SALOM'));
  assert.ok(ctx.calls.some((c) => c[0] === 'set:font' && /italic/.test(c[1])));
});

test('images are cropped to fill the slot bounding box', () => {
  const ctx = mockCtx();
  const bmp = { width: 1000, height: 1000 };
  const slots = pageSlots('d3a');
  drawPage(ctx, { template: 'd3a', panels: [panel({ imageId: 'i1' }), panel(), panel()] }, { bitmaps: new Map([['i1', bmp]]), measure });
  const di = ctx.calls.find((c) => c[0] === 'drawImage');
  assert.ok(di);
  const [, , , , , , dx, dy, dw, dh] = di;
  assert.deepEqual([dx, dy, dw, dh], [slots[0].box.x, slots[0].box.y, slots[0].box.w, slots[0].box.h]);
});

test('comic settings: the default look draws the very same calls as no look at all', async () => {
  const { comicLook, normalizeComicSettings } = await import('../js/core/comicsettings.js');
  const page = (t) => ({ template: t, panels: [1, 2, 3, 4].map((i) => panel({ dialogue: [{ kind: 'speech', text: 'Salom ' + i, x: 0.1, y: 0.1, w: 0.4, h: 0.2 }], sfx: [{ text: 'BAM', x: 0.5, y: 0.6, w: 0.3, h: 0.2 }] })) });
  for (const t of [4, 'd4a', 'd4c']) {
    const a = mockCtx(), b = mockCtx();
    drawPage(a, page(t), { bitmaps: new Map(), measure });
    drawPage(b, page(t), { bitmaps: new Map(), measure, look: comicLook(normalizeComicSettings({})) });
    assert.deepEqual(b.calls, a.calls, String(t));
  }
});

test('comic settings: border width/colour, page colour and SFX off reach the canvas', async () => {
  const { comicLook, normalizeComicSettings } = await import('../js/core/comicsettings.js');
  const look = comicLook(normalizeComicSettings({ page: { bg: 'cream' }, panel: { border: 10, borderColor: '#ff0000' }, sfx: { enabled: false } }));
  const ctx = mockCtx();
  const p = panel({ sfx: [{ text: 'BAM', x: 0.5, y: 0.6, w: 0.3, h: 0.2 }] });
  drawPage(ctx, { template: 'd4a', panels: [p, panel(), panel(), panel()] }, { bitmaps: new Map(), measure, look });
  assert.ok(ctx.calls.some((c) => c[0] === 'set:fillStyle' && c[1] === '#f6efdc'));
  assert.ok(ctx.calls.some((c) => c[0] === 'set:lineWidth' && c[1] === 10));
  assert.ok(ctx.calls.some((c) => c[0] === 'set:strokeStyle' && c[1] === '#ff0000'));
  assert.ok(!names(ctx).includes('strokeText')); // no SFX drawn
  const none = mockCtx();
  drawPage(none, { template: 4, panels: [panel()] }, { bitmaps: new Map(), measure, look: { ...look, border: 0 } });
  assert.ok(!names(none).includes('strokeRect'));
});
