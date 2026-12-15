// Comic screen (SVG/DOM) version of the page decoration render.js draws on the canvas: panel
// borders (solid, double, rough, inset ring), drop shadows, paper texture, page number and the
// screen-only safe-area guide. Same geometry (pagedeco.js), so screen and export match.
import { PAGE } from '../core/layout.js';
import {
  borderStrokes, shadowPolys, SHADOW_COLOR, pageNumberSpot, PAGE_NO_FONT, contrastInk, textureDots, TEXTURE_ALPHA,
  chapterStrip,
} from '../core/pagedeco.js';
import { BORDER, INSET_OUTLINE, INSET_RING } from '../export/render.js';

const NS = 'http://www.w3.org/2000/svg';
export const svgEl = (tag, attrs) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
const ptsAttr = (pts, dx = 0, dy = 0) => pts.map(([x, y]) => `${x - dx},${y - dy}`).join(' ');

// Panel border in the panel's own box: the original polygon stroke / inset ring for "solid",
// otherwise the styled strokes of pagedeco.borderStrokes().
export function borderSvg(slot, look, index, bg) {
  const r = slot.box;
  const svg = svgEl('svg', { viewBox: `0 0 ${r.w} ${r.h}`, preserveAspectRatio: 'none', class: 'pborder' });
  svg.setAttribute('aria-hidden', 'true');
  const shape = (s) => (s.rect
    ? svgEl('rect', { x: s.rect.x - r.x, y: s.rect.y - r.y, width: s.rect.w, height: s.rect.h, rx: s.r, ry: s.r })
    : svgEl('polygon', { points: ptsAttr(s.pts, r.x, r.y) }));
  const line = (s) => {
    const n = shape(s);
    for (const [k, v] of Object.entries({ fill: 'none', stroke: s.color, 'stroke-width': s.width, 'stroke-linejoin': 'miter' })) n.setAttribute(k, v);
    return n;
  };
  if (look.borderStyle !== 'solid') {
    svg.append(...borderStrokes(slot, look, index, bg).map(line));
    return svg;
  }
  const k = look.border / BORDER;
  if (slot.inset) svg.append(line({ pts: slot.pts, color: look.borderColor, width: INSET_OUTLINE * k }), line({ pts: slot.pts, color: '#ffffff', width: INSET_RING * k }));
  else svg.append(line({ pts: slot.pts, color: look.borderColor, width: look.border }));
  return svg;
}

const pageSvg = (cls) => {
  const svg = svgEl('svg', { viewBox: `0 0 ${PAGE.width} ${PAGE.height}`, preserveAspectRatio: 'none', class: cls });
  svg.setAttribute('aria-hidden', 'true');
  return svg;
};

// Layers under the panels: paper texture (a canvas drawn with the export's dots) and shadows.
export function pageUnderlay(slots, look, bg) {
  const out = [];
  if (look.texture !== 'none') {
    const k = 0.5; // half resolution is plenty for a faint texture
    const c = document.createElement('canvas');
    c.className = 'page-texture';
    c.width = Math.round(PAGE.width * k); c.height = Math.round(PAGE.height * k);
    c.setAttribute('aria-hidden', 'true');
    const g = c.getContext('2d');
    if (g) {
      g.scale(k, k);
      g.globalAlpha = TEXTURE_ALPHA[look.texture];
      g.fillStyle = contrastInk(bg);
      g.beginPath();
      for (const [x, y, r] of textureDots(look.texture, PAGE.width, PAGE.height)) { g.moveTo(x + r, y); g.arc(x, y, r, 0, Math.PI * 2); }
      g.fill();
    }
    out.push(c);
  }
  const shadows = shadowPolys(slots, look.shadow);
  if (shadows.length) {
    const svg = pageSvg('page-under');
    svg.append(...shadows.map((pts) => svgEl('polygon', { points: ptsAttr(pts), fill: SHADOW_COLOR })));
    out.push(svg);
  }
  return out;
}

// Layer over the panels: the page number, the chapter strip (chapter: its heading or null) and
// the safe-area guide (screen only).
export function pageOverlay(n, look, bg, chapter = null) {
  const strip = look.chapters && chapter ? chapterStrip(chapter) : null;
  if (!look.pageNo && !look.safeArea && !strip) return null;
  const svg = pageSvg('page-over');
  if (strip) {
    svg.append(svgEl('rect', { x: strip.x, y: strip.y, width: strip.w, height: strip.h, fill: strip.fill }));
    const t = svgEl('text', {
      x: strip.x + strip.w / 2, y: strip.y + strip.h / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: strip.ink,
      'font-size': strip.px, 'font-weight': 800, 'font-family': strip.font,
    });
    t.textContent = strip.text;
    svg.append(t);
  }
  if (look.pageNo) {
    const s = pageNumberSpot(n, look.pageNo);
    const t = svgEl('text', {
      x: s.x, y: s.y, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: contrastInk(bg),
      'font-size': s.px, 'font-weight': 700, 'font-family': PAGE_NO_FONT,
    });
    t.textContent = s.text;
    svg.append(t);
  }
  if (look.safeArea) {
    const m = PAGE.margin;
    svg.append(svgEl('rect', { x: m, y: m, width: PAGE.width - 2 * m, height: PAGE.height - 2 * m, fill: 'none', stroke: '#ff2d6f', 'stroke-width': 6, 'stroke-dasharray': '36 24' }));
  }
  return svg;
}
