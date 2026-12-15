import { PAGE, pageSlots, pageBackground } from '../core/layout.js';
import {
  FONT_FAMILY, BUBBLE_FONT_WEIGHT, INK, STROKE, DEFAULT_BUBBLE_STYLE, frameRect, bubbleLayout, connectorLayout, linkedPairs,
  sfxLayout, normalizeSfxList, letterStyle, connectorStroke, SHADOW_FILL,
} from '../core/comicmath.js';
import { fitPageOverlays } from '../core/panelfit.js';
import { LOOK_EXTRA_DEFAULTS } from '../core/comicextra.js';
import { borderStrokes, sfxAllowance, chapterStrip } from '../core/pagedeco.js';
import { drawTexture, drawShadows, strokeBorder, drawPageNumber, drawGuides, drawChapterStrip } from './decocanvas.js';
import { pageChapter } from '../core/chapters.js';

export const PANEL_FILL = '#e4e1d6';
export const BORDER = 6;
export const INSET_OUTLINE = 12; // dark outline under a 6px white ring (3px white each side of the edge)
export const INSET_RING = 6;
// Drawing options from "Komiks ko'rinishi" (comicsettings.js comicLook); these defaults draw the
// original page exactly.
export const DEFAULT_LOOK = Object.freeze({
  bg: '#ffffff', border: BORDER, borderColor: INK, panelRadius: 0, sfx: true, sfxScale: 1, sfxRotate: true, sfxPalette: 'classic',
  bubble: DEFAULT_BUBBLE_STYLE,
  ...LOOK_EXTRA_DEFAULTS,
});

let measureCtx = null;

// Shared by the DOM bubbles and the canvas renderer so wrapping is identical.
// font: { fontStyle, fontWeight, fontFamily } (defaults to the bold bubble font).
export function measureText(text, px, font) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  const f = font ?? { fontStyle: 'normal', fontWeight: BUBBLE_FONT_WEIGHT, fontFamily: FONT_FAMILY };
  measureCtx.font = `${f.fontStyle === 'italic' ? 'italic ' : ''}${f.fontWeight} ${px}px ${f.fontFamily}`;
  return measureCtx.measureText(text).width;
}

function pathShape(ctx, s) {
  ctx.beginPath();
  if (s.type === 'rect') {
    if (s.r > 0 && ctx.roundRect) ctx.roundRect(s.x, s.y, s.w, s.h, s.r); else ctx.rect(s.x, s.y, s.w, s.h);
  } else if (s.type === 'ellipse') {
    ctx.ellipse(s.cx, s.cy, s.rx, s.ry, 0, 0, Math.PI * 2);
  } else if (s.type === 'circle') {
    ctx.arc(s.cx, s.cy, s.r, 0, Math.PI * 2);
  } else {
    s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  }
}

function polyPath(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

export function drawBubble(ctx, b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  if (b.rot) {
    // a turned caption: rotated around its box centre (the screen's CSS rotate does the same)
    ctx.translate(b.w / 2, b.h / 2);
    ctx.rotate((b.rot * Math.PI) / 180);
    ctx.translate(-b.w / 2, -b.h / 2);
  }
  ctx.beginPath();
  ctx.rect(0, 0, b.w + (b.shadow ?? 0), b.h + (b.shadow ?? 0));
  ctx.clip();
  ctx.lineJoin = 'round';
  if (b.shadow) {
    // bubble drop shadow: the outline's shapes moved down-right, under the bubble
    ctx.save();
    ctx.translate(b.shadow, b.shadow);
    ctx.fillStyle = SHADOW_FILL;
    for (const s of b.shapes) if (s.stroke || s.type !== 'poly') { pathShape(ctx, s); ctx.fill(); }
    ctx.restore();
  }
  ctx.strokeStyle = b.borderInk ?? b.ink ?? INK;
  for (const s of b.shapes) {
    pathShape(ctx, s);
    ctx.fillStyle = s.fill;
    ctx.fill();
    if (s.stroke) { ctx.lineWidth = s.lw ?? STROKE; ctx.stroke(); }
  }
  ctx.fillStyle = b.ink ?? INK;
  ctx.font = `${b.fontStyle === 'italic' ? 'italic ' : ''}${b.fontWeight ?? BUBBLE_FONT_WEIGHT} ${b.fontPx}px ${b.fontFamily ?? FONT_FAMILY}`;
  ctx.textAlign = b.align === 'left' ? 'left' : 'center';
  ctx.textBaseline = 'middle';
  if (b.halo) {
    // caption without a box: the words outlined in the caption colour
    ctx.lineWidth = b.halo.width;
    ctx.strokeStyle = b.halo.color;
    for (const l of b.lines) ctx.strokeText(l.text, l.x, l.y);
  }
  for (const l of b.lines) ctx.fillText(l.text, l.x, l.y);
  ctx.restore();
}

export function drawConnector(ctx, c, style = DEFAULT_BUBBLE_STYLE) {
  polyPath(ctx, c.points);
  ctx.fillStyle = style.fill;
  ctx.fill();
  ctx.lineWidth = connectorStroke(style) ?? STROKE;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = style.ink;
  ctx.stroke();
}

export function drawSfx(ctx, l, scale = 1) {
  ctx.save();
  ctx.translate(l.cx, l.cy);
  if (scale !== 1) ctx.scale(scale, scale); // SFX size setting: the word grows around its centre
  ctx.rotate((l.rot * Math.PI) / 180);
  ctx.transform(1, 0, Math.tan((l.skew * Math.PI) / 180), 1, 0, 0);
  ctx.font = `${l.weight} ${l.fontPx}px ${l.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (l.depth) {
    // SFX 3D depth: a solid copy behind the word, offset down-right
    ctx.lineWidth = l.lineWidth;
    ctx.strokeStyle = l.outline;
    ctx.fillStyle = l.outline;
    ctx.strokeText(l.text, l.depth, l.depth);
    ctx.fillText(l.text, l.depth, l.depth);
  }
  ctx.lineWidth = l.lineWidth;
  ctx.strokeStyle = l.outline;
  ctx.strokeText(l.text, 0, 0);
  ctx.fillStyle = l.fill;
  ctx.fillText(l.text, 0, 0);
  ctx.restore();
}

// Connectors and bubbles of a panel, in panel pixels (ctx already translated to the box).
function drawDialogue(ctx, panel, box, measure, upper, style) {
  for (const [a, b] of linkedPairs(panel.dialogue)) drawConnector(ctx, connectorLayout(a, b, box.w, box.h), style);
  for (const d of panel.dialogue ?? []) drawBubble(ctx, bubbleLayout(d, box.w, box.h, measure, { upper, style }));
}

// SFX layout options from the look (rotation, palette, outline, font, 3D depth).
export const sfxOptions = (look) => ({ rotate: look.sfxRotate, palette: look.sfxPalette, outline: look.sfxOutline, font: look.sfxFont, depth: look.sfxDepth });

function drawSfxList(ctx, panel, box, measure, look, allow = Infinity) {
  const list = look.sfx ? normalizeSfxList(panel.sfx).slice(0, allow) : [];
  if (!list.length) return;
  ctx.save();
  ctx.translate(box.x, box.y);
  for (const s of list) drawSfx(ctx, sfxLayout(s, box.w, box.h, measure, sfxOptions(look)), look.sfxScale);
  ctx.restore();
}

// The panel's saved frame (or its auto frame) picks the source rect, exactly like the screen.
function drawImage(ctx, bmp, r, panel) {
  if (bmp) {
    const c = frameRect(bmp.width, bmp.height, r.w, r.h, panel?.frame, panel?.shot);
    ctx.drawImage(bmp, c.sx, c.sy, c.sw, c.sh, r.x, r.y, r.w, r.h);
  } else {
    ctx.fillStyle = PANEL_FILL;
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
}

// Draws a page onto ctx in page pixels. Source of truth for screen parity and export.
// bitmaps: Map imageId -> drawable with width/height; measure(text, px, font) -> width.
// pageNo: the page's number (drawn when look.pageNo is set); guides: the screen-only safe area.
export function drawPage(ctx, page, { bitmaps = new Map(), measure = measureText, upper = false, look = DEFAULT_LOOK, pageNo = 1, guides = false } = {}) {
  look = { ...DEFAULT_LOOK, ...look };
  const bg = pageBackground(page, look.bg);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, PAGE.width, PAGE.height);
  if (look.texture !== 'none') drawTexture(ctx, look.texture, bg);
  const slots = pageSlots(page.template);
  const order = slots.map((s, i) => i).filter((i) => i < page.panels.length).sort((a, b) => slots[a].z - slots[b].z);
  if (look.shadow > 0) drawShadows(ctx, order.map((i) => slots[i]), look.shadow);
  const style = letterStyle(look);
  // lettering fitted to each panel's polygon exactly like the comic screen (panelfit.js)
  const fitted = fitPageOverlays(page.panels.slice(0, slots.length), slots, measure, { upper, style });
  const allow = sfxAllowance(page.panels.map((p) => normalizeSfxList(p.sfx).length), look.sfxMax);
  const styled = look.borderStyle !== 'solid';
  for (const i of order) {
    const panel = { ...page.panels[i], ...fitted[i] };
    const s = slots[i];
    const r = s.box;
    const bmp = panel.imageId ? bitmaps.get(panel.imageId) ?? null : null;
    if (s.rect) {
      // Legacy rect panels: unchanged drawing order (bubbles inside the clip, border on top).
      // A corner radius (KADR setting) rounds the clip and the border; 0 keeps the plain rect.
      const round = look.panelRadius > 0 && ctx.roundRect;
      ctx.save();
      ctx.beginPath();
      if (round) ctx.roundRect(r.x, r.y, r.w, r.h, look.panelRadius); else ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
      drawImage(ctx, bmp, r, panel);
      ctx.translate(r.x, r.y);
      drawDialogue(ctx, panel, r, measure, upper, style);
      ctx.restore();
      if (styled) strokeBorder(ctx, borderStrokes(s, look, i, bg));
      else if (look.border > 0) {
        ctx.lineWidth = look.border;
        ctx.strokeStyle = look.borderColor;
        if (round) {
          ctx.beginPath();
          ctx.roundRect(r.x, r.y, r.w, r.h, look.panelRadius);
          ctx.stroke();
        } else ctx.strokeRect(r.x, r.y, r.w, r.h);
      }
      drawSfxList(ctx, panel, r, measure, look, allow[i]);
      continue;
    }
    ctx.save();
    polyPath(ctx, s.pts);
    ctx.clip();
    drawImage(ctx, bmp, r, panel); // frameless panels: a clean borderless polygon clip, no fade
    ctx.restore();
    if (styled) strokeBorder(ctx, borderStrokes(s, look, i, bg));
    else if (!s.frameless && look.border > 0) {
      ctx.lineJoin = 'miter';
      if (s.inset) {
        // the inset's white ring over a dark outline, both in proportion to the border width
        polyPath(ctx, s.pts);
        ctx.lineWidth = (INSET_OUTLINE * look.border) / BORDER;
        ctx.strokeStyle = look.borderColor;
        ctx.stroke();
        ctx.lineWidth = (INSET_RING * look.border) / BORDER;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      } else {
        polyPath(ctx, s.pts);
        ctx.lineWidth = look.border;
        ctx.strokeStyle = look.borderColor;
        ctx.stroke();
      }
    }
    ctx.save();
    ctx.translate(r.x, r.y);
    drawDialogue(ctx, panel, r, measure, upper, style);
    ctx.restore();
    drawSfxList(ctx, panel, r, measure, look, allow[i]);
  }
  if (look.pageNo) drawPageNumber(ctx, pageNo, look.pageNo, bg);
  const chapter = look.chapters ? pageChapter(page) : null;
  if (chapter) drawChapterStrip(ctx, chapterStrip(chapter));
  if (guides && look.safeArea) drawGuides(ctx);
}

async function loadBitmap(getImage, id) {
  if (!id) return null;
  try {
    const blob = await getImage(id);
    return blob ? await createImageBitmap(blob) : null;
  } catch { return null; }
}

// Renders a page to a new canvas (screen thumbnails and export).
export async function renderPage(page, project, { getImage, scale = 1, upper = false, look = DEFAULT_LOOK, pageNo = 1 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(PAGE.width * scale);
  canvas.height = Math.round(PAGE.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const bitmaps = new Map();
  for (const panel of page.panels) {
    if (panel.imageId && !bitmaps.has(panel.imageId)) {
      const bmp = await loadBitmap(getImage, panel.imageId);
      if (bmp) bitmaps.set(panel.imageId, bmp);
    }
  }
  drawPage(ctx, page, { bitmaps, measure: measureText, upper, look, pageNo });
  for (const bmp of bitmaps.values()) bmp.close?.();
  return canvas;
}
