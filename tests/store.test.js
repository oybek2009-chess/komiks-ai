import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSettings, normalizeOrder } from '../js/store/settings.js';
import { projectImageIds, orphanedImageIds, remapImageIds, sweepableImageIds, imageRecord, recordBlob, recordCreatedAt } from '../js/store/imagerefs.js';
import { DEFAULTS } from '../js/core/defaults.js';

test('mergeSettings: empty/corrupt input gives defaults', () => {
  for (const bad of [null, undefined, 'x', [], 5]) {
    const s = mergeSettings(bad);
    assert.deepEqual(s.order, DEFAULTS.order);
    assert.deepEqual(s.models, DEFAULTS.models);
    assert.deepEqual(s.keys, { gemini: '', openai: '', pollinations: '' });
    assert.equal(s.language, 'uz');
    assert.equal(s.askBeforePaid, true);
  }
});

test('mergeSettings: partial values override defaults, rest kept', () => {
  const s = mergeSettings({ keys: { openai: 'k' }, models: { gemini: { text: 'm1' } }, askBeforePaid: false, language: 'en' });
  assert.equal(s.keys.openai, 'k');
  assert.equal(s.keys.gemini, '');
  assert.equal(s.models.gemini.text, 'm1');
  assert.equal(s.models.gemini.image, DEFAULTS.models.gemini.image);
  assert.equal(s.askBeforePaid, false);
  assert.equal(s.language, 'en');
});

test('mergeSettings: blank model name falls back to default', () => {
  assert.equal(mergeSettings({ models: { openai: { image: '  ' } } }).models.openai.image, DEFAULTS.models.openai.image);
});

test('normalizeOrder: pollinations forced last, dupes/unknown dropped, missing added', () => {
  assert.deepEqual(normalizeOrder(['pollinations', 'openai', 'gemini']), ['server', 'openai', 'gemini', 'pollinationsFree', 'horde', 'pollinations']);
  assert.deepEqual(normalizeOrder(['gemini', 'server', 'openai']), ['gemini', 'server', 'openai', 'pollinationsFree', 'horde', 'pollinations']);
  assert.deepEqual(normalizeOrder(['openai', 'openai', 'bogus']), ['server', 'openai', 'gemini', 'pollinationsFree', 'horde', 'pollinations']);
  assert.deepEqual(normalizeOrder('nope'), DEFAULTS.order);
});

const proj = (panelIds, refIds) => ({
  pages: [{ panels: panelIds.map((imageId) => ({ imageId })) }, { panels: [{}] }],
  characters: refIds.map((refImageId) => ({ refImageId })),
});

test('projectImageIds collects panel and character ref ids', () => {
  assert.deepEqual([...projectImageIds(proj(['a', 'b'], ['c']))].sort(), ['a', 'b', 'c']);
  assert.equal(projectImageIds({}).size, 0);
});

test('orphanedImageIds keeps images shared with other projects', () => {
  const p = proj(['a', 'b'], ['c']);
  const other = proj(['b'], []);
  assert.deepEqual(orphanedImageIds(p, [other]).sort(), ['a', 'c']);
  assert.deepEqual(orphanedImageIds(p, []).sort(), ['a', 'b', 'c']);
});

test('mergeSettings: proxyUrl defaults, is trimmed, and an empty string follows the default', () => {
  assert.equal(mergeSettings({}).proxyUrl, DEFAULTS.proxyUrl);
  assert.equal(mergeSettings({ proxyUrl: '  https://p.example  ' }).proxyUrl, 'https://p.example');
  assert.equal(mergeSettings({ proxyUrl: '' }).proxyUrl, DEFAULTS.proxyUrl);
  assert.equal(mergeSettings({ proxyUrl: 5 }).proxyUrl, DEFAULTS.proxyUrl);
});

test('mergeSettings: comic uppercase lettering defaults off', () => {
  assert.equal(mergeSettings({}).comicCaps, false);
  assert.equal(mergeSettings({ comicCaps: true }).comicCaps, true);
  assert.equal(mergeSettings({ comicCaps: 'yes' }).comicCaps, false);
});

test('remapImageIds gives every imported image a fresh id and rewrites panel and character refs', () => {
  const project = {
    pages: [{ panels: [{ imageId: 'a', status: 'done' }, { imageId: 'b', status: 'done' }, {}] }],
    characters: [{ refImageId: 'c' }, { refImageId: null }],
  };
  const images = new Map([['a', 'A'], ['b', 'B'], ['c', 'C']]);
  let n = 0;
  const out = remapImageIds(project, images, () => `new${++n}`);
  const map = Object.fromEntries(out.images);
  const [p1, p2, p3] = out.project.pages[0].panels;
  assert.equal(map[p1.imageId], 'A');
  assert.equal(map[p2.imageId], 'B');
  assert.equal(map[out.project.characters[0].refImageId], 'C');
  assert.equal(out.images.size, 3);
  for (const id of out.images.keys()) assert.match(id, /^new\d$/);
  assert.equal(p3.imageId, undefined);
  assert.equal(out.project.characters[1].refImageId, null);
  assert.equal(project.pages[0].panels[0].imageId, 'a'); // input left untouched
});

test('remapImageIds: one source image used twice keeps one new id; dangling refs are cleared', () => {
  const project = {
    pages: [{ panels: [{ imageId: 'a', status: 'done' }, { imageId: 'gone', status: 'done' }] }],
    characters: [{ refImageId: 'a' }, { refImageId: 'gone2' }],
  };
  const out = remapImageIds(project, new Map([['a', 'A']]), () => 'x1');
  const [p1, p2] = out.project.pages[0].panels;
  assert.equal(p1.imageId, 'x1');
  assert.equal(out.project.characters[0].refImageId, 'x1');
  assert.equal(p2.imageId, null);
  assert.equal(p2.status, 'empty'); // so "missing" mode redraws it
  assert.equal(out.project.characters[1].refImageId, null);
});

test('sweepableImageIds: unreferenced and older than the grace period only', () => {
  const now = 100_000;
  const projects = [proj(['a'], ['c']), proj(['b'], [])];
  const entries = [
    { id: 'a', createdAt: 0 },          // referenced
    { id: 'b', createdAt: undefined },  // referenced (legacy)
    { id: 'c', createdAt: now },        // referenced
    { id: 'old', createdAt: now - 31_000 },
    { id: 'legacy', createdAt: undefined }, // no timestamp counts as old
    { id: 'fresh', createdAt: now - 5_000 },
  ];
  assert.deepEqual(sweepableImageIds(entries, projects, { now, graceMs: 30_000 }).sort(), ['legacy', 'old']);
  assert.deepEqual(sweepableImageIds(entries, [], { now, graceMs: 30_000 }).sort(), ['a', 'b', 'legacy', 'old']);
});

test('image records carry createdAt; legacy bare blobs still read', () => {
  const blob = new Blob(['x']);
  const rec = imageRecord(blob, 42);
  assert.equal(recordBlob(rec), blob);
  assert.equal(recordCreatedAt(rec), 42);
  assert.equal(recordBlob(blob), blob);
  assert.equal(recordCreatedAt(blob), undefined);
  assert.equal(recordBlob(undefined), null);
});
