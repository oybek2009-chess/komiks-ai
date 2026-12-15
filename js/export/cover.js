// The PDF cover page (Eksport: "Muqova sahifasi"): project title and the first panel picture.
import { PAGE } from '../core/layout.js';
import { frameRect, INK } from '../core/comicmath.js';
import { coverLayout, COVER_FONT } from '../core/exportopts.js';
import { contrastInk } from '../core/pagedeco.js';

export function drawCover(ctx, { title, bitmap, bg = '#ffffff', measure }) {
  const c = coverLayout(title, measure);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, PAGE.width, PAGE.height);
  const r = c.image;
  if (bitmap) {
    const s = frameRect(bitmap.width, bitmap.height, r.w, r.h);
    ctx.drawImage(bitmap, s.sx, s.sy, s.sw, s.sh, r.x, r.y, r.w, r.h);
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK;
    ctx.strokeRect(r.x, r.y, r.w, r.h);
  }
  ctx.fillStyle = contrastInk(bg);
  ctx.font = `${COVER_FONT.fontWeight} ${c.title.fontPx}px ${COVER_FONT.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  c.title.lines.forEach((line, i) => ctx.fillText(line, c.title.x, c.title.y + i * c.title.lh));
}
