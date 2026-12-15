// Canvas drawing of the page decoration (pagedeco.js): texture, panel shadows, styled borders,
// page number and the safe-area guide. Used by render.js; the comic screen draws the same
// geometry as SVG.
import { PAGE } from '../core/layout.js';
import {
  textureDots, TEXTURE_ALPHA, contrastInk, shadowPolys, SHADOW_COLOR, pageNumberSpot, PAGE_NO_FONT,
} from '../core/pagedeco.js';

function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

export function drawTexture(ctx, kind, bg) {
  const dots = textureDots(kind, PAGE.width, PAGE.height);
  if (!dots.length) return;
  ctx.save();
  ctx.globalAlpha = TEXTURE_ALPHA[kind];
  ctx.fillStyle = contrastInk(bg);
  ctx.beginPath();
  for (const [x, y, r] of dots) { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }
  ctx.fill();
  ctx.restore();
}

export function drawShadows(ctx, slots, offset) {
  const list = shadowPolys(slots, offset);
  if (!list.length) return;
  ctx.fillStyle = SHADOW_COLOR;
  for (const pts of list) { poly(ctx, pts); ctx.fill(); }
}

// strokes from pagedeco.borderStrokes()
export function strokeBorder(ctx, strokes) {
  for (const s of strokes) {
    ctx.beginPath();
    if (s.rect) ctx.roundRect(s.rect.x, s.rect.y, s.rect.w, s.rect.h, s.r);
    else poly(ctx, s.pts);
    ctx.lineJoin = 'miter';
    ctx.lineWidth = s.width;
    ctx.strokeStyle = s.color;
    ctx.stroke();
  }
}

export function drawPageNumber(ctx, n, pageNo, bg) {
  const spot = pageNumberSpot(n, pageNo);
  ctx.save();
  ctx.fillStyle = contrastInk(bg);
  ctx.font = `700 ${spot.px}px ${PAGE_NO_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(spot.text, spot.x, spot.y);
  ctx.restore();
}

// Screen-only guide (settings preview): the margin box panels stay inside.
export function drawGuides(ctx) {
  const m = PAGE.margin;
  ctx.save();
  ctx.setLineDash?.([36, 24]);
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#ff2d6f';
  ctx.strokeRect(m, m, PAGE.width - 2 * m, PAGE.height - 2 * m);
  ctx.restore();
}

// strip from pagedeco.chapterStrip()
export function drawChapterStrip(ctx, s) {
  ctx.save();
  ctx.fillStyle = s.fill;
  ctx.fillRect(s.x, s.y, s.w, s.h);
  ctx.fillStyle = s.ink;
  ctx.font = `800 ${s.px}px ${s.font}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(s.text, s.x + s.w / 2, s.y + s.h / 2);
  ctx.restore();
}
