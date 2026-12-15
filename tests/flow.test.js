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
