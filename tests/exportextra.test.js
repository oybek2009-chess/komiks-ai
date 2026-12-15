import test from 'node:test';
import assert from 'node:assert/strict';
import { COMIC_DEFAULTS, normalizeComicSettings } from '../js/core/comicsettings.js';
import { pageImageType, pdfPlacement, coverLayout, pdfJpegQuality } from '../js/core/exportopts.js';
import { drawCover } from '../js/export/cover.js';
import { PAGE } from '../js/core/layout.js';

const measure = (t, px) => t.length * px * 0.55;

test('page image: PNG by default; JPEG with its quality', () => {
  assert.deepEqual(pageImageType(COMIC_DEFAULTS), { type: 'image/png', ext: 'png', quality: undefined });
  assert.deepEqual(pageImageType(normalizeComicSettings({ export: { format: 'jpeg', jpegQuality: 75 } })), { type: 'image/jpeg', ext: 'jpg', quality: 0.75 });
  assert.equal(pdfJpegQuality(COMIC_DEFAULTS), 0.92); // the PDF's original JPEG quality
  assert.equal(pdfJpegQuality(normalizeComicSettings({ export: { jpegQuality: 60 } })), 0.6);
});

test('PDF placement: margin 0 is the original full-width page; a margin centres the page inside it', () => {
  const aspect = 2263 / 1600;
  assert.deepEqual(pdfPlacement(210, 297, 0, aspect), { x: 0, y: 0, w: 210, h: 210 * aspect });
  const m = pdfPlacement(210, 297, 10, aspect);
  assert.ok(m.x >= 10 && m.y >= 10);
  assert.ok(m.x + m.w <= 200 + 1e-9 && m.y + m.h <= 287 + 1e-9);
  assert.ok(Math.abs(m.h / m.w - aspect) < 1e-9);
  // a wide page is limited by the height
  const wide = pdfPlacement(297, 210, 20, 1600 / 2263);
  assert.ok(wide.h <= 170 + 1e-9 && Math.abs(wide.x - (297 - wide.w) / 2) < 1e-9);
});

test('cover page: the first picture above the project title, both inside the page', () => {
  const c = coverLayout('Oltin baliq va dengiz', measure);
  assert.ok(c.image.y >= PAGE.margin && c.image.x >= PAGE.margin);
  assert.ok(c.title.y > c.image.y + c.image.h);
  assert.ok(c.title.lines.length >= 1 && c.title.fontPx >= 40);
  assert.ok(c.title.y < PAGE.height);
  assert.equal(coverLayout('', measure).title.lines.join(''), 'Komiks');
});

test('drawCover paints the background, the cropped picture and the title', () => {
  const calls = [];
  const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => calls.push([k, ...a])), set: (t, k, v) => { t[k] = v; calls.push(['set:' + k, v]); return true; } });
  drawCover(ctx, { title: 'Mushuk', bitmap: { width: 1000, height: 500 }, bg: '#f6efdc', measure });
  assert.ok(calls.some((c) => c[0] === 'set:fillStyle' && c[1] === '#f6efdc'));
  assert.ok(calls.some((c) => c[0] === 'drawImage'));
  assert.ok(calls.some((c) => c[0] === 'fillText' && c[1] === 'Mushuk'));
  const none = [];
  const ctx2 = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => none.push([k, ...a])), set: (t, k, v) => { t[k] = v; return true; } });
  drawCover(ctx2, { title: 'X', bitmap: null, bg: '#ffffff', measure });
  assert.ok(!none.some((c) => c[0] === 'drawImage'));
});
