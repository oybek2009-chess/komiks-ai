import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageMimeFor, bytesToDataUrl } from '../js/export/imagedata.js';
import { createProject, serializeProject, parseProjectFile } from '../js/core/project.js';

const u = (...a) => Uint8Array.from(a);
test('keeps a valid declared image type', () => {
  assert.equal(imageMimeFor(u(1, 2), 'image/jpeg'), 'image/jpeg');
});
test('sniffs magic bytes when type is empty or not an image', () => {
  assert.equal(imageMimeFor(u(0x89, 0x50, 0x4e, 0x47, 0), ''), 'image/png');
  assert.equal(imageMimeFor(u(0xff, 0xd8, 0xff), 'application/octet-stream'), 'image/jpeg');
  assert.equal(imageMimeFor(u(0x47, 0x49, 0x46, 0x38), ''), 'image/gif');
  assert.equal(imageMimeFor(u(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50), ''), 'image/webp');
});
test('falls back to image/png', () => {
  assert.equal(imageMimeFor(u(9, 9, 9), undefined), 'image/png');
});
test('export data URLs round-trip through parseProjectFile', () => {
  const p = createProject('T');
  const images = new Map([['a', bytesToDataUrl(u(0xff, 0xd8, 1, 2, 3), '')], ['b', bytesToDataUrl(u(7, 7), 'application/octet-stream')]]);
  const { images: back } = parseProjectFile(serializeProject(p, images));
  assert.equal(back.size, 2);
  assert.match(back.get('a'), /^data:image\/jpeg;base64,/);
});
