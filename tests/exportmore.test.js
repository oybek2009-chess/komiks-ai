import test from 'node:test';
import assert from 'node:assert/strict';
import { spreadPairs, pdfSheets, pdfPageSize, panelCrop, panelFileName } from '../js/core/pdfsheets.js';

test('PDF page size in mm from the preset format', () => {
  assert.deepEqual(pdfPageSize({ format: 'a4', orientation: 'portrait' }), [210, 297]);
  assert.deepEqual(pdfPageSize({ format: 'a4', orientation: 'landscape' }), [297, 210]);
  assert.deepEqual(pdfPageSize({ format: [168.3, 260.4], orientation: 'portrait' }), [168.3, 260.4]);
});

test('spread pairs: the first item alone on the right, then two by two, an odd last alone', () => {
  assert.deepEqual(spreadPairs(0), []);
  assert.deepEqual(spreadPairs(1), [[null, 0]]);
  assert.deepEqual(spreadPairs(4), [[null, 0], [1, 2], [3, null]]);
  assert.deepEqual(spreadPairs(5), [[null, 0], [1, 2], [3, 4]]);
});

const A4 = { format: 'a4', orientation: 'portrait' };
const ASPECT = 2263 / 1600;

test('bleed 0, no spread: null (the original export path is used)', () => {
  assert.equal(pdfSheets({ pdf: A4, bleed: 0, spread: false, margin: 0, aspect: ASPECT, items: 3 }), null);
});

test('bleed grows the sheet on every side; the page sits inside the trim box', () => {
  for (const b of [3, 5]) {
    const s = pdfSheets({ pdf: A4, bleed: b, spread: false, margin: 0, aspect: ASPECT, items: 2 });
    assert.deepEqual(s.format, [210 + 2 * b, 297 + 2 * b]);
    assert.equal(s.orientation, 'portrait');
    assert.equal(s.sheets.length, 2);
    const slot = s.sheets[1].slots[0];
    assert.equal(slot.item, 1);
    assert.equal(slot.x, b);
    assert.equal(slot.y, b);
    assert.equal(slot.w, 210);
    assert.ok(Math.abs(slot.h - 210 * ASPECT) < 1e-9);
    // the background fill covers the whole bleed area
    assert.deepEqual(s.sheets[1].fill, [{ x: 0, y: 0, w: 210 + 2 * b, h: 297 + 2 * b }]);
  }
});

test('two-page spread: a double-width sheet with the pages paired', () => {
  const s = pdfSheets({ pdf: A4, bleed: 3, spread: true, margin: 0, aspect: ASPECT, items: 4 });
  assert.deepEqual(s.format, [420 + 6, 297 + 6]);
  assert.equal(s.orientation, 'landscape');
  assert.deepEqual(s.sheets.map((sh) => sh.slots.map((x) => x.item)), [[0], [1, 2], [3]]);
  const [first, pair] = [s.sheets[0].slots[0], s.sheets[1].slots];
  assert.equal(first.x, 3 + 210, 'page 1 sits on the right half');
  assert.equal(pair[0].x, 3);
  assert.equal(pair[1].x, 3 + 210);
  const plain = pdfSheets({ pdf: A4, bleed: 0, spread: true, margin: 10, aspect: ASPECT, items: 2 });
  assert.deepEqual(plain.format, [420, 297]);
  assert.ok(plain.sheets[1].slots[0].x >= 10, 'the margin applies inside each half');
});

test('panel crop: the panel box in canvas pixels, clamped to the page', () => {
  assert.deepEqual(panelCrop({ x: 48, y: 48, w: 740.4, h: 1000 }, 2, 1600, 2263), { sx: 96, sy: 96, sw: 1481, sh: 2000 });
  assert.deepEqual(panelCrop({ x: -10, y: 2200, w: 100, h: 200 }, 1, 1600, 2263), { sx: 0, sy: 2200, sw: 90, sh: 63 });
  assert.equal(panelFileName('{nom}', 'Bola', 3, 2, 'png', new Date(2026, 11, 15)), 'bola-sahifa-3-kadr-2.png');
});

test('panel place skips the empty pages, like the export', async () => {
  const { panelPlace } = await import('../js/core/pdfsheets.js');
  const project = { pages: [{ panels: [{ id: 'a' }] }, { panels: [] }, { panels: [{ id: 'b' }, { id: 'c' }] }] };
  assert.deepEqual(panelPlace(project, 'c'), { page: 1, panel: 1 });
  assert.equal(panelPlace(project, 'x'), null);
});
