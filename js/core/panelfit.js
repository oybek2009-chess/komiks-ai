// Keeps a page's lettering readable and inside its own panel, the same way on screen and in
// export: bubbles and captions are clamped to the panel polygon's inner rectangle (not the
// bounding box) and grown so their text fits at MIN_BUBBLE_FONT; SFX are shrunk to fit their
// box, kept inside the page and the panel plus a small overflow, and moved off bubbles and off
// the panel toolbar. Every function here is pure; measure(text, px, font) -> width.
import { PAGE, interiorAnchor } from './layout.js';
import { bubbleShape, clampSfx, fitLine, minFontOf, floorFontOf, CROWDED_MIN_FONT } from './comicmath.js';

export const BUBBLE_MARGIN = 20; // bubbles keep this far inside the polygon's inner rectangle edge
export const SFX_OVERFLOW = 12;  // SFX may reach this far past the margin (never into a neighbour)
export const INSET_CLEAR = 48;   // a host panel keeps its overlays this far from an inset
export const TOOLBAR = { w: 200, h: 120 }; // page px under the toolbar anchor (redraw/edit + badge)
export { CROWDED_MIN_FONT }; // default floor for a panel too small for its lines at MIN_BUBBLE_FONT
// The "minimum text size" setting moves the floor (style.minFont) and, above 26, the target too.
const lineMinFont = (d, style) => (Number.isFinite(d?.minPx) ? Math.max(floorFontOf(style), Math.min(minFontOf(style), d.minPx)) : minFontOf(style));
const withoutMin = (d) => { const { minPx, ...rest } = d; return rest; };

// Largest-area axis-aligned rectangle inside a convex polygon, shrunk by `margin` on every side.
// For a convex polygon the horizontal extent between two heights is the intersection of the
// extents at those heights, so a search over (top, bottom) pairs finds it.
export function innerRect(pts, margin = 0, steps = 40) {
  const ys = pts.map((p) => p[1]);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  const extent = (y) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xa, ya] = pts[j], [xb, yb] = pts[i];
      if ((y < Math.min(ya, yb)) || (y > Math.max(ya, yb))) continue;
      if (ya === yb) { lo = Math.min(lo, xa, xb); hi = Math.max(hi, xa, xb); continue; }
      const x = xa + ((y - ya) * (xb - xa)) / (yb - ya);
      lo = Math.min(lo, x); hi = Math.max(hi, x);
    }
    return [lo, hi];
  };
  const hs = Array.from({ length: steps + 1 }, (_, i) => y0 + ((y1 - y0) * i) / steps);
  const ext = hs.map(extent);
  let best = { x: 0, y: 0, w: 0, h: 0 }, bestA = -1;
  for (let a = 0; a < hs.length; a++) {
    for (let b = a + 1; b < hs.length; b++) {
      const lo = Math.max(ext[a][0], ext[b][0]), hi = Math.min(ext[a][1], ext[b][1]);
      const area = (hi - lo) * (hs[b] - hs[a]);
      if (hi > lo && area > bestA) { bestA = area; best = { x: lo, y: hs[a], w: hi - lo, h: hs[b] - hs[a] }; }
    }
  }
  const m = Math.min(margin, best.w / 4, best.h / 4);
  return { x: best.x + m, y: best.y + m, w: best.w - 2 * m, h: best.h - 2 * m };
}

const area = (r) => Math.max(0, r.w) * Math.max(0, r.h);
export function overlapArea(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}
const grow = (r, d) => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });
const clipToPage = (r) => {
  const x = Math.max(0, r.x), y = Math.max(0, r.y);
  return { x, y, w: Math.min(PAGE.width, r.x + r.w) - x, h: Math.min(PAGE.height, r.y + r.h) - y };
};

// Where each slot's bubbles may go (page px). A host keeps clear of an inset drawn over it:
// it uses the largest part of its inner rectangle beside the inset.
export function overlayRegions(slots) {
  return slots.map((s, i) => {
    let r = innerRect(s.pts, BUBBLE_MARGIN);
    for (const [j, o] of slots.entries()) {
      if (j === i || !o.inset || o.z <= s.z) continue;
      const b = grow(o.box, INSET_CLEAR);
      if (!overlapArea(r, b)) continue;
      const parts = [
        { x: r.x, y: r.y, w: r.w, h: b.y - r.y },
        { x: r.x, y: b.y + b.h, w: r.w, h: r.y + r.h - (b.y + b.h) },
        { x: r.x, y: r.y, w: b.x - r.x, h: r.h },
        { x: b.x + b.w, y: r.y, w: r.x + r.w - (b.x + b.w), h: r.h },
      ];
      r = parts.reduce((best, p) => (area(p) > area(best) ? p : best), parts[0]);
    }
    return r;
  });
}

// Moves (and if needed shrinks) rect r to lie inside region R.
function clampRect(r, R) {
  const w = Math.min(r.w, R.w), h = Math.min(r.h, R.h);
  const x = Math.min(Math.max(r.x, R.x), R.x + R.w - w);
  const y = Math.min(Math.max(r.y, R.y), R.y + R.h - h);
  return { x, y, w, h };
}

const toPage = (d, box) => ({ x: box.x + d.x * box.w, y: box.y + d.y * box.h, w: d.w * box.w, h: d.h * box.h });
const toFrac = (r, box) => ({ x: (r.x - box.x) / box.w, y: (r.y - box.y) / box.h, w: r.w / box.w, h: r.h / box.h });
const round = (v) => Math.round(v * 1e4) / 1e4;
const roundBox = (f) => ({ x: round(f.x), y: round(f.y), w: round(f.w), h: round(f.h) });

// True when the line's text fits its bubble of w x h page px at its minimum font or larger.
function textFits(d, w, h, measure, upper, style) {
  const { text } = bubbleShape(d.kind, w, h, { ...(d.tail ? { tail: d.tail } : {}), style });
  return !fitLine(d, text, measure, { upper, style, min: lineMinFont(d, style) }).overflow;
}

// One dialogue line's box (fractions of the slot box), grown until its text fits at the minimum
// font (as far as the region allows) and clamped inside the region.
export function fitBubbleBox(d, box, region, measure, { upper = false, style } = {}) {
  let r = toPage(d, box);
  // grow wider faster than taller (fewer, longer lines keep a small panel open), keeping a
  // bubble's shape: a one-line sliver of a balloon reads badly
  for (let i = 0; i < 40 && !textFits(d, r.w, r.h, measure, upper, style); i++) {
    const w = Math.min(region.w, r.w * 1.08);
    const h = Math.min(region.h, r.h * (w > r.w ? 1.04 : 1.08));
    if (w === r.w && h === r.h) break;
    r = { x: r.x - (w - r.w) / 2, y: r.y, w, h };
  }
  return roundBox(toFrac(clampRect(r, region), box));
}

// One SFX (fractions of the slot box) kept inside sfxRegion; unless the user placed it, moved to
// the candidate spot that overlaps the bubbles and the toolbar least (its own spot wins ties).
export function fitSfx(s, box, sfxRegion, avoid = []) {
  let r = clampRect(toPage(s, box), sfxRegion);
  if (!s.manual) {
    const cost = (c) => avoid.reduce((k, a) => k + overlapArea(c, a), 0);
    const R = sfxRegion;
    const xs = [R.x, R.x + (R.w - r.w) / 2, R.x + R.w - r.w];
    const ys = [R.y, R.y + (R.h - r.h) / 2, R.y + R.h - r.h];
    let best = r, bestCost = cost(r);
    for (const y of [ys[2], ys[0], ys[1]]) {
      for (const x of [xs[2], xs[0], xs[1]]) {
        const c = { x, y, w: r.w, h: r.h };
        const k = cost(c);
        if (k < bestCost - 1e-6) { best = c; bestCost = k; }
      }
    }
    r = best;
  }
  const f = roundBox(toFrac(r, box));
  return clampSfx({ ...s, ...f });
}

// Moves a box (page px) off the boxes already placed in its panel: its own spot if free, else
// the first free spot below, above, beside or in a region corner; the least-overlapping otherwise.
const GAP = 8;
export function separate(r, placed, region) {
  const cost = (c) => placed.reduce((k, p) => k + overlapArea(c, p), 0);
  if (!placed.length || cost(r) === 0) return r;
  const R = region;
  const cands = [];
  for (const p of placed) {
    cands.push({ ...r, y: p.y + p.h + GAP }, { ...r, y: p.y - r.h - GAP }, { ...r, x: p.x + p.w + GAP }, { ...r, x: p.x - r.w - GAP });
    cands.push({ ...r, x: R.x, y: p.y + p.h + GAP }, { ...r, x: R.x + R.w - r.w, y: p.y + p.h + GAP });
  }
  cands.push({ ...r, x: R.x, y: R.y + R.h - r.h }, { ...r, x: R.x + R.w - r.w, y: R.y + R.h - r.h }, { ...r, x: R.x + R.w - r.w, y: R.y });
  let best = r, bestCost = cost(r);
  for (const c of cands.map((c) => clampRect(c, R))) {
    const k = cost(c);
    if (k < bestCost - 1e-6) { best = c; bestCost = k; if (!k) break; }
  }
  return best;
}

// Toolbar zone of a slot: below and left of its interior anchor.
export function toolbarZone(slot) {
  const [ax, ay] = interiorAnchor(slot.pts);
  return { x: ax - TOOLBAR.w, y: ay, w: TOOLBAR.w, h: TOOLBAR.h };
}

// Fitted overlays for every panel of a page (no input is changed):
// [{ dialogue: [{...line, x, y, w, h}], sfx: [...] }] in slot-box fractions.
// Caption position "bottom": a caption sitting in the upper half of its panel moves to the
// mirrored spot (idempotent: one already in the lower half stays).
const toBottom = (d) => (d.kind === 'caption' && d.y + d.h / 2 < 0.5 ? { ...d, y: 1 - d.y - d.h } : d);

export function fitPageOverlays(panels, slots, measure, { upper = false, style } = {}) {
  const bottom = style?.captionPos === 'bottom';
  const regions = overlayRegions(slots);
  return panels.map((panel, i) => {
    const slot = slots[i];
    if (!slot) return { dialogue: panel.dialogue ?? [], sfx: panel.sfx ?? [] };
    const box = slot.box;
    const region = regions[i];
    const lines = bottom ? (panel.dialogue ?? []).map(toBottom) : (panel.dialogue ?? []);
    // A crowded small panel steps its minimum font down (never below CROWDED_MIN_FONT) until
    // its lines fit side by side; the size used is kept on each line (minPx) for both renderers.
    const target = minFontOf(style), floor = floorFontOf(style);
    const start = Math.min(target, ...lines.map((d) => lineMinFont(d, style)));
    let dialogue = [];
    for (let min = start; ; min -= 4) {
      const px = Math.max(floor, min);
      const placed = [];
      let crowded = false;
      dialogue = lines.map((d0) => {
        const d = px < target ? { ...d0, minPx: px } : withoutMin(d0);
        const f = fitBubbleBox(d, box, region, measure, { upper, style });
        // a linked bubble overlaps its partner on purpose; everything else gets its own space
        const others = d.link ? placed.slice(0, -1) : placed;
        const r = separate(toPage(f, box), others, region);
        if (others.some((o) => overlapArea(r, o) > 0)) crowded = true;
        placed.push(r);
        return { ...d, ...roundBox(toFrac(r, box)) };
      });
      if (!crowded || px === floor) break;
    }
    // caption style "strip": the caption runs the full width of the panel
    if (style?.captionStyle === 'strip') {
      const full = innerRect(slot.pts, 0);
      dialogue = dialogue.map((d) => (d.kind === 'caption' ? { ...d, x: round((full.x - box.x) / box.w), w: round(full.w / box.w) } : d));
    }
    const sfxRegion = clipToPage(grow(region, SFX_OVERFLOW));
    const avoid = [...dialogue.map((d) => toPage(d, box)), toolbarZone(slot)];
    const sfx = (panel.sfx ?? []).map((s) => fitSfx(s, box, sfxRegion, avoid)).filter(Boolean);
    return { dialogue, sfx };
  });
}

// Region helpers for the comic screen's drag handlers (fractions in, fractions out).
export function slotLimits(slots, i) {
  const region = overlayRegions(slots)[i];
  return { region, sfxRegion: clipToPage(grow(region, SFX_OVERFLOW)), box: slots[i].box };
}
