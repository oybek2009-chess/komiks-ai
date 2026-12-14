import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverImageId, projectInitial } from '../js/core/uihelpers.js';

test('coverImageId returns the first panel image across pages', () => {
  const project = { pages: [
    { panels: [{ imageId: null }, { imageId: 'b' }] },
    { panels: [{ imageId: 'c' }] },
  ] };
  assert.equal(coverImageId(project), 'b');
});

test('coverImageId is null without images or pages', () => {
  assert.equal(coverImageId({ pages: [{ panels: [{}] }] }), null);
  assert.equal(coverImageId({}), null);
  assert.equal(coverImageId(null), null);
});

test('projectInitial is the uppercased first letter, K when blank', () => {
  assert.equal(projectInitial('  oltin baliq'), 'O');
  assert.equal(projectInitial('ёлка'), 'Ё');
  assert.equal(projectInitial('😀 smile'), '😀');
  assert.equal(projectInitial('   '), 'K');
  assert.equal(projectInitial(undefined), 'K');
});
