import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMIC_DEFAULTS, PAGE_PRESETS, normalizeComicSettings, normalizeProjectPage, pageConfig, pageBg,
  exportFileName, qualityLongSide, sfxScale, pdfFormat, ANGLE_LEVELS,
} from '../js/core/comicsettings.js';
import { PAGE, setPageConfig, pageSlots, dynamicVariants, polygonArea, pointInPolygon } from '../js/core/layout.js';
import { mergeSettings } from '../js/store/settings.js';

test('defaults: A4 portrait page identical to the old fixed page', () => {
  const c = normalizeComicSettings(undefined);
  assert.deepEqual(c, COMIC_DEFAULTS);
  assert.deepEqual(pageConfig(c), { width: 1600, height: 2263, margin: 48, gutter: 24, angle: 1 });
  assert.equal(pageBg(c), '#ffffff');
});

test('normalizeComicSettings clamps numbers, rejects unknown choices and bad colours', () => {
  const c = normalizeComicSettings({
    page: { preset: 'poster', margin: 500, gutter: -3, bg: 'custom', bgCustom: 'red' },
    panel: { border: 99, borderColor: '#ABCDEF', angle: 'wild', template: 5, perPage: 1 },
    sfx: { enabled: 'no', size: 'XL' },
    export: { pngScale: 7, filename: '' },
    gen: { quality: 'ultra' },
  });
  assert.equal(c.page.preset, 'a4p');
  assert.equal(c.page.margin, 80);
  assert.equal(c.page.gutter, 4);
  assert.equal(c.page.bg, 'custom');
  assert.equal(c.page.bgCustom, COMIC_DEFAULTS.page.bgCustom);
  assert.equal(c.panel.border, 12);
  assert.equal(c.panel.borderColor, '#abcdef');
  assert.equal(c.panel.angle, 'mid');
  assert.equal(c.panel.template, 'dyn');
  assert.equal(c.panel.perPage, 2);
  assert.equal(c.sfx.enabled, true);
  assert.equal(c.sfx.size, 'M');
  assert.equal(c.export.pngScale, 3);
  assert.equal(c.export.filename, COMIC_DEFAULTS.export.filename);
  assert.equal(c.gen.quality, 'balanced');
  assert.deepEqual(normalizeComicSettings([1, 2]), COMIC_DEFAULTS);
  assert.equal(normalizeComicSettings({ page: { margin: '30.6' } }).page.margin, 31);
});

test('mergeSettings keeps a normalized comic block (and the API keys stay separate)', () => {
  assert.deepEqual(mergeSettings({}).comic, COMIC_DEFAULTS);
  assert.equal(mergeSettings({ comic: { page: { gutter: 30 } } }).comic.page.gutter, 30);
});

test('every preset: page size, angle levels and margins from the settings', () => {
  for (const [id, p] of Object.entries(PAGE_PRESETS)) {
    const g = pageConfig(normalizeComicSettings({ page: { preset: id, margin: 20, gutter: 10 }, panel: { angle: 'flat' } }));
    assert.equal(g.width, p.width);
    assert.equal(g.height, p.height);
    assert.equal(g.margin, 20);
    assert.equal(g.gutter, 10);
    assert.equal(g.angle, 0);
  }
  assert.deepEqual(ANGLE_LEVELS, { flat: 0, mid: 1, sharp: 1.5 });
});

test('a project page overrides preset, gutter and background; bad values are dropped', () => {
  assert.deepEqual(normalizeProjectPage({ preset: 'square', gutter: 99, bg: 'black', x: 1 }), { preset: 'square', gutter: 40, bg: 'black' });
  assert.deepEqual(normalizeProjectPage({ preset: 'nope', gutter: 'a', bg: 'pink' }), {});
  assert.equal(normalizeProjectPage('x'), undefined);
  const c = normalizeComicSettings({});
  const g = pageConfig(c, { preset: 'square', gutter: 12 });
  assert.equal(g.height, PAGE_PRESETS.square.height);
  assert.equal(g.gutter, 12);
  assert.equal(pageBg(c, { bg: 'cream' }), '#f6efdc');
  assert.equal(pageBg(normalizeComicSettings({ page: { bg: 'custom', bgCustom: '#102030' } })), '#102030');
});

// Geometry at every preset and angle level, at the extremes of margin and gutter.
test('geometry: every preset x angle x margin/gutter extreme keeps panels inside the page and apart', () => {
  try {
    for (const preset of Object.keys(PAGE_PRESETS)) {
      for (const angle of Object.keys(ANGLE_LEVELS)) {
        for (const [margin, gutter] of [[0, 4], [80, 40], [48, 24]]) {
          setPageConfig(pageConfig(normalizeComicSettings({ page: { preset, margin, gutter }, panel: { angle } })));
          const ids = [1, 2, 3, 4, 6, ...[2, 3, 4, 5, 6].flatMap((n) => dynamicVariants(n).map((v) => v.id))];
          for (const id of ids) {
            const slots = pageSlots(id);
            for (const s of slots) {
              assert.ok(polygonArea(s.core) > 1000, `${preset}/${angle}/${id} area`);
              for (const [x, y] of s.pts) assert.ok(x >= -0.01 && y >= -0.01 && x <= PAGE.width + 0.01 && y <= PAGE.height + 0.01, `${preset}/${angle}/${id} inside`);
            }
            // framed, non-inset cores never overlap: no core vertex lies strictly inside another core
            const cores = slots.filter((s) => !s.inset).map((s) => s.core);
            for (let a = 0; a < cores.length; a++) for (let b = 0; b < cores.length; b++) {
              if (a === b) continue;
              const cx = cores[a].reduce((k, p) => k + p[0], 0) / cores[a].length;
              const cy = cores[a].reduce((k, p) => k + p[1], 0) / cores[a].length;
              assert.ok(!pointInPolygon([cx, cy], cores[b]), `${preset}/${angle}/${id} overlap ${a}/${b}`);
            }
          }
        }
      }
    }
  } finally {
    setPageConfig(pageConfig(COMIC_DEFAULTS));
  }
  assert.deepEqual({ ...PAGE }, { width: 1600, height: 2263, margin: 48, gutter: 24 });
});

test('flat angle makes every dynamic cut straight; sharp makes them steeper than mid', () => {
  try {
    setPageConfig(pageConfig(normalizeComicSettings({ panel: { angle: 'flat' } })));
    for (const v of dynamicVariants(4)) for (const s of v.slots) for (const [x, y] of s.core) assert.ok(Number.isFinite(x + y));
    const flat = dynamicVariants(4).find((v) => v.base === 'd4a');
    assert.equal(flat.kind, 'straight');
    setPageConfig(pageConfig(COMIC_DEFAULTS));
    const mid = Math.max(...dynamicVariants(4).find((v) => v.base === 'd4a').cuts.map((c) => c.angle));
    setPageConfig(pageConfig(normalizeComicSettings({ panel: { angle: 'sharp' } })));
    const sharp = Math.max(...dynamicVariants(4).find((v) => v.base === 'd4a').cuts.map((c) => c.angle));
    assert.ok(sharp > mid * 1.3, `${sharp} vs ${mid}`);
  } finally {
    setPageConfig(pageConfig(COMIC_DEFAULTS));
  }
});

test('exportFileName fills {nom} {sana} {sahifa} and keeps a safe name', () => {
  const d = new Date(2026, 11, 15);
  assert.equal(exportFileName('{nom}-{sana}', { name: "Mushuk va bo'ri", date: d }, 'pdf'), 'mushuk-va-bo-ri-2026-12-15.pdf');
  assert.equal(exportFileName('{nom}-{sahifa}', { name: 'A', page: 3, date: d }, 'png'), 'a-3.png');
  assert.equal(exportFileName('../../{nom}<>:"|?*', { name: 'X', date: d }, 'png'), 'x.png');
  assert.equal(exportFileName('', { name: '', date: d }, 'png'), 'komiks-2026-12-15.png');
  assert.equal(exportFileName('{nom}', { name: 'A', page: 2, date: d }, 'png'), 'a-sahifa-2.png'); // the old name; pages never collide
  assert.equal(exportFileName('{nom}', { name: 'A', date: d }, 'pdf'), 'a.pdf');
});

test('quality maps to the long side of generated images; sfx size scale; pdf format per preset', () => {
  assert.equal(qualityLongSide('fast'), 768);
  assert.equal(qualityLongSide('balanced'), 1024);
  assert.equal(qualityLongSide('best'), 1536);
  assert.equal(qualityLongSide('x'), 1024);
  assert.deepEqual([sfxScale('S'), sfxScale('M'), sfxScale('L')], [0.75, 1, 1.3]);
  assert.deepEqual(pdfFormat('a4p'), { format: 'a4', orientation: 'portrait' });
  assert.deepEqual(pdfFormat('a4l'), { format: 'a4', orientation: 'landscape' });
  const sq = pdfFormat('square');
  assert.equal(sq.format[0], sq.format[1]);
});
