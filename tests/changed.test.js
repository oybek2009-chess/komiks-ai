import test from 'node:test';
import assert from 'node:assert/strict';
import { same, pathGet, sectionChanged, rowChanged } from '../js/core/changed.js';
import { COMIC_DEFAULTS, normalizeComicSettings } from '../js/core/comicsettings.js';
import { mergeSettings, topChanged } from '../js/store/settings.js';

test('same / pathGet', () => {
  assert.equal(same({ a: [1, 2] }, { a: [1, 2] }), true);
  assert.equal(same({ a: 1 }, { a: 2 }), false);
  assert.equal(pathGet({ gen: { imageRoute: 'fast' } }, 'gen.imageRoute'), 'fast');
  assert.equal(pathGet({}, 'gen.imageRoute'), undefined);
});

test('comic sections: no dot on defaults, a dot once a value differs', () => {
  const c = normalizeComicSettings({});
  assert.equal(sectionChanged(c, ['gen']), false);
  assert.equal(sectionChanged(c, ['reader']), false);
  const d = normalizeComicSettings({ gen: { imageRoute: 'quality' } });
  assert.equal(sectionChanged(d, ['gen']), true);
  assert.equal(sectionChanged(d, ['page', 'panel']), false);
  assert.equal(rowChanged(d, 'gen.imageRoute'), true);
  assert.equal(rowChanged(d, 'gen.quality'), false);
  assert.equal(rowChanged(COMIC_DEFAULTS, 'reader.autoplay'), false);
});

test('top-level sections: defaults unchanged; keys and Puter sign-in never count', () => {
  assert.deepEqual(topChanged(mergeSettings({})), { server: false, order: false, models: false, general: false });
  assert.deepEqual(topChanged(mergeSettings({ keys: { gemini: 'k' }, puter: { consent: true } })), { server: false, order: false, models: false, general: false });
  const s = mergeSettings({ order: ['gemini', 'server'], disabledProviders: ['horde'], language: 'ru', proxyUrl: 'https://x.example', models: { openai: { text: 'gpt-x' } } });
  assert.deepEqual(topChanged(s), { server: true, order: true, models: true, general: true });
  assert.equal(topChanged(mergeSettings({ general: { theme: 'light' } })).general, true);
});
