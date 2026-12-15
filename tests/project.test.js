import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject, serializeProject, parseProjectFile } from '../js/core/project.js';

const BAD = "Fayl noto'g'ri formatda";

test('createProject defaults', () => {
  const p = createProject('Test');
  assert.equal(p.pages.length, 1);
  assert.equal(p.defaultTemplate, 'dyn'); // DINAMIK is the default for new projects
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

test('parseProjectFile rejects non-data-URL image values', () => {
  const mk = (v) => JSON.stringify({ format: 'komiks-ai/1', project: { name: 'x', pages: [], characters: [] }, images: { a: v } });
  for (const v of ['http://evil.example/x.png', 'data:text/html;base64,AAA', 'data:image/png,AAA', '']) {
    assert.throws(() => parseProjectFile(mk(v)), { message: BAD });
  }
  assert.equal(parseProjectFile(mk('data:image/png;base64,AAA')).images.get('a'), 'data:image/png;base64,AAA');
});

const file = (pages) => JSON.stringify({ format: 'komiks-ai/1', project: { name: 'x', pages, characters: [] }, images: {} });

test('parseProjectFile validates page templates, page background and SFX', () => {
  const panel = { id: 'p', dialogue: [], sfx: [{ text: 'bam', x: 3, y: 0.5, w: 0.3, h: 0.2, rot: 45 }, { nope: 1 }, 'junk'] };
  const r = parseProjectFile(file([{ id: 'g', template: 'd4a-x', bg: 'black', panels: [panel] }, { id: 'h', template: 4, panels: [] }]));
  const [pg, legacy] = r.project.pages;
  assert.equal(pg.template, 'd4a-x');
  assert.equal(pg.bg, 'black');
  assert.equal(pg.panels[0].sfx.length, 1);
  assert.equal(pg.panels[0].sfx[0].text, 'BAM');
  assert.equal(pg.panels[0].sfx[0].rot, 12);
  assert.ok(pg.panels[0].sfx[0].x <= 1.08);
  assert.equal(legacy.template, 4);
  assert.equal('sfx' in legacy, false);
  for (const bad of [[{ template: 'd9z', panels: [] }], [{ template: 5, panels: [] }], [{ template: 4, panels: 'x' }], ['x']]) {
    assert.throws(() => parseProjectFile(file(bad)), { message: BAD });
  }
  const odd = parseProjectFile(file([{ template: 4, bg: 'pink', panels: [{ id: 'q', sfx: 'x' }] }])).project.pages[0];
  assert.equal(odd.bg, undefined);
  assert.deepEqual(odd.panels[0].sfx, []);
});

test('parseProjectFile accepts the DINAMIK default template', () => {
  const data = JSON.stringify({ format: 'komiks-ai/1', project: { name: 'x', pages: [], characters: [], defaultTemplate: 'dyn' }, images: {} });
  assert.equal(parseProjectFile(data).project.defaultTemplate, 'dyn');
  const bad = JSON.stringify({ format: 'komiks-ai/1', project: { name: 'x', pages: [], characters: [], defaultTemplate: 'zzz' }, images: {} });
  assert.equal(parseProjectFile(bad).project.defaultTemplate, 'dyn');
});
