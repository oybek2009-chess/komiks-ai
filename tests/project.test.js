import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, serializeProject, parseProjectFile } from '../js/core/project.js';

const BAD = "Fayl noto'g'ri formatda";

test('createProject defaults', () => {
  const p = createProject('Test');
  assert.equal(p.pages.length, 1);
  assert.equal(p.defaultTemplate, 4);
  assert.equal(p.language, 'uz');
});

test('round-trip keeps data and assigns new id', () => {
  const p = createProject('Test');
  p.characters.push({ id: 'c1', name: 'Ali', description: 'd', refImageId: null, seed: 5 });
  const imgs = new Map([['i1', 'data:image/png;base64,AAA']]);
  const r = parseProjectFile(serializeProject(p, imgs));
  assert.equal(r.project.name, 'Test');
  assert.deepEqual(r.project.characters, p.characters);
  assert.equal(r.images.get('i1'), 'data:image/png;base64,AAA');
  assert.notEqual(r.project.id, p.id);
});

for (const bad of ['{', '{"format":"other"}', '[]']) {
  test(`parseProjectFile rejects ${bad}`, () => {
    assert.throws(() => parseProjectFile(bad), { message: BAD });
  });
}
