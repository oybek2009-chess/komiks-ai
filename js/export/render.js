import { PAGE, panelRects } from '../core/layout.js';
import { FONT_FAMILY, BUBBLE_FONT_WEIGHT, INK, STROKE, coverRect, bubbleLayout } from '../core/comicmath.js';

let measureCtx = null;

// Shared by the DOM bubbles and the canvas renderer so wrapping is identical.
export function measureText(text, px) {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d');
  measureCtx.font = `${BUBBLE_FONT_WEIGHT} ${px}px ${FONT_FAMILY}`;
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

export function drawBubble(ctx, b) {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.beginPath();
  ctx.rect(0, 0, b.w, b.h);
  ctx.clip();
  ctx.lineWidth = STROKE;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  for (const s of b.shapes) {
    pathShape(ctx, s);
    ctx.fillStyle = s.fill;
    ctx.fill();
    if (s.stroke) ctx.stroke();
  }
  ctx.fillStyle = INK;
  ctx.font = `${BUBBLE_FONT_WEIGHT} ${b.fontPx}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const l of b.lines) ctx.fillText(l.text, l.x, l.y);
  ctx.restore();
}

async function loadBitmap(getImage, id) {
  if (!id) return null;
  try {
    const blob = await getImage(id);
    return blob ? await createImageBitmap(blob) : null;
  } catch { return null; }
}

// Source of truth for how a page looks; used by screen thumbnails and export.
export async function renderPage(page, project, { getImage, scale = 1 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(PAGE.width * scale);
  canvas.height = Math.round(PAGE.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, PAGE.width, PAGE.height);
  const rects = panelRects(page.template);
  for (let i = 0; i < Math.min(rects.length, page.panels.length); i++) {
    const panel = page.panels[i];
    const r = rects[i];
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    const bmp = await loadBitmap(getImage, panel.imageId);
    if (bmp) {
      const c = coverRect(bmp.width, bmp.height, r.w, r.h);
      ctx.drawImage(bmp, c.sx, c.sy, c.sw, c.sh, r.x, r.y, r.w, r.h);
      bmp.close?.();
    } else {
      ctx.fillStyle = '#e4e1d6';
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    ctx.translate(r.x, r.y);
    for (const d of panel.dialogue ?? []) drawBubble(ctx, bubbleLayout(d, r.w, r.h, measureText));
    ctx.restore();
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
  }
  return canvas;
}
