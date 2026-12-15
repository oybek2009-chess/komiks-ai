// Page decoration from "Komiks ko'rinishi": page numbers, paper texture, panel border styles,
// panel drop shadows and the per-page SFX limit. Pure geometry shared by the comic screen (SVG)
// and render.js (canvas), so both draw the same thing. Nothing here runs with the defaults.
import { PAGE } from './layout.js';
import { PAGE_NO_PX } from './comicextra.js';
import { FONT_FAMILY } from './lettering.js';

export const SHADOW_COLOR = 'rgba(0,0,0,0.35)';
export const PAGE_NO_FONT = FONT_FAMILY;

function hash01(a, b) {
  let h = (Math.imul((a >>> 0) ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(b >>> 0, 0x27d4eb2d)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ((h ^ (h >>> 12)) >>> 0) / 4294967296;
}

// Ink that reads on a background colour: dark on light pages, light on dark ones.
export function contrastInk(bg) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(bg ?? ''));
  if (!m) return '#1d1d28';
  const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5 ? '#1d1d28' : '#f4f1e8';
}

// "Qo'pol siyoh" border: the outline subdivided every ~step px, each point nudged across its edge
// by a deterministic amount (same seed -> same wobble on screen, in PNG and in PDF).
export function roughOutline(pts, seed = 0, amp = 3, step = 60) {
  const out = [];
  pts.forEach(([x0, y0], i) => {
    const [x1, y1] = pts[(i + 1) % pts.length];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.round(len / step));
    const nx = len ? -(y1 - y0) / len : 0, ny = len ? (x1 - x0) / len : 0;
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const j = k === 0 ? 0 : (hash01(seed * 131 + i, k) - 0.5) * 2 * amp; // corners stay put
      out.push([x0 + (x1 - x0) * t + nx * j, y0 + (y1 - y0) * t + ny * j]);
    }
  });
  return out;
}

// Strokes of a framed panel's border for a non-solid style (solid keeps the original drawing).
// slot: a layout slot; index: its place on the page (seed); bg: the page colour.
// -> [{ pts, width, color }] (a rect slot with a corner radius and the double style -> { rect, r }).
export function borderStrokes(slot, look, index = 0, bg = '#ffffff') {
  const b = look.border;
  if (!(b > 0) || slot.frameless || look.borderStyle === 'solid') return [];
  const rough = look.borderStyle === 'rough';
  const pts = rough ? roughOutline(slot.pts, index + 1, Math.max(2, b * 0.6)) : slot.pts;
  const round = !rough && slot.rect && look.panelRadius > 0 ? { rect: slot.box, r: look.panelRadius } : { pts };
  if (slot.inset) return [{ ...round, width: (12 * b) / 6, color: look.borderColor }, { ...round, width: (6 * b) / 6, color: '#ffffff' }];
  if (rough) return [{ ...round, width: b, color: look.borderColor }];
  // double: a thick rule with its middle third cleared in the page colour -> two thin rules
  return [{ ...round, width: b * 1.5, color: look.borderColor }, { ...round, width: b * 0.5, color: bg }];
}

// Drop shadows under framed panels: each outline moved down-right by the offset.
export function shadowPolys(slots, offset) {
  if (!(offset > 0)) return [];
  return slots.filter((s) => !s.frameless).map((s) => s.pts.map(([x, y]) => [x + offset, y + offset]));
}

// Page number: centred in the bottom margin, or on the outer edge (odd pages right, even left).
export function pageNumberSpot(n, { pos = 'center', size = 'M' } = {}) {
  const px = PAGE_NO_PX[size] ?? PAGE_NO_PX.M;
  const m = PAGE.margin;
  const y = m >= px * 1.2 ? PAGE.height - m / 2 : PAGE.height - px * 0.7;
  const side = Math.max(m, px * 1.5);
  const x = pos === 'outer' ? (n % 2 ? PAGE.width - side : side) : PAGE.width / 2;
  return { x, y, px, text: String(n) };
}

// Paper texture dots [x, y, r] over a w x h page: "grain" scatters fine specks, "halftone" is a
// regular dot screen growing toward the bottom-right corner. Deterministic (no Math.random).
export function textureDots(kind, w, h) {
  const dots = [];
  if (kind === 'grain') {
    const n = Math.round((w * h) / 700);
    for (let i = 0; i < n; i++) dots.push([hash01(7, i * 3) * w, hash01(7, i * 3 + 1) * h, 0.8 + hash01(7, i * 3 + 2) * 1.6]);
  } else if (kind === 'halftone') {
    const step = 22;
    for (let y = step / 2; y < h; y += step) {
      for (let x = ((y / step) % 2 ? step : step / 2); x < w; x += step) {
        const t = (x / w + y / h) / 2;
        dots.push([x, y, 1 + t * 4.5]);
      }
    }
  }
  return dots;
}
export const TEXTURE_ALPHA = { grain: 0.16, halftone: 0.08 };

// How many SFX each panel may draw when a page allows at most `max` (reading order).
// counts: SFX per panel (after normalizeSfxList).
export function sfxAllowance(counts, max = Infinity) {
  let left = Number.isFinite(max) ? max : Infinity;
  return counts.map((n) => {
    const k = Math.min(n, left);
    left -= k;
    return k;
  });
}

// Chapter title strip ("Boblar"): a dark band across the top margin of the page that opens a
// chapter, the heading centred in it. With a margin under the band height it overlaps the
// panels' top edge. Same box on screen (SVG) and in export (canvas).
export const CHAPTER_FILL = '#1d1d28';
export const CHAPTER_INK = '#f4f1e8';
export function chapterStrip(text) {
  const m = PAGE.margin;
  const h = Math.min(64, Math.max(40, m - 8));
  const w = PAGE.width - 2 * m;
  const label = String(text ?? '').toUpperCase();
  // a long heading gets a smaller font (about 0.7 em per bold capital) so it stays in the band
  const px = Math.max(12, Math.round(Math.min(h * 0.6, (w - h) / (0.7 * Math.max(1, label.length)))));
  return { x: m, y: Math.max(0, (m - h) / 2), w, h, px, text: label, fill: CHAPTER_FILL, ink: CHAPTER_INK, font: PAGE_NO_FONT };
}
