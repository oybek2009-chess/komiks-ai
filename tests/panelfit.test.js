import test from 'node:test';
import assert from 'node:assert/strict';
import { PAGE, pageSlots, dynamicVariants, pointInPolygon } from '../js/core/layout.js';
import {
  innerRect, overlapArea, overlayRegions, fitBubbleBox, fitSfx, fitPageOverlays, toolbarZone, BUBBLE_MARGIN, SFX_OVERFLOW,
  CROWDED_MIN_FONT,
} from '../js/core/panelfit.js';
import { sfxFontFit, bubbleLayout, sfxLayout, MIN_BUBBLE_FONT, placeSfx } from '../js/core/comicmath.js';

// every dynamic variant (with mirrors) plus the legacy grids
const ALL_LAYOUTS = [...[2, 3, 4, 5, 6].flatMap((n) => dynamicVariants(n)), ...[1, 2, 3, 4, 6].map((id) => ({ id }))];
const measure = (t, px) => String(t).length * px * 0.55;
const EPS = 0.5;
const inside = (r, R, slack = 0) => r.x >= R.x - slack - EPS && r.y >= R.y - slack - EPS
  && r.x + r.w <= R.x + R.w + slack + EPS && r.y + r.h <= R.y + R.h + slack + EPS;
const corners = (r) => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
const toPage = (d, box) => ({ x: box.x + d.x * box.w, y: box.y + d.y * box.h, w: d.w * box.w, h: d.h * box.h });

test('innerRect: a rectangle gives itself minus the margin', () => {
  const r = innerRect([[0, 0], [400, 0], [400, 300], [0, 300]], 10);
  assert.ok(Math.abs(r.x - 10) < 1 && Math.abs(r.y - 10) < 1 && Math.abs(r.w - 380) < 1 && Math.abs(r.h - 280) < 1, JSON.stringify(r));
});

test('innerRect: inside a slanted quad, its corners inside the polygon, not the bounding box', () => {
  const quad = [[0, 0], [400, 0], [300, 300], [0, 300]];
  const r = innerRect(quad, 0);
  for (const c of corners(r)) assert.ok(pointInPolygon([c[0] - 0.01 * Math.sign(c[0] - 150), c[1] - 0.01 * Math.sign(c[1] - 150)], quad), JSON.stringify(c));
  assert.ok(r.x + r.w <= 400 && r.w * r.h > 400 * 300 * 0.6, JSON.stringify(r));
  for (const v of [2, 3, 4, 5, 6].flatMap((n) => dynamicVariants(n))) {
    for (const s of v.slots) {
      const ir = innerRect(s.pts, BUBBLE_MARGIN);
      assert.ok(ir.w > 0 && ir.h > 0, v.id);
      for (const c of corners(ir)) assert.ok(pointInPolygon(c, s.pts), `${v.id} ${c}`);
    }
  }
});

test('sfxFontFit: long words shrink; the rotated word fits the box', () => {
  const unit = 0.6; // text width per px of font, per letter
  const short = sfxFontFit(3 * unit, 400, 150, 0, 0);
  const long = sfxFontFit(9 * unit, 400, 150, 0, 0);
  assert.ok(long < short);
  for (const [rot, skew] of [[0, 0], [12, 0], [-12, 8], [12, -10]]) {
    const f = sfxFontFit(9 * unit, 400, 150, rot, skew);
    const a = (Math.abs(rot) * Math.PI) / 180;
    const tw = 9 * unit * f, th = f;
    assert.ok(tw * Math.cos(a) + th * Math.sin(a) <= 400 + EPS, `${rot}/${skew}`);
  }
  assert.ok(sfxFontFit(100, 10, 10) >= 8); // floor
});

test('sfxLayout uses the fit: TOPTOPTOP stays inside its box', () => {
  const s = { text: 'TOPTOPTOP', x: 0.5, y: 0.7, w: 0.42, h: 0.2, rot: 10, skew: 6, color: '#ff6a00' };
  const l = sfxLayout(s, 600, 500, (t, px) => t.length * px * 0.62);
  const tw = 'TOPTOPTOP'.length * l.fontPx * 0.62;
  assert.ok(tw <= l.w, `${tw} > ${l.w}`);
});

test('fitBubbleBox: grows a cramped bubble until the text fits at the minimum font, inside the region', () => {
  const box = { x: 100, y: 100, w: 500, h: 480 };
  const region = innerRect([[100, 100], [600, 100], [600, 580], [100, 580]], BUBBLE_MARGIN);
  const d = { kind: 'speech', text: "Men bu bo'ri bilan oxirigacha jang qilaman, hech qachon qochmayman!", x: 0.05, y: 0.05, w: 0.3, h: 0.15 };
  const f = fitBubbleBox(d, box, region, measure);
  const r = toPage(f, box);
  assert.ok(inside(r, region));
  assert.ok(f.w > d.w || f.h > d.h);
  assert.equal(bubbleLayout({ ...d, ...f }, box.w, box.h, measure).overflow, false);
  assert.ok(bubbleLayout({ ...d, ...f }, box.w, box.h, measure).fontPx >= MIN_BUBBLE_FONT);
  // idempotent: a fitted box stays put
  assert.deepEqual(fitBubbleBox({ ...d, ...f }, box, region, measure), f);
});

test('fitSfx: moved off the bubbles and the toolbar, kept in its region; a user-placed one only clamped', () => {
  const box = { x: 0, y: 0, w: 1000, h: 800 };
  const region = { x: 20, y: 20, w: 960, h: 760 };
  const bubble = { x: 20, y: 600, w: 500, h: 180 };
  const s = { text: 'BAM', x: 0.02, y: 0.75, w: 0.42, h: 0.2, rot: 0, skew: 0, color: '#ff6a00' };
  const f = fitSfx(s, box, region, [bubble]);
  assert.equal(overlapArea(toPage(f, box), bubble), 0);
  assert.ok(inside(toPage(f, box), region));
  assert.deepEqual(fitSfx(f, box, region, [bubble]), f); // stable
  const manual = fitSfx({ ...s, manual: true }, box, region, [bubble]);
  assert.equal(manual.x, s.x);
  assert.equal(manual.manual, true);
});

test('overlayRegions: a host keeps clear of the inset drawn over it', () => {
  for (const id of ['d4c', 'd4c-y', 'd5c', 'd5c-xy']) {
    const slots = pageSlots(id);
    const regions = overlayRegions(slots);
    slots.forEach((s, i) => {
      for (const o of slots) if (o.inset && o !== s) assert.equal(overlapArea(regions[i], o.box), 0, `${id} ${i}`);
    });
  }
});

// Long bubbles, a caption, a thought and an SFX on every panel of every dynamic layout.
function busyPanel(i) {
  const lines = [
    { kind: 'caption', text: 'Ov tugadi. Tun choʻkdi va shahar uxlab qoldi, faqat oy qoldi.' },
    { kind: 'speech', text: "Men bu bo'ri bilan oxirigacha jang qilaman, hech qachon qochmayman!", characterId: 'a' },
    { kind: 'thought', text: "Yana o'sha zerikarli tun... Nega men odamga aylandim?", characterId: 'b' },
  ];
  const dialogue = lines.map((l) => ({ ...l, x: 0, y: 0, w: 0, h: 0 }));
  // the split step's placement (captions top-left, bubbles stacked)
  Object.assign(dialogue[0], { x: 0, y: 0, w: 0.55, h: 0.13 });
  Object.assign(dialogue[1], { x: 0.02, y: 0.18, w: 0.42, h: 0.2 });
  Object.assign(dialogue[2], { x: 0.56, y: 0.34, w: 0.42, h: 0.2 });
  return { id: `p${i}`, dialogue, sfx: [placeSfx(dialogue, i % 2 ? 'TOPTOPTOP' : 'VUSH-SH!', i)] };
}

test('every dynamic layout: overlays inside their panel and the page, never on another panel\'s overlays', () => {
  const PAGE_RECT = { x: 0, y: 0, w: PAGE.width, h: PAGE.height };
  for (const v of ALL_LAYOUTS) {
    const slots = pageSlots(v.id);
    const panels = slots.map((_, i) => busyPanel(i));
    const fitted = fitPageOverlays(panels, slots, measure);
    const regions = overlayRegions(slots);
    const boxes = fitted.map((f, i) => {
      const box = slots[i].box;
      const bubbles = f.dialogue.map((d) => toPage(d, box));
      const sfx = f.sfx.map((s) => toPage(s, box));
      for (const r of bubbles) {
        assert.ok(inside(r, regions[i]), `${v.id} panel ${i} bubble outside its region`);
        assert.ok(inside(r, innerRect(slots[i].pts, 0)), `${v.id} panel ${i} bubble outside the inner rect`);
        assert.ok(inside(r, PAGE_RECT), `${v.id} bubble off the page`);
      }
      for (const r of sfx) {
        assert.ok(inside(r, regions[i], SFX_OVERFLOW), `${v.id} panel ${i} sfx outside`);
        assert.ok(inside(r, PAGE_RECT), `${v.id} sfx off the page`);
        assert.equal(overlapArea(r, toolbarZone(slots[i])) > r.w * r.h * 0.5, false, `${v.id} sfx under the toolbar`);
      }
      f.dialogue.forEach((d) => {
        const l = bubbleLayout(d, box.w, box.h, measure);
        // a crowded small panel may step down, never below the floor
        assert.ok(l.fontPx >= (d.minPx ? CROWDED_MIN_FONT : MIN_BUBBLE_FONT), `${v.id} font ${l.fontPx}`);
      });
      return [...bubbles, ...sfx];
    });
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        for (const a of boxes[i]) for (const b of boxes[j]) assert.equal(overlapArea(a, b), 0, `${v.id}: panel ${i} overlay on panel ${j}`);
      }
    }
  }
});

test('every dynamic layout: lines of one panel do not cover each other (linked pairs excepted)', async () => {
  let checked = 0;
  for (const v of ALL_LAYOUTS) {
    const slots = pageSlots(v.id);
    const fitted = fitPageOverlays(slots.map((_, i) => busyPanel(i)), slots, measure);
    fitted.forEach((f, i) => {
      const rs = f.dialogue.map((d) => toPage(d, slots[i].box));
      for (let a = 0; a < rs.length; a++) for (let b = a + 1; b < rs.length; b++) {
        assert.equal(overlapArea(rs[a], rs[b]), 0, `${v.id} panel ${i}: lines ${a}/${b}`);
        checked++;
      }
    });
  }
  assert.ok(checked > 100);
});

test('fitPageOverlays is stable: fitting the fitted page changes nothing (screen and export agree)', () => {
  for (const v of ALL_LAYOUTS) {
    const slots = pageSlots(v.id);
    const once = fitPageOverlays(slots.map((_, i) => busyPanel(i)), slots, measure);
    const twice = fitPageOverlays(once, slots, measure);
    assert.deepEqual(twice, once, v.id);
  }
});

test('caption position bottom moves an upper-half caption to the lower half (idempotent); top leaves it', async () => {
  const { pageSlots } = await import('../js/core/layout.js');
  const slots = pageSlots(1);
  const cap = { kind: 'caption', text: 'Kecha', x: 0.05, y: 0.05, w: 0.5, h: 0.12 };
  const m = (t, px) => t.length * px * 0.5;
  const panels = [{ dialogue: [cap], sfx: [] }];
  const top = fitPageOverlays(panels, slots, m)[0].dialogue[0];
  const bottom = fitPageOverlays(panels, slots, m, { style: { captionPos: 'bottom' } })[0].dialogue[0];
  assert.ok(top.y < 0.3);
  assert.ok(bottom.y > 0.6);
  const again = fitPageOverlays([{ dialogue: [bottom], sfx: [] }], slots, m, { style: { captionPos: 'bottom' } })[0].dialogue[0];
  assert.equal(again.y, bottom.y);
});
