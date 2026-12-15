// The page in page pixels. Mutable: setPageConfig() applies the "Komiks ko'rinishi" settings
// (comicsettings.js pageConfig); everything reads PAGE at call time. Defaults = the original page.
export const PAGE = { width: 1600, height: 2263, margin: 48, gutter: 24 };
let ANGLE = 1; // dynamic cut slant: 0 straight, 1 as designed, 1.5 sharper
let IMAGE_LONG = 1024; // long side of generated images where the provider takes any size

export function setImageQuality(long = 1024) { IMAGE_LONG = long; }

export function setPageConfig({ width = 1600, height = 2263, margin = 48, gutter = 24, angle = 1 } = {}) {
  const next = { width, height, margin, gutter };
  if (Object.keys(next).every((k) => PAGE[k] === next[k]) && ANGLE === angle) return false;
  Object.assign(PAGE, next);
  ANGLE = angle;
  cache.clear();
  return true;
}

const OPENAI_SIZES = [
  { width: 1024, height: 1024, aspect: '1:1' },
  { width: 1536, height: 1024, aspect: '3:2' },
  { width: 1024, height: 1536, aspect: '2:3' },
];
const GEMINI_ASPECTS = ['1:1', '3:4', '4:3', '16:9', '9:16'];

function grid(cols, rows) {
  const { width, height, margin, gutter } = PAGE;
  const cw = Math.floor((width - 2 * margin - gutter * (cols - 1)) / cols);
  const ch = Math.floor((height - 2 * margin - gutter * (rows - 1)) / rows);
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push({ x: margin + c * (cw + gutter), y: margin + r * (ch + gutter), w: cw, h: ch });
    }
  }
  return out;
}

export function panelRects(template) {
  switch (template) {
    case 1: return grid(1, 1);
    case 2: return grid(1, 2);
    case 3: {
      const rows = grid(2, 2); // top row cells merged into one wide panel
      const [a, b, , ] = rows;
      const wide = { x: a.x, y: a.y, w: PAGE.width - 2 * PAGE.margin, h: a.h };
      return [wide, rows[2], rows[3]];
    }
    case 4: return grid(2, 2);
    case 6: return grid(2, 3);
    default: throw new Error(`Nomaʼlum shablon: ${template}`);
  }
}

function ratioOf(str) {
  const [a, b] = str.split(':').map(Number);
  return a / b;
}

function nearest(rect, candidates, ratio) {
  const target = Math.log(rect.w / rect.h);
  let best = candidates[0];
  let bestD = Infinity;
  for (const c of candidates) {
    const d = Math.abs(target - Math.log(ratio(c)));
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

function scaleLong(ratio, long = IMAGE_LONG) {
  return ratio >= 1
    ? { width: long, height: Math.round(long / ratio) }
    : { width: Math.round(long * ratio), height: long };
}

export function imageSizeFor(rect, provider) {
  if (provider === 'openai') {
    return { ...nearest(rect, OPENAI_SIZES, (s) => s.width / s.height) };
  }
  if (provider === 'gemini') {
    const aspect = nearest(rect, GEMINI_ASPECTS, ratioOf);
    return { ...scaleLong(ratioOf(aspect)), aspect };
  }
  const { width, height } = scaleLong(rect.w / rect.h);
  return { width, height, aspect: `${width}:${height}` };
}

// ---------------------------------------------------------------------------------------------
// Dynamic templates. A page slot is a convex polygon in page pixels:
//   { pts, core, box: {x,y,w,h} (bounding box), frameless, inset, rect, z }
// pts is what is drawn; core is the gutter-trimmed shape (differs only for frameless slots,
// whose drawn shape bleeds under the neighbouring framed panels). Legacy numeric templates are
// 4-point rect slots ({rect: true}) and keep their old drawing code.
//
// A dynamic layout is a guillotine tree in content fractions (inside the margins):
//   H(v1, v2, top, bottom)  cut from (0,v1) to (1,v2)
//   V(u1, u2, left, right)  cut from (u1,0) to (u2,1)
// Leaves are framed (S) or frameless (F) panels; in-order traversal is the reading order.
// Every cut leaves exactly PAGE.gutter between its two sides, at any angle.

const S = () => ({ leaf: true });
const F = () => ({ leaf: true, frameless: true });
const Hc = (v1, v2, a, b) => ({ t: 'H', p: [v1, v2], a, b });
const Vc = (u1, u2, a, b) => ({ t: 'V', p: [u1, u2], a, b });
// Inset panel drawn over its host leaf: box [u, v, w, h] in content fractions.
const inset = (host, box) => { host.insets = [...(host.insets ?? []), box]; return host; };

const BASES = {
  d2a: () => Hc(0.62, 0.53, S(), S()),
  d2b: () => Hc(0.7, 0.7, F(), S()),
  d3a: () => Hc(0.4, 0.33, S(), Vc(0.6, 0.48, S(), S())),
  d3b: () => Vc(0.6, 0.6, S(), Hc(0.5, 0.5, S(), S())),
  d3c: () => Hc(0.36, 0.36, Vc(0.66, 0.66, S(), S()), S()),
  d3d: () => Hc(0.24, 0.19, S(), Hc(0.76, 0.81, F(), S())),
  d4a: () => Hc(0.27, 0.22, S(), Hc(0.7, 0.76, Vc(0.6, 0.48, S(), S()), S())),
  d4b: () => Vc(0.58, 0.58, S(), Hc(0.33, 0.33, S(), Hc(0.66, 0.66, S(), S()))),
  d4c: () => Hc(0.64, 0.64, inset(S(), [0.6, 0.05, 0.35, 0.22]), Vc(0.5, 0.5, S(), S())),
  d4d: () => Hc(0.6, 0.54, F(), Vc(0.37, 0.27, S(), Vc(0.73, 0.63, S(), S()))),
  d4e: () => Hc(0.22, 0.22, S(), Hc(0.7, 0.7, F(), Vc(0.5, 0.5, S(), S()))),
  d5a: () => Hc(0.22, 0.18, S(), Hc(0.72, 0.77, Vc(0.62, 0.5, S(), Hc(0.47, 0.41, S(), S())), S())),
  d5b: () => Hc(0.78, 0.78, Vc(0.56, 0.56, S(), Hc(0.5, 0.5, S(), S())), Vc(0.5, 0.5, S(), S())),
  d5c: () => Hc(0.3, 0.3, Vc(0.34, 0.34, S(), Vc(0.67, 0.67, S(), S())), inset(S(), [0.05, 0.7, 0.3, 0.24])),
  d5d: () => Hc(0.22, 0.22, Vc(0.5, 0.5, S(), S()), Hc(0.44, 0.44, Vc(0.5, 0.5, S(), S()), F())),
  d6a: () => Hc(0.28, 0.24, Vc(0.58, 0.46, S(), S()), Hc(0.66, 0.71, Vc(0.7, 0.58, S(), S()), Vc(0.36, 0.46, S(), S()))),
  d6b: () => Hc(0.26, 0.26, Vc(0.66, 0.66, S(), S()), Hc(0.76, 0.76, Vc(0.6, 0.6, S(), Hc(0.5, 0.5, S(), S())), S())),
  d6c: () => Hc(0.52, 0.46, F(), Hc(0.76, 0.81, Vc(0.55, 0.43, S(), S()), Vc(0.36, 0.26, S(), Vc(0.72, 0.62, S(), S())))),
};
const MIRRORS = ['', '-x', '-y', '-xy'];
export const DYNAMIC_COUNTS = [2, 3, 4, 5, 6];
const BLEED = 14; // how far a frameless panel reaches under its framed neighbours
const DYN_ID = /^(d([2-6])[a-z])(-x|-y|-xy)?$/;

function mirrorTree(n, mx, my) {
  if (n.leaf) {
    const insets = n.insets?.map(([u, v, w, h]) => [mx ? 1 - u - w : u, my ? 1 - v - h : v, w, h]);
    return { ...n, ...(insets ? { insets } : {}) };
  }
  const a = mirrorTree(n.a, mx, my), b = mirrorTree(n.b, mx, my);
  if (n.t === 'H') {
    const [v1, v2] = n.p;
    const p = mx ? [v2, v1] : [v1, v2];
    return my ? { t: 'H', p: [1 - p[0], 1 - p[1]], a: b, b: a } : { t: 'H', p, a, b };
  }
  const [u1, u2] = n.p;
  const p = my ? [u2, u1] : [u1, u2];
  return mx ? { t: 'V', p: [1 - p[0], 1 - p[1]], a: b, b: a } : { t: 'V', p, a, b };
}

const CW = () => PAGE.width - 2 * PAGE.margin;
const CH = () => PAGE.height - 2 * PAGE.margin;
const toPx = (u, v) => [PAGE.margin + u * CW(), PAGE.margin + v * CH()];

// The cut's two ends, its slant scaled by ANGLE around its middle (kept inside the content).
function cutEnds([a, b]) {
  if (ANGLE === 1) return [a, b];
  const m = (a + b) / 2, d = ((b - a) / 2) * ANGLE;
  const c = (v) => Math.min(0.96, Math.max(0.04, v));
  return [c(m - d), c(m + d)];
}

function cutLine(n) {
  const [p1, p2] = cutEnds(n.p);
  return n.t === 'H' ? [toPx(0, p1), toPx(1, p2)] : [toPx(p1, 0), toPx(p2, 1)];
}

// Sutherland-Hodgman: keep the part of a convex polygon where sign * distance(line) >= off.
function clipHalf(poly, [p1, p2], sign, off) {
  const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
  const len = Math.hypot(dx, dy);
  const dist = (p) => sign * ((dx * (p[1] - p1[1]) - dy * (p[0] - p1[0])) / len) - off;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = dist(a), db = dist(b);
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

export function polygonArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}

function bbox(pts) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function slotOf(pts, extra) {
  return { pts, core: pts, box: bbox(pts), frameless: false, inset: false, rect: false, z: 1, ...extra };
}

function buildTree(node) {
  const g = PAGE.gutter / 2;
  const start = [toPx(0, 0), toPx(1, 0), toPx(1, 1), toPx(0, 1)];
  const slots = [];
  const cuts = [];
  (function walk(n, core, ext) {
    if (n.leaf) {
      const round = (poly) => poly.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]);
      slots.push(n.frameless
        ? slotOf(round(ext), { core: round(core), box: bbox(round(ext)), frameless: true, z: 0 })
        : slotOf(round(core)));
      for (const [u, v, w, h] of n.insets ?? []) {
        const [x0, y0] = toPx(u, v), [x1, y1] = toPx(u + w, v + h);
        slots.push(slotOf([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], { inset: true, z: 2 }));
      }
      return;
    }
    const line = cutLine(n);
    cuts.push(line);
    const sa = n.t === 'H' ? -1 : 1; // H: top side has negative distance; V: left side positive
    walk(n.a, clipHalf(core, line, sa, g), clipHalf(ext, line, sa, -g - BLEED));
    walk(n.b, clipHalf(core, line, -sa, g), clipHalf(ext, line, -sa, -g - BLEED));
  })(node, start, start);
  return { slots, cuts };
}

const cache = new Map();
function dynamicLayout(id) {
  if (cache.has(id)) return cache.get(id);
  const m = DYN_ID.exec(String(id));
  if (!m || !BASES[m[1]]) return null;
  const mx = m[3] === '-x' || m[3] === '-xy';
  const my = m[3] === '-y' || m[3] === '-xy';
  const { slots, cuts } = buildTree(mirrorTree(BASES[m[1]](), mx, my));
  const angles = cuts.map(([p1, p2]) => {
    const dx = Math.abs(p2[0] - p1[0]), dy = Math.abs(p2[1] - p1[1]);
    return (Math.atan2(Math.min(dx, dy), Math.max(dx, dy)) * 180) / Math.PI;
  });
  const out = {
    id, base: m[1], count: slots.length, slots,
    kind: angles.some((a) => a > 0.01) ? 'angled' : 'straight',
    cuts: cuts.map(([p1, p2], i) => ({ p1, p2, length: Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), angle: angles[i] })),
  };
  cache.set(id, out);
  return out;
}

export function isTemplate(t) {
  return DEFAULTS_TEMPLATES.includes(t) || !!dynamicLayout(t);
}
const DEFAULTS_TEMPLATES = [1, 2, 3, 4, 6];

export function isDynamic(t) {
  return typeof t === 'string' && !!dynamicLayout(t);
}

// Slots for any page template (legacy number or dynamic id).
export function pageSlots(template) {
  if (typeof template === 'number') {
    return panelRects(template).map((r) => ({
      pts: [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]],
      core: null, box: r, frameless: false, inset: false, rect: true, z: 1,
    })).map((s) => ({ ...s, core: s.pts }));
  }
  const d = dynamicLayout(template);
  if (!d) throw new Error(`Nomaʼlum shablon: ${template}`);
  return d.slots;
}

export function templateCuts(id) {
  return dynamicLayout(id)?.cuts ?? [];
}

// allow (KADR settings): { frameless, inset } false leaves out layouts with frameless hero panels
// or inset panels (every panel count keeps at least one plain layout).
export function dynamicVariants(count, { frameless = true, inset = true } = {}) {
  const out = [];
  const seen = new Set();
  for (const base of Object.keys(BASES)) {
    if (Number(base[1]) !== count) continue;
    const tree = JSON.stringify(BASES[base]());
    if ((!frameless && tree.includes('"frameless":true')) || (!inset && tree.includes('"insets"'))) continue;
    for (const m of MIRRORS) {
      const v = dynamicLayout(base + m);
      const key = JSON.stringify(v.slots.map((s) => [s.pts, s.frameless]));
      if (!seen.has(key)) { seen.add(key); out.push(v); } // symmetric layouts mirror onto themselves
    }
  }
  return out;
}

// A page's own black background wins; otherwise the comic's page colour (white by default).
export function pageBackground(page, base = '#ffffff') {
  return page?.bg === 'black' ? '#000000' : base;
}

// Panels per page for a dynamic comic: about 4, always 2..6 (a lone panel gets a page of 1).
// minPages (optional): fill at least that many pages when every page can still keep 2 panels,
// otherwise as many pages as the 2-per-page rule allows.
export function paginate(n, perPage = 4, minPages = 0) {
  if (n <= 0) return [];
  if (n === 1) return [1];
  const per = Math.min(6, Math.max(2, Math.round(Number(perPage)) || 4));
  let pages = Math.max(1, Math.round(n / per));
  const min = Math.round(Number(minPages));
  if (Number.isFinite(min) && min > pages) pages = Math.max(pages, Math.min(min, Math.floor(n / 2)));
  while (Math.ceil(n / pages) > 6) pages++;
  while (pages > 1 && Math.floor(n / pages) < 2) pages--;
  const base = Math.floor(n / pages), extra = n % pages;
  return Array.from({ length: pages }, (_, i) => base + (i < extra ? 1 : 0));
}

const CLOSE = new Set(['extreme-close-up', 'close-up']);
const WIDE = new Set(['establishing', 'wide']);

function hash01(seed, str) {
  let h = (seed >>> 0) ^ 0x9e3779b9;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  return (h ^ (h >>> 13)) / 4294967296;
}

// Picks the dynamic variant that best fits the panels' direction (pure, deterministic):
// the biggest slot goes to the high-emphasis panel, close-ups to tall or narrow slots,
// establishing/wide shots to wide strips, insets to panels with little or no dialogue,
// and the previous page's layout is not repeated.
export function assignTemplate(panels, variants, seed = 0, prev = null) {
  if (!panels?.length || !variants?.length) return null;
  const list = variants.filter((v) => v.slots.length === panels.length);
  if (!list.length) return null;
  const prevV = prev ? dynamicLayout(prev) : null;
  const hero = panels.findIndex((p) => p?.emphasis === 'high');
  const cw = CW();
  let best = null, bestScore = -Infinity;
  for (const v of list) {
    const areas = v.slots.map((s) => polygonArea(s.pts));
    const big = areas.indexOf(Math.max(...areas));
    let score = 0;
    if (hero >= 0 && big === hero) score += 10;
    if (panels[big]?.emphasis === 'low') score -= 3;
    v.slots.forEach((s, i) => {
      const shot = panels[i]?.shot;
      const tall = s.box.h / s.box.w > 1.2 || s.box.w < cw * 0.5;
      const wide = s.box.w / s.box.h > 1.5;
      if (CLOSE.has(shot) && tall) score += 3;
      if (WIDE.has(shot) && wide) score += 3;
      if (WIDE.has(shot) && tall) score -= 1;
      // an inset is small: its lettering would be cramped, so it suits a quiet panel
      if (s.inset) {
        const chars = (panels[i]?.dialogue ?? []).reduce((k, d) => k + String(d?.text ?? '').length, 0);
        score += chars ? -Math.min(30, 4 + chars / 10) : 1;
      }
    });
    if (prevV) {
      if (v.id === prevV.id) score -= 100;
      if (v.base === prevV.base) score -= 20;
      if (v.kind === prevV.kind) score -= 6;
    }
    score += hash01(seed, v.id) * 2;
    if (score > bestScore) { bestScore = score; best = v; }
  }
  return best.id;
}

// Even-odd ray cast; pts is [[x, y], ...] in either winding.
export function pointInPolygon([x, y], pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function edgeDistance([x, y], pts) {
  let best = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, ay] = pts[j], [bx, by] = pts[i];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
  }
  return best;
}

// A point inside the polygon, at least `inset` from every edge when it fits, as close as
// possible to the bounding box's top-right corner (where a panel's toolbar is anchored).
export function interiorAnchor(pts, { inset = 40, steps = 48 } = {}) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const grid = [];
  for (let i = 0; i <= steps; i++) {
    for (let j = 0; j <= steps; j++) {
      const p = [x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * j) / steps];
      if (pointInPolygon(p, pts)) grid.push([p, edgeDistance(p, pts)]);
    }
  }
  for (let need = inset; ; need /= 2) {
    let best = null, bestD = Infinity;
    for (const [p, d] of grid) {
      if (d < need) continue;
      const dist = Math.hypot(x1 - p[0], p[1] - y0);
      if (dist < bestD) { bestD = dist; best = p; }
    }
    if (best) return best;
    if (need < 0.5) break;
  }
  return [xs.reduce((a, b) => a + b, 0) / xs.length, ys.reduce((a, b) => a + b, 0) / ys.length];
}
