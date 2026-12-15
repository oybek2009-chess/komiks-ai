// PDF print bleed and two-page spreads (Eksport), and the single-panel PNG crop. Pure, in mm
// (PDF) or canvas pixels (crop). Bleed 0 without spreads keeps the original export (null).
import { pdfPlacement } from './exportopts.js';
import { exportFileName } from './comicsettings.js';

const A4 = [210, 297];

// [width, height] in mm of a preset's PDF page ({ format, orientation } from pdfFormat()).
export function pdfPageSize({ format, orientation }) {
  const [a, b] = Array.isArray(format) ? format : A4;
  const lo = Math.min(a, b), hi = Math.max(a, b);
  return orientation === 'landscape' ? [hi, lo] : [a, b];
}

// Book order: the first item alone on the right, then two by two ([left, right] indices, null =
// empty half).
export function spreadPairs(count) {
  if (count <= 0) return [];
  const out = [[null, 0]];
  for (let i = 1; i < count; i += 2) out.push([i, i + 1 < count ? i + 1 : null]);
  return out;
}

// The PDF sheets: { format: [w, h], orientation, sheets: [{ fill: [rect], slots: [{ item, x, y, w, h }] }] }.
// pdf: the preset's { format, orientation }; bleed: mm added on every side (the page background
// is extended into it); spread: two pages per sheet; margin: mm inside each page's trim box;
// aspect: page height / width; items: how many images (cover + pages).
export function pdfSheets({ pdf, bleed = 0, spread = false, margin = 0, aspect, items }) {
  if (!(bleed > 0) && !spread) return null;
  const [pw, ph] = pdfPageSize(pdf);
  const halves = spread ? 2 : 1;
  const w = pw * halves + 2 * bleed, h = ph + 2 * bleed;
  const at = pdfPlacement(pw, ph, margin, aspect);
  const place = (item, half) => ({ item, x: bleed + half * pw + at.x, y: bleed + at.y, w: at.w, h: at.h });
  const groups = spread ? spreadPairs(items) : Array.from({ length: items }, (_, i) => [i]);
  const sheets = groups.map((g) => ({
    fill: [{ x: 0, y: 0, w, h }],
    slots: g.map((item, half) => (item === null ? null : place(item, half))).filter(Boolean),
  }));
  return { format: [w, h], orientation: w > h ? 'landscape' : 'portrait', sheets };
}

// The panel's box (page px) as a source rect of a canvas drawn at `scale`, inside the page.
export function panelCrop(box, scale, pageW, pageH) {
  const x0 = Math.max(0, box.x), y0 = Math.max(0, box.y);
  const x1 = Math.min(pageW, box.x + box.w), y1 = Math.min(pageH, box.y + box.h);
  return {
    sx: Math.round(x0 * scale), sy: Math.round(y0 * scale),
    sw: Math.max(1, Math.round((x1 - x0) * scale)), sh: Math.max(1, Math.round((y1 - y0) * scale)),
  };
}

// File name of one panel: the page name with "-kadr-N".
export function panelFileName(pattern, name, page, panel, ext, date = new Date()) {
  const base = exportFileName(pattern, { name, page, date }, ext);
  return `${base.slice(0, -(ext.length + 1))}-kadr-${panel}.${ext}`;
}

// A panel's export page index and its place on that page (pages without panels are skipped, like
// the export); null when the panel is not found.
export function panelPlace(project, id) {
  const pages = (project?.pages ?? []).filter((pg) => pg.panels?.length);
  for (let p = 0; p < pages.length; p++) {
    const i = pages[p].panels.findIndex((x) => x.id === id);
    if (i >= 0) return { page: p, panel: i };
  }
  return null;
}
