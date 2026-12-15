import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesQuery, loadOpenSections, saveOpenSection, OPEN_KEY } from '../js/core/uihelpers.js';
import { createProject } from '../js/core/project.js';

test('settings search: case-insensitive, any apostrophe, every word must appear', () => {
  assert.equal(matchesQuery("Kadrlar orasi", ''), true);
  assert.equal(matchesQuery("Kadrlar orasi", 'KADR'), true);
  assert.equal(matchesQuery("O'lcham", 'oʻlcham'), true);
  assert.equal(matchesQuery("O‘lchami", "o'lch"), true);
  assert.equal(matchesQuery("Chegara qalinligi", 'chegara qalin'), true);
  assert.equal(matchesQuery("Chegara qalinligi", 'chegara rang'), false);
  assert.equal(matchesQuery(null, 'x'), false);
});

test('open/closed sections are remembered in localStorage (and survive junk)', () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
  try {
    assert.deepEqual(loadOpenSections(), {});
    saveOpenSection('sahifa', true);
    saveOpenSection('kadr', false);
    assert.deepEqual(loadOpenSections(), { sahifa: true, kadr: false });
    store.set(OPEN_KEY, '[1,2');
    assert.deepEqual(loadOpenSections(), {});
    store.set(OPEN_KEY, '{"a":"yes","b":true}');
    assert.deepEqual(loadOpenSections(), { b: true });
  } finally { delete globalThis.localStorage; }
});

test('new projects take the default style and page count (Umumiy); without them nothing changes', () => {
  const plain = createProject('A');
  assert.equal(plain.style, 'Manga');
  assert.equal(plain.pageCountTarget, 10);
  assert.equal(plain.panelCountTarget, 40);
  const p = createProject('B', { style: 'Akvarel', pages: 20, perPage: 4 });
  assert.equal(p.style, 'Akvarel');
  assert.equal(p.pageCountTarget, 20);
  assert.equal(p.panelCountTarget, 80);
  assert.equal(createProject('C', { style: 'Cubism', pages: 99 }).style, 'Manga');
  assert.equal(createProject('C', { pages: 99 }).pageCountTarget, 30);
});
