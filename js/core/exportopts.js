// "Eksport" options as the values export.js uses: page image format, PDF image quality and
// margins, and the cover page layout. Pure (measure(text, px, font) -> width).
import { normalizeComicSettings } from './comicsettings.js';
import { PAGE } from './layout.js';
import { fitText } from './bubbles.js';
import { FONT_FAMILY } from './lettering.js';

// PNG (default) or JPEG for the single-page download.
export function pageImageType(comic) {
  const e = normalizeComicSettings(comic).export;
  return e.format === 'jpeg'
    ? { type: 'image/jpeg', ext: 'jpg', quality: e.jpegQuality / 100 }
    : { type: 'image/png', ext: 'png', quality: undefined };
}

// JPEG quality of the PDF's page images (92 = the original 0.92).
export const pdfJpegQuality = (comic) => normalizeComicSettings(comic).export.jpegQuality / 100;

// Where a comic page of `aspect` (height / width) goes on a pw x ph PDF page with `margin` mm:
// margin 0 fills the width from the top-left corner (the original export); otherwise the page
// is scaled to fit inside the margins and centred.
export function pdfPlacement(pw, ph, margin, aspect) {
  if (!(margin > 0)) return { x: 0, y: 0, w: pw, h: pw * aspect };
  const aw = pw - 2 * margin, ah = ph - 2 * margin;
  const w = Math.min(aw, ah / aspect), h = w * aspect;
  return { x: (pw - w) / 2, y: (ph - h) / 2, w, h };
}

export const COVER_FONT = { fontStyle: 'normal', fontWeight: 900, fontFamily: FONT_FAMILY };

// Cover page in page px: the first panel picture in the upper part, the title below it.
export function coverLayout(title, measure) {
  const m = Math.max(PAGE.margin, 48);
  const text = String(title ?? '').trim() || 'Komiks';
  const titleBox = { w: PAGE.width - 2 * m, h: PAGE.height * 0.2 };
  const fit = fitText(text, titleBox, (t, px) => measure(t, px, COVER_FONT), { max: Math.round(PAGE.width / 10), min: 40, lineHeight: 1.15 });
  const image = { x: m, y: m, w: PAGE.width - 2 * m, h: PAGE.height - 2 * m - titleBox.h - m };
  const lh = fit.fontPx * 1.15;
  const top = image.y + image.h + m + (titleBox.h - fit.lines.length * lh) / 2;
  return { image, title: { lines: fit.lines, fontPx: fit.fontPx, x: PAGE.width / 2, y: top + lh / 2, lh } };
}
