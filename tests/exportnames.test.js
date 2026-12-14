import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slugify, pngName, pdfName, jsonName } from '../js/export/names.js';

test('slugify keeps Latin letters/digits, hyphenates the rest', () => {
  assert.equal(slugify('Mening Komiksim 2'), 'mening-komiksim-2');
  assert.equal(slugify("  O'g'il & Qiz!! "), 'o-g-il-qiz');
  assert.equal(slugify('--a--b--'), 'a-b');
});

test('slugify falls back to "komiks"', () => {
  assert.equal(slugify(''), 'komiks');
  assert.equal(slugify('Комикс'), 'komiks');
  assert.equal(slugify(undefined), 'komiks');
});

test('file name builders', () => {
  assert.equal(pngName('Test Loyiha', 0), 'test-loyiha-sahifa-1.png');
  assert.equal(pngName('', 2), 'komiks-sahifa-3.png');
  assert.equal(pdfName('A B'), 'a-b.pdf');
  assert.equal(jsonName('A B'), 'a-b.json');
});
