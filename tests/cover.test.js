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

import { upsertCharacter } from '../js/core/uihelpers.js';

test('upsertCharacter updates the stored character in place, keeping other fields', () => {
  const stored = { characters: [{ id: 'a', name: 'old', description: 'd', refImageId: 'img1', extra: 1 }, { id: 'b', name: 'B' }] };
  assert.equal(upsertCharacter(stored, { id: 'a', name: 'john', description: 'tall', refImageId: 'img1', visual: 'v', visualSource: 'tall' }), true);
  assert.deepEqual(stored.characters[0], { id: 'a', name: 'john', description: 'tall', refImageId: 'img1', extra: 1, visual: 'v', visualSource: 'tall' });
  assert.equal(stored.characters[1].name, 'B');
});

test('upsertCharacter appends a character the stored project does not have yet (copy)', () => {
  const stored = {};
  const c = { id: 'n', name: 'new', description: '', seed: 5, refImageId: null };
  upsertCharacter(stored, c);
  assert.deepEqual(stored.characters, [c]);
  assert.notEqual(stored.characters[0], c);
});

test('upsertCharacter keeps a stored image when the in-memory copy has none yet', () => {
  const stored = { characters: [{ id: 'a', name: 'x', refImageId: 'img9' }] };
  upsertCharacter(stored, { id: 'a', name: 'y', refImageId: null });
  assert.equal(stored.characters[0].refImageId, 'img9');
});
