import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PAGE, panelRects, pageSlots, dynamicVariants, templateCuts, assignTemplate, paginate,
  isTemplate, polygonArea, DYNAMIC_COUNTS, pageBackground,
} from '../js/core/layout.js';

const EPS = 0.5;
const content = (PAGE.width - 2 * PAGE.margin) * (PAGE.height - 2 * PAGE.margin);

// Separating-axis test for convex polygons; touching edges do not count as overlap.
function overlap(a, b) {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      const nx = y2 - y1, ny = x1 - x2;
      const proj = (p) => p.map(([x, y]) => x * nx + y * ny);
      const pa = proj(a), pb = proj(b);
      const len = Math.hypot(nx, ny);
      if (Math.max(...pa) <= Math.min(...pb) + EPS * len || Math.max(...pb) <= Math.min(...pa) + EPS * len) return false;
    }
  }
  return true;
}

const allVariants = DYNAMIC_COUNTS.flatMap((n) => dynamicVariants(n));

test('dynamic variants exist for 2..6 panels, at least 2 base layouts each, angled and straight', () => {
  assert.deepEqual(DYNAMIC_COUNTS, [2, 3, 4, 5, 6]);
  for (const n of DYNAMIC_COUNTS) {
    const vs = dynamicVariants(n);
    const bases = new Set(vs.map((v) => v.base));
    assert.ok(bases.size >= 2, `${n}: ${bases.size}`);
    assert.ok(vs.some((v) => v.kind === 'angled'), `${n} angled`);
    assert.ok(vs.some((v) => v.kind === 'straight'), `${n} straight`);
    for (const v of vs) {
      assert.equal(v.slots.length, n, v.id);
      assert.ok(isTemplate(v.id));
      assert.equal(pageSlots(v.id).length, n);
    }
  }
});

test('straight variety: 2:1 top strip, tall left hero column, bottom finale strip, insets, frameless hero', () => {
  const ids = allVariants.map((v) => v.id);
  const has = (pred) => allVariants.some(pred);
  assert.ok(has((v) => v.slots.some((s) => s.inset)), 'inset');
  assert.ok(has((v) => v.slots.some((s) => s.frameless)), 'frameless');
  const W = PAGE.width - 2 * PAGE.margin, H = PAGE.height - 2 * PAGE.margin;
  // tall left column: a slot touching the left margin covering most of the height
  assert.ok(has((v) => v.slots.some((s) => s.box.x <= PAGE.margin + 1 && s.box.h > H * 0.6 && s.box.w < W * 0.7)), 'hero column');
  // bottom finale: full-width slot touching the bottom margin
  assert.ok(has((v) => v.slots.some((s) => s.box.w > W * 0.97 && s.box.y + s.box.h >= PAGE.height - PAGE.margin - 1)), 'finale');
  // 2:1 split of a top strip
  assert.ok(has((v) => {
    const top = v.slots.filter((s) => s.box.y <= PAGE.margin + 1 && !s.inset);
    return top.length === 2 && Math.abs(Math.max(top[0].box.w, top[1].box.w) / Math.min(top[0].box.w, top[1].box.w) - 2) < 0.25;
  }), '2:1 top strip');
  assert.ok(ids.length >= 40);
});

test('template geometry: inside the page, no overlaps except intended (insets, frameless bleed)', () => {
  for (const v of allVariants) {
    for (const s of v.slots) {
      for (const [x, y] of s.pts) {
        assert.ok(x >= PAGE.margin - EPS && x <= PAGE.width - PAGE.margin + EPS, `${v.id} x ${x}`);
        assert.ok(y >= PAGE.margin - EPS && y <= PAGE.height - PAGE.margin + EPS, `${v.id} y ${y}`);
      }
      assert.ok(s.pts.length >= 3);
      assert.ok(polygonArea(s.pts) > content * 0.03, `${v.id} slot too small`);
      // bounding box matches the points
      const xs = s.pts.map((p) => p[0]), ys = s.pts.map((p) => p[1]);
      assert.ok(Math.abs(s.box.x - Math.min(...xs)) < 1 && Math.abs(s.box.y + s.box.h - Math.max(...ys)) < 1);
    }
    const framed = v.slots.filter((s) => !s.inset);
    for (let i = 0; i < framed.length; i++) {
      for (let j = i + 1; j < framed.length; j++) {
        const a = framed[i], b = framed[j];
        assert.ok(!overlap(a.core, b.core), `${v.id}: ${i}/${j}`);
        if (!a.frameless && !b.frameless) assert.ok(!overlap(a.pts, b.pts), `${v.id}: drawn ${i}/${j}`);
      }
    }
    for (const s of v.slots.filter((x) => x.inset)) {
      assert.ok(framed.some((f) => overlap(f.pts, s.pts)), `${v.id}: inset sits on a panel`);
    }
  }
});

test('gutters: consistent width, areas sum to the content area minus gutters', () => {
  for (const v of allVariants) {
    const framed = v.slots.filter((s) => !s.inset);
    const sum = framed.reduce((k, s) => k + polygonArea(s.core), 0);
    const cuts = templateCuts(v.id);
    const maxGutter = cuts.reduce((k, c) => k + c.length * PAGE.gutter, 0);
    assert.ok(sum <= content + 1, v.id);
    assert.ok(sum >= content - maxGutter - 1, `${v.id}: ${sum} vs ${content - maxGutter}`);
    assert.ok(sum >= content * 0.9, v.id);
  }
  // distance between the two sides of a straight cut is exactly the gutter
  const [a, b] = pageSlots('d2b').filter((s) => !s.inset).map((s) => s.core);
  const bottomOfA = Math.max(...a.map((p) => p[1]));
  const topOfB = Math.min(...b.map((p) => p[1]));
  assert.ok(Math.abs(topOfB - bottomOfA - PAGE.gutter) < 0.01);
});

test('angled cuts are 3..8 degrees off their axis; straight ones exactly 0', () => {
  let angled = 0;
  for (const v of allVariants) {
    for (const c of templateCuts(v.id)) {
      const deg = c.angle;
      assert.ok(deg < 0.01 || (deg >= 3 && deg <= 8), `${v.id}: ${deg}`);
      if (deg > 0.01) angled++;
      if (v.kind === 'straight') assert.ok(deg < 0.01, `${v.id} straight but ${deg}`);
    }
  }
  assert.ok(angled > 0);
});

test('legacy numeric templates are axis-aligned rect slots identical to panelRects', () => {
  for (const n of [1, 2, 3, 4, 6]) {
    const slots = pageSlots(n);
    const rects = panelRects(n);
    assert.equal(slots.length, rects.length);
    slots.forEach((s, i) => {
      assert.equal(s.rect, true);
      assert.deepEqual(s.box, rects[i]);
      const r = rects[i];
      assert.deepEqual(s.pts, [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]]);
    });
  }
  assert.throws(() => pageSlots('nope'));
  assert.equal(isTemplate(4), true);
  assert.equal(isTemplate(5), false);
  assert.equal(isTemplate('d4a'), true);
  assert.equal(isTemplate('d9a'), false);
});

test('page background: white by default, black on request', () => {
  assert.equal(pageBackground({}), '#ffffff');
  assert.equal(pageBackground({ bg: 'black' }), '#000000');
  assert.equal(pageBackground({ bg: 'pink' }), '#ffffff');
});

const P = (shot = 'medium', emphasis = 'normal') => ({ shot, emphasis });
const biggest = (slots) => slots.reduce((bi, s, i) => (polygonArea(s.pts) > polygonArea(slots[bi].pts) ? i : bi), 0);

test('assignTemplate: hero slot goes to the high-emphasis panel', () => {
  for (const n of DYNAMIC_COUNTS) {
    for (let k = 0; k < n; k++) {
      const panels = Array.from({ length: n }, (_, i) => P(i === 0 ? 'establishing' : 'medium', i === k ? 'high' : 'normal'));
      const id = assignTemplate(panels, dynamicVariants(n), 7);
      const slots = pageSlots(id);
      assert.equal(biggest(slots), k, `${n} panels, hero ${k}: ${id}`);
    }
  }
});

test('assignTemplate: deterministic, avoids repeating the previous page, mixes kinds', () => {
  const panels = [P('establishing'), P('close-up', 'high'), P('medium'), P('wide')];
  const v = dynamicVariants(4);
  const a = assignTemplate(panels, v, 42);
  assert.equal(assignTemplate(panels, v, 42), a);
  const b = assignTemplate(panels, v, 42, a);
  assert.notEqual(b, a);
  const kind = (id) => v.find((x) => x.id === id).kind;
  assert.notEqual(kind(b), kind(a));
  assert.ok(v.some((x) => x.id === a));
  assert.equal(assignTemplate([], v, 1), null);
  assert.equal(assignTemplate(panels, [], 1), null);
});

test('assignTemplate: close-ups prefer tall or narrow slots, establishing shots wide strips', () => {
  const tallish = (s) => s.box.h / s.box.w > 1.2 || s.box.w < (PAGE.width - 2 * PAGE.margin) * 0.5;
  const wide = (s) => s.box.w / s.box.h > 1.5;
  let hitsTall = 0, hitsWide = 0, runs = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const panels = [P('establishing'), P('extreme-close-up'), P('medium')];
    const slots = pageSlots(assignTemplate(panels, dynamicVariants(3), seed));
    runs++;
    if (tallish(slots[1])) hitsTall++;
    if (wide(slots[0])) hitsWide++;
  }
  assert.ok(hitsTall >= runs * 0.5, `tall ${hitsTall}/${runs}`);
  assert.ok(hitsWide >= runs * 0.5, `wide ${hitsWide}/${runs}`);
});

test('paginate: pages of 2..6 panels, about 4 per page', () => {
  assert.deepEqual(paginate(0), []);
  assert.deepEqual(paginate(1), [1]);
  assert.deepEqual(paginate(4), [4]);
  assert.deepEqual(paginate(8), [4, 4]);
  for (let n = 2; n <= 24; n++) {
    const sizes = paginate(n);
    assert.equal(sizes.reduce((a, b) => a + b, 0), n);
    for (const s of sizes) assert.ok(s >= 2 && s <= 6, `${n}: ${sizes}`);
  }
});

test('assignTemplate across pages: consecutive pages differ and kinds alternate', () => {
  for (const n of DYNAMIC_COUNTS) {
    let prev = null;
    const kinds = [];
    for (let page = 0; page < 6; page++) {
      const panels = Array.from({ length: n }, (_, i) => P(i === 0 ? 'establishing' : 'medium'));
      const id = assignTemplate(panels, dynamicVariants(n), 100 + page, prev);
      const v = dynamicVariants(n).find((x) => x.id === id);
      if (prev) assert.notEqual(v.base, dynamicVariants(n).find((x) => x.id === prev).base, `${n}: ${prev} -> ${id}`);
      kinds.push(v.kind);
      prev = id;
    }
    assert.ok(kinds.includes('angled') && kinds.includes('straight'), `${n}: ${kinds}`);
  }
});

test('assignTemplate: inset slots go to panels with no or short dialogue', () => {
  const talk = (n) => [{ text: 'x'.repeat(n) }];
  for (const n of [4, 5]) {
    for (let talker = 0; talker < n; talker++) {
      for (let seed = 0; seed < 12; seed++) {
        const panels = Array.from({ length: n }, (_, i) => ({ shot: 'medium', emphasis: 'normal', dialogue: i === talker ? talk(160) : [] }));
        const id = assignTemplate(panels, dynamicVariants(n), seed);
        const slots = pageSlots(id);
        assert.equal(!!slots[talker].inset, false, `${id}: talky panel ${talker} in an inset`);
      }
    }
  }
});
