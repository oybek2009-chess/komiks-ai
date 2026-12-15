import test from 'node:test';
import assert from 'node:assert/strict';
import { drawPage } from '../js/export/render.js';
import { comicLook } from '../js/core/comicsettings.js';
import { bubbleLayout, sfxLayout, letterStyle, SHADOW_FILL } from '../js/core/comicmath.js';
import { PAGE, pageSlots, dynamicVariants } from '../js/core/layout.js';
import { roughOutline, pageNumberSpot, textureDots, sfxAllowance, borderStrokes, contrastInk, SHADOW_COLOR } from '../js/core/pagedeco.js';
import { fitPageOverlays } from '../js/core/panelfit.js';

function mockCtx() {
  const calls = [];
  return new Proxy({}, {
    get(t, k) {
      if (k === 'calls') return calls;
      if (k in t) return t[k];
      return (...a) => { calls.push([k, ...a]); };
    },
    set(t, k, v) { t[k] = v; calls.push(['set:' + String(k), v]); return true; },
  });
}
const measure = (t, px) => t.length * px * 0.55;
const names = (ctx) => ctx.calls.map((c) => c[0]);
const panel = (extra = {}) => ({ id: 'p', imageId: null, dialogue: [], ...extra });
const draw = (page, comic, opts = {}) => { const ctx = mockCtx(); drawPage(ctx, page, { bitmaps: new Map(), measure, look: comicLook(comic), ...opts }); return ctx; };
const four = (t = 4, extra = () => ({})) => ({ template: t, panels: [0, 1, 2, 3].map((i) => panel(extra(i))) });
const sets = (ctx, k, v) => ctx.calls.some((c) => c[0] === `set:${k}` && c[1] === v);

test('every extra at its default draws the very same calls as no look at all', () => {
  const page = four('d4c', (i) => ({ dialogue: [{ kind: 'speech', text: 'Salom ' + i, x: 0.1, y: 0.1, w: 0.4, h: 0.2 }, { kind: 'caption', text: 'Kecha', x: 0, y: 0.6, w: 0.5, h: 0.15 }], sfx: [{ text: 'BAM', x: 0.5, y: 0.6, w: 0.3, h: 0.2 }] }));
  const a = mockCtx();
  drawPage(a, page, { bitmaps: new Map(), measure });
  assert.deepEqual(draw(page, {}).calls, a.calls);
});

test('page numbers: drawn only when on, centred or on the outer edge', () => {
  assert.ok(!draw(four(), {}, { pageNo: 3 }).calls.some((c) => c[0] === 'fillText' && c[1] === '3'));
  const on = draw(four(), { page: { numbers: true } }, { pageNo: 3 });
  const t = on.calls.find((c) => c[0] === 'fillText' && c[1] === '3');
  assert.ok(t);
  assert.equal(t[2], PAGE.width / 2);
  const odd = pageNumberSpot(3, { pos: 'outer' }), even = pageNumberSpot(4, { pos: 'outer' });
  assert.ok(odd.x > PAGE.width / 2 && even.x < PAGE.width / 2);
  assert.ok(pageNumberSpot(1, { size: 'L' }).px > pageNumberSpot(1, { size: 'S' }).px);
  assert.ok(odd.y > PAGE.height - PAGE.margin);
});

test('paper texture: grain and halftone dots are drawn, deterministic, in an ink that reads on the page', () => {
  assert.deepEqual(textureDots('none', 100, 100), []);
  assert.deepEqual(textureDots('grain', 400, 400), textureDots('grain', 400, 400));
  assert.ok(textureDots('halftone', 400, 400).length > 100);
  const ctx = draw(four(), { page: { texture: 'grain' } });
  assert.ok(names(ctx).filter((n) => n === 'arc').length > 1000);
  assert.ok(sets(ctx, 'globalAlpha', 0.16));
  assert.equal(contrastInk('#000000'), '#f4f1e8');
  assert.equal(contrastInk('#ffffff'), '#1d1d28');
});

test('safe-area guide is screen only: drawn with guides:true, never in export', () => {
  const plain = draw(four(), { page: { safeArea: true } }).calls.filter((c) => c[0] === 'strokeRect').length;
  const guided = draw(four(), { page: { safeArea: true } }, { guides: true }).calls.filter((c) => c[0] === 'strokeRect');
  assert.equal(guided.length, plain + 1);
  assert.deepEqual(guided.at(-1).slice(1), [PAGE.margin, PAGE.margin, PAGE.width - 2 * PAGE.margin, PAGE.height - 2 * PAGE.margin]);
});

test('border style double: a thick rule cleared in the middle with the page colour', () => {
  const ctx = draw(four(), { page: { bg: 'cream' }, panel: { borderStyle: 'double', border: 6 } });
  assert.equal(names(ctx).filter((n) => n === 'strokeRect').length, 0);
  assert.ok(sets(ctx, 'lineWidth', 9) && sets(ctx, 'lineWidth', 3));
  assert.ok(sets(ctx, 'strokeStyle', '#f6efdc'));
});

test('border style rough: a jittered, deterministic outline with more points than the panel', () => {
  const pts = pageSlots(4)[0].pts;
  const r = roughOutline(pts, 1, 4);
  assert.ok(r.length > pts.length);
  assert.deepEqual(r, roughOutline(pts, 1, 4));
  assert.notDeepEqual(r, roughOutline(pts, 2, 4));
  const a = draw(four(), { panel: { borderStyle: 'rough' } });
  const b = draw(four(), { panel: { borderStyle: 'rough' } });
  assert.deepEqual(a.calls, b.calls);
  assert.equal(names(a).filter((n) => n === 'strokeRect').length, 0);
  assert.ok(names(a).filter((n) => n === 'lineTo').length > 40);
  // frameless slots get no border in any style; inset keeps its ring
  assert.deepEqual(borderStrokes(pageSlots('d2b').find((s) => s.frameless), comicLook({ panel: { borderStyle: 'rough' } })), []);
  const inset = pageSlots('d4c').find((s) => s.inset);
  assert.equal(borderStrokes(inset, comicLook({ panel: { borderStyle: 'double' } })).length, 2);
});

test('panel drop shadow: offset polygons filled under the panels', () => {
  const ctx = draw(four(), { panel: { shadow: true, shadowOffset: 10 } });
  const i = ctx.calls.findIndex((c) => c[0] === 'set:fillStyle' && c[1] === SHADOW_COLOR);
  assert.ok(i > 0);
  const firstClip = names(ctx).indexOf('clip');
  assert.ok(i < firstClip, 'shadows come before the panels');
  const move = ctx.calls.slice(i).find((c) => c[0] === 'moveTo');
  const s0 = pageSlots(4)[0].pts[0];
  assert.deepEqual(move.slice(1), [s0[0] + 10, s0[1] + 10]);
  assert.ok(!sets(draw(four(), { panel: { shadow: false, shadowOffset: 10 } }), 'fillStyle', SHADOW_COLOR));
});

test('frameless and inset layouts can be switched off for new pages', () => {
  const all = dynamicVariants(4);
  assert.ok(all.some((v) => v.slots.some((s) => s.frameless)));
  assert.ok(all.some((v) => v.slots.some((s) => s.inset)));
  for (const n of [2, 3, 4, 5, 6]) {
    const plain = dynamicVariants(n, { frameless: false, inset: false });
    assert.ok(plain.length > 0, `count ${n}`);
    assert.ok(plain.every((v) => v.slots.every((s) => !s.frameless && !s.inset)));
  }
  assert.ok(dynamicVariants(4, { frameless: false }).some((v) => v.slots.some((s) => s.inset)));
});

test('SFX: max per page skips the extra ones in reading order; depth draws an offset copy; font and outline', () => {
  assert.deepEqual(sfxAllowance([2, 1, 3], 2), [2, 0, 0]);
  assert.deepEqual(sfxAllowance([2, 1], Infinity), [2, 1]);
  const page = four(4, (i) => ({ sfx: [{ text: 'BAM' + i, x: 0.3, y: 0.3, w: 0.4, h: 0.3 }] }));
  const texts = (ctx) => ctx.calls.filter((c) => c[0] === 'fillText').map((c) => c[1]);
  assert.deepEqual(texts(draw(page, { sfx: { max: 2 } })), ['BAM0', 'BAM1']);
  assert.deepEqual(texts(draw(page, { sfx: { max: 0 } })), []);
  assert.equal(texts(draw(page, {})).length, 4);
  const deep = draw({ template: 1, panels: [page.panels[0]] }, { sfx: { depth: true, font: 'hand', outline: 'L' } });
  assert.equal(deep.calls.filter((c) => c[0] === 'strokeText').length, 2);
  assert.ok(deep.calls.some((c) => c[0] === 'set:font' && /Segoe Print/.test(c[1])));
  const s = { text: 'BAM', x: 0, y: 0, w: 0.5, h: 0.3, rot: 0, skew: 0 };
  assert.ok(sfxLayout(s, 600, 600, measure, { outline: 1.6 }).lineWidth > sfxLayout(s, 600, 600, measure).lineWidth);
  assert.equal(sfxLayout(s, 600, 600, measure).depth, undefined);
});

const talk = { kind: 'speech', text: 'Salom do\'stim qalaysan', x: 0, y: 0, w: 0.6, h: 0.4 };
const L = (comic, d = talk) => bubbleLayout(d, 800, 800, measure, { style: letterStyle(comicLook(comic)) });

test('bubble lettering: outline width, alignment, weight, line height, padding, tail width, shadow', () => {
  const base = L({});
  assert.ok(L({ lettering: { stroke: 7 } }).shapes.filter((s) => s.stroke).every((s) => s.lw === 7));
  const left = L({ lettering: { align: 'left' } });
  assert.equal(left.align, 'left');
  assert.ok(left.lines[0].x < base.lines[0].x);
  assert.equal(L({ lettering: { bold: false } }).fontWeight, 400);
  assert.equal(base.fontWeight, 700);
  const tall = L({ lettering: { lineHeight: 1.6 } });
  if (tall.lines.length > 1 && tall.fontPx === base.fontPx) assert.ok(tall.lines[1].y - tall.lines[0].y > base.lines[1].y - base.lines[0].y);
  else assert.ok(tall.fontPx <= base.fontPx);
  const padded = bubbleLayout(talk, 800, 800, measure, { style: letterStyle(comicLook({ lettering: { padding: 'L' } })) });
  assert.ok(padded.lines[0].x === base.lines[0].x && padded.fontPx <= base.fontPx);
  const tri = (l) => l.shapes.find((s) => s.type === 'poly' && s.stroke).points;
  const width = (l) => tri(l)[1][0] - tri(l)[0][0];
  assert.ok(width(L({ lettering: { tail: 'L' } })) > width(base));
  assert.ok(width(L({ lettering: { tail: 'S' } })) < width(base));
  assert.equal(base.shadow, undefined);
  assert.ok(L({ lettering: { shadow: true } }).shadow > 0);
  const ctx = draw({ template: 1, panels: [panel({ dialogue: [{ ...talk, w: 0.4, h: 0.2 }] })] }, { lettering: { shadow: true } });
  assert.ok(sets(ctx, 'fillStyle', SHADOW_FILL));
});

test('minimum text size: crowded panels never go below it; the default keeps the original floor of 18', () => {
  const lines = Array.from({ length: 6 }, (_, i) => ({ kind: 'speech', text: 'Bu juda uzun gap bo\'lib qoldi ' + i, x: 0.1, y: 0.1 * i, w: 0.3, h: 0.15 }));
  const slots = pageSlots(6);
  const panels = [panel({ dialogue: lines })];
  const min = (comic) => Math.min(...fitPageOverlays(panels, slots, measure, { style: letterStyle(comicLook(comic)) })[0].dialogue
    .map((d) => bubbleLayout(d, slots[0].box.w, slots[0].box.h, measure, { style: letterStyle(comicLook(comic)) }).fontPx));
  assert.ok(min({}) >= 18);
  assert.ok(min({ lettering: { minFont: 30 } }) >= 30);
});

test('captions: own font, size, italic, border width; strip spans the panel; none is outlined text only', () => {
  const cap = { kind: 'caption', text: 'Ertasi kuni', x: 0.1, y: 0.05, w: 0.5, h: 0.15 };
  const base = L({}, cap);
  assert.equal(base.fontStyle, 'italic');
  assert.equal(L({ captionStyle: { italic: false } }, cap).fontStyle, 'normal');
  assert.equal(L({ captionStyle: { font: 'serif' } }, cap).fontFamily, 'Georgia, serif');
  assert.ok(L({ captionStyle: { size: 'L' } }, { ...cap, text: 'Ha' }).fontPx > L({}, { ...cap, text: 'Ha' }).fontPx);
  assert.equal(L({ captionStyle: { border: 0 } }, cap).shapes[0].stroke, false);
  assert.equal(L({ captionStyle: { border: 4 } }, cap).shapes[0].lw, 4);
  const none = L({ captionStyle: { style: 'none' } }, cap);
  assert.deepEqual(none.shapes, []);
  assert.ok(none.halo.width > 0);
  const ctx = draw({ template: 1, panels: [panel({ dialogue: [cap] })] }, { captionStyle: { style: 'none' } });
  assert.ok(ctx.calls.some((c) => c[0] === 'strokeText' && c[1] === 'Ertasi kuni'));
  const slots = pageSlots(4);
  const strip = fitPageOverlays([panel({ dialogue: [cap] })], slots, measure, { style: letterStyle(comicLook({ captionStyle: { style: 'strip' } })) })[0].dialogue[0];
  assert.equal(strip.x, 0);
  assert.equal(strip.w, 1);
});
