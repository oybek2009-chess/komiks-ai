import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INHERIT, normalizeProjectOverrides, projectSettings, projectDialogState, applyProjectDialog,
} from '../js/core/projectopts.js';
import { projectStory } from '../js/ai/storyprompt.js';
import { mergeSettings } from '../js/store/settings.js';
import { createProject, parseProjectFile } from '../js/core/project.js';
import { createChain } from '../js/ai/chain.js';

const settings = mergeSettings({ comic: { story: { tone: 'funny', audience: 'kids', dialogue: 'low' }, gen: { imageRoute: 'quality' } } });

test('overrides: validated; nothing set is undefined', () => {
  assert.equal(normalizeProjectOverrides(undefined), undefined);
  assert.equal(normalizeProjectOverrides({ tone: 'sad', imageRoute: 'cheap' }), undefined);
  assert.deepEqual(normalizeProjectOverrides({ tone: 'horror', audience: 'adults', dialogue: 'high', imageRoute: 'fast', x: 1 }),
    { tone: 'horror', audience: 'adults', dialogue: 'high', imageRoute: 'fast' });
  assert.equal(normalizeProjectOverrides([1]), undefined);
});

test('a project without overrides uses the global settings unchanged', () => {
  const p = createProject('A');
  assert.equal(projectSettings(settings, p), settings);
  assert.deepEqual(projectStory(projectSettings(settings, p).comic.story, p), { ...settings.comic.story });
});

test('project overrides win over the global settings (and over a template\'s tone)', () => {
  const p = { ...createProject('A'), story: { tone: 'drama' }, overrides: { tone: 'horror', audience: 'adults', dialogue: 'high', imageRoute: 'fast' } };
  const s = projectSettings(settings, p);
  assert.equal(s.comic.story.dialogue, 'high');
  assert.equal(s.comic.gen.imageRoute, 'fast');
  assert.equal(settings.comic.gen.imageRoute, 'quality', 'the global settings are not changed');
  const story = projectStory(s.comic.story, p);
  assert.equal(story.tone, 'horror');
  assert.equal(story.audience, 'adults');
  assert.equal(projectStory(settings.comic.story, { story: { tone: 'drama' } }).tone, 'drama');
});

test('the project image mode reorders that project\'s chain', async () => {
  const fake = (id) => ({ id, name: id, paid: false, isConfigured: () => true, generateImage() {} });
  const p = { overrides: { imageRoute: 'fast' } };
  const chain = createChain({ providers: [fake('server'), fake('pollinationsFree')], order: ['server', 'pollinationsFree'], settings: projectSettings(settings, p), confirmPaid: async () => true, onUsage: () => {} });
  assert.equal((await chain.run('image', async () => 1)).provider, 'pollinationsFree');
});

test('dialog: "Umumiy sozlamadan" first; values equal to the global ones read as inherited', () => {
  const p = createProject('A');
  const st = projectDialogState(p, settings);
  assert.deepEqual(st, { style: INHERIT, pages: INHERIT, language: INHERIT, tone: INHERIT, audience: INHERIT, dialogue: INHERIT, imageRoute: INHERIT, preset: INHERIT, bg: INHERIT });
  const q = { ...createProject('B'), style: 'Akvarel', pageCountTarget: 20, page: { preset: 'square' }, overrides: { tone: 'drama' } };
  const s2 = projectDialogState(q, settings);
  assert.equal(s2.style, 'Akvarel');
  assert.equal(s2.pages, 20);
  assert.equal(s2.preset, 'square');
  assert.equal(s2.tone, 'drama');
});

test('dialog apply: chosen values set the project, inherit restores the global value', () => {
  const p = createProject('A');
  applyProjectDialog(p, { style: 'Piksel art', pages: 12, language: 'ru', tone: 'kids', audience: INHERIT, dialogue: 'high', imageRoute: 'nopaid', preset: 'us', bg: 'cream' }, settings);
  assert.equal(p.style, 'Piksel art');
  assert.equal(p.pageCountTarget, 12);
  assert.equal(p.panelCountTarget, 48);
  assert.equal(p.language, 'ru');
  assert.deepEqual(p.overrides, { tone: 'kids', dialogue: 'high', imageRoute: 'nopaid' });
  assert.deepEqual(p.page, { preset: 'us', bg: 'cream' });
  applyProjectDialog(p, { style: INHERIT, pages: INHERIT, language: INHERIT, tone: INHERIT, audience: INHERIT, dialogue: INHERIT, imageRoute: INHERIT, preset: INHERIT, bg: INHERIT }, settings);
  assert.equal(p.style, settings.general.defaultStyle);
  assert.equal(p.pageCountTarget, settings.general.defaultPages);
  assert.equal(p.language, settings.language);
  assert.equal('overrides' in p, false);
  assert.equal('page' in p, false);
});

test('dialog apply keeps the project gutter; junk choices are ignored', () => {
  const p = { ...createProject('A'), page: { gutter: 10 } };
  applyProjectDialog(p, { style: 'Cubism', pages: 99, language: 'xx', tone: 'sad', preset: 'huge', bg: 'pink' }, settings);
  assert.equal(p.style, 'Manga');
  assert.equal(p.pageCountTarget, 30);
  assert.equal(p.language, 'uz');
  assert.deepEqual(p.page, { gutter: 10 });
});

test('import validates the overrides', () => {
  const file = (overrides) => JSON.stringify({ format: 'komiks-ai/1', images: {}, project: { name: 'T', pages: [], characters: [], overrides } });
  assert.deepEqual(parseProjectFile(file({ tone: 'funny', imageRoute: 'evil' })).project.overrides, { tone: 'funny' });
  assert.equal('overrides' in parseProjectFile(file('x')).project, false);
});
