import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeSettings, normalizeOrder } from '../js/store/settings.js';
import { projectImageIds, orphanedImageIds } from '../js/store/imagerefs.js';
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
  assert.deepEqual(normalizeOrder(['pollinations', 'openai', 'gemini']), ['server', 'openai', 'gemini', 'pollinations']);
  assert.deepEqual(normalizeOrder(['gemini', 'server', 'openai']), ['gemini', 'server', 'openai', 'pollinations']);
  assert.deepEqual(normalizeOrder(['openai', 'openai', 'bogus']), ['server', 'openai', 'gemini', 'pollinations']);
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
