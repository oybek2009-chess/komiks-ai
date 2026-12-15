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
  const r = parseProjectFile(file([{ id: 'g', template: 'd4a-x', bg: 'black', panels: [panel, { id: 'p2' }, { id: 'p3' }, { id: 'p4' }] }, { id: 'h', template: 4, panels: [] }]));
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

const fileWith = (project) => JSON.stringify({ format: 'komiks-ai/1', project: { name: 'x', pages: [], characters: [], ...project }, images: {} });

test('import: characters filtered to objects, locations default to [], dialogue text coerced to strings', () => {
  const r = parseProjectFile(fileWith({
    characters: [{ id: 'a', name: 'A' }, null, 'x', 5, ['arr']],
    pages: [{ template: 1, panels: [{ id: 'p', dialogue: [{ text: 42 }, { text: null }, null, 'junk', { text: 'ok' }] }] }],
  })).project;
  assert.deepEqual(r.characters, [{ id: 'a', name: 'A' }]);
  assert.deepEqual(r.locations, []);
  assert.deepEqual(r.pages[0].panels[0].dialogue.map((d) => d.text), ['42', '', 'ok']);
  const locs = parseProjectFile(fileWith({ locations: [{ id: 'l', name: 'L' }, 'bad'] })).project.locations;
  assert.deepEqual(locs, [{ id: 'l', name: 'L' }]);
});

test('import: a page whose panel count does not fit its template falls back to a fitting one', async () => {
  const { pageSlots, isDynamic } = await import('../js/core/layout.js');
  const panels = (n) => Array.from({ length: n }, (_, i) => ({ id: `p${i}` }));
  const r = parseProjectFile(fileWith({ pages: [
    { template: 2, panels: panels(4) },       // overflow of a legacy grid -> dynamic 4
    { template: 'd4a-x', panels: panels(3) }, // dynamic built for 4 -> dynamic 3
    { template: 1, panels: panels(7) },       // too many for any -> largest legacy grid
    { template: 'd4a-x', panels: panels(1) }, // one panel -> legacy 1
    { template: 4, panels: panels(3) },       // last legacy page with room to spare: kept
  ] })).project;
  const [a, b, c, d, e] = r.pages;
  assert.ok(isDynamic(a.template) && pageSlots(a.template).length === 4, String(a.template));
  assert.ok(isDynamic(b.template) && pageSlots(b.template).length === 3, String(b.template));
  assert.equal(c.template, 6);
  assert.equal(d.template, 1);
  assert.equal(e.template, 4);
});

test('import validates the per-project page settings (project.page)', () => {
  const p = createProject('S');
  p.page = { preset: 'square', gutter: 500, bg: 'cream', evil: '<script>' };
  assert.deepEqual(parseProjectFile(serializeProject(p, new Map())).project.page, { preset: 'square', gutter: 40, bg: 'cream' });
  p.page = 'oops';
  assert.equal('page' in parseProjectFile(serializeProject(p, new Map())).project, false);
});
