import test from 'node:test';
import assert from 'node:assert/strict';
import { needsDrawing } from '../js/core/uihelpers.js';

test('needsDrawing: script written, no images yet', () => {
  assert.equal(needsDrawing({ script: 'story', pages: [] }), true);
  assert.equal(needsDrawing({ script: 'story', pages: [{ panels: [{ imageId: null }] }] }), true);
});
test('needsDrawing: false without a script or once an image exists', () => {
  assert.equal(needsDrawing({ script: '  ', pages: [] }), false);
  assert.equal(needsDrawing({ pages: [] }), false);
  assert.equal(needsDrawing(null), false);
  assert.equal(needsDrawing({ script: 's', pages: [{ panels: [{ imageId: 'i' }] }] }), false);
});

import { reviewState } from '../js/core/uihelpers.js';

const pg = (...imgs) => ({ panels: imgs.map((imageId) => ({ imageId })) });
test('reviewState: none / review / drawing / done', () => {
  assert.equal(reviewState({ pages: [] }), 'none');
  assert.equal(reviewState(null), 'none');
  assert.equal(reviewState({ reviewBeforeImages: true, pages: [pg(null, null)] }), 'review');
  assert.equal(reviewState({ reviewBeforeImages: false, pages: [pg(null, null)] }), 'drawing');
  assert.equal(reviewState({ reviewBeforeImages: true, pages: [pg('a', null)] }), 'drawing');
  assert.equal(reviewState({ reviewBeforeImages: true, pages: [pg('a'), pg('b')] }), 'done');
});
