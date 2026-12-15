import test from 'node:test';
import assert from 'node:assert/strict';
import { COMIC_DEFAULTS, normalizeComicSettings, comicLook } from '../js/core/comicsettings.js';
import { EXTRA_DEFAULTS, cleanPromptText } from '../js/core/comicextra.js';
import {
  mergeSettings, exportSettings, importSettings, resetSettings, SETTINGS_FILE_FORMAT, GENERAL_DEFAULTS,
} from '../js/store/settings.js';
import { DEFAULTS } from '../js/core/defaults.js';

test('extra defaults reproduce today (borders solid, frameless and inset allowed, no numbers, png)', () => {
  const c = normalizeComicSettings({});
  assert.equal(c.page.numbers, false);
  assert.equal(c.page.texture, 'none');
  assert.equal(c.page.safeArea, false);
  assert.equal(c.panel.borderStyle, 'solid');
  assert.equal(c.panel.shadow, false);
  assert.equal(c.panel.frameless, true);
  assert.equal(c.panel.inset, true);
  assert.deepEqual(c.lettering, EXTRA_DEFAULTS.lettering);
  assert.equal(c.lettering.stroke, 4); // = comicmath STROKE
  assert.equal(c.lettering.lineHeight, 1.2);
  assert.equal(c.lettering.bold, true);
  assert.deepEqual(c.captionStyle, EXTRA_DEFAULTS.captionStyle);
  assert.equal(c.captionStyle.border, 2);
  assert.equal(c.sfx.max, 'all');
  assert.equal(c.export.format, 'png');
  assert.equal(c.export.jpegQuality, 92);
  assert.equal(c.export.pdfMargin, 0);
  assert.equal(c.export.cover, false);
  assert.equal(c.gen.temperature, 'auto');
  assert.equal(c.gen.concurrency, 1);
  assert.equal(c.gen.timeout, 90);
  assert.equal(c.gen.lockSeed, false);
  assert.deepEqual(c.story, EXTRA_DEFAULTS.story);
  assert.deepEqual(c, COMIC_DEFAULTS);
});

test('extra fields clamp ranges and reject junk', () => {
  const c = normalizeComicSettings({
    page: { numbers: 'yes', numberPos: 'top', numberSize: 'XL', texture: 'wood', safeArea: 1 },
    panel: { borderStyle: 'dotted', shadow: 'on', shadowOffset: 99, frameless: 0, inset: null },
    lettering: { stroke: 20, padding: 'XL', lineHeight: 3, align: 'right', bold: 'no', minFont: 2, tail: 'huge', shadow: 'x' },
    captionStyle: { font: 'gothic', size: 'XXL', style: 'cloud', italic: 'y', border: 9 },
    sfx: { outline: 'fat', font: 'wingdings', depth: 2, max: 9 },
    export: { format: 'gif', jpegQuality: 5, pdfMargin: 50, cover: 'y' },
    gen: { temperature: 5, concurrency: 8, timeout: 5, styleExtra: 7, negative: null, lockSeed: 'on' },
    story: { ideaLength: '9-10', tone: 'sad', audience: 'aliens', dialogue: 'max', wordsLimit: 1, maxWords: 99 },
  });
  assert.equal(c.page.numbers, false);
  assert.equal(c.page.numberPos, 'center');
  assert.equal(c.page.numberSize, 'M');
  assert.equal(c.page.texture, 'none');
  assert.equal(c.page.safeArea, false);
  assert.equal(c.panel.borderStyle, 'solid');
  assert.equal(c.panel.shadow, false);
  assert.equal(c.panel.shadowOffset, 16);
  assert.equal(c.panel.frameless, true);
  assert.equal(c.panel.inset, true);
  assert.equal(c.lettering.stroke, 8);
  assert.equal(c.lettering.padding, 'M');
  assert.equal(c.lettering.lineHeight, 1.6);
  assert.equal(c.lettering.align, 'center');
  assert.equal(c.lettering.bold, true);
  assert.equal(c.lettering.minFont, 12);
  assert.equal(c.lettering.tail, 'M');
  assert.equal(c.lettering.shadow, false);
  assert.deepEqual(c.captionStyle, { ...EXTRA_DEFAULTS.captionStyle, border: 4 });
  assert.equal(c.sfx.outline, 'M');
  assert.equal(c.sfx.font, 'impact');
  assert.equal(c.sfx.depth, false);
  assert.equal(c.sfx.max, 'all');
  assert.equal(c.export.format, 'png');
  assert.equal(c.export.jpegQuality, 60);
  assert.equal(c.export.pdfMargin, 20);
  assert.equal(c.export.cover, false);
  assert.equal(c.gen.temperature, 1.2);
  assert.equal(c.gen.concurrency, 3);
  assert.equal(c.gen.timeout, 30);
  assert.equal(c.gen.styleExtra, '');
  assert.equal(c.gen.negative, '');
  assert.equal(c.gen.lockSeed, false);
  assert.deepEqual(c.story, { ...EXTRA_DEFAULTS.story, maxWords: 30 });
  const ok = normalizeComicSettings({
    lettering: { lineHeight: 1.43, minFont: 30 }, gen: { temperature: '0.73', concurrency: 2 }, sfx: { max: 0 },
    story: { tone: 'horror', audience: 'kids', wordsLimit: true, maxWords: 3 },
  });
  assert.equal(ok.lettering.lineHeight, 1.4);
  assert.equal(ok.lettering.minFont, 30);
  assert.equal(ok.gen.temperature, 0.7);
  assert.equal(ok.gen.concurrency, 2);
  assert.equal(ok.sfx.max, 0);
  assert.equal(ok.story.tone, 'horror');
  assert.equal(ok.story.wordsLimit, true);
  assert.equal(ok.story.maxWords, 6);
});

test('prompt free text is cleaned: no quotes, no control characters, one line, max 200', () => {
  assert.equal(cleanPromptText('  warm "golden"\nlight\u0000 <b>  '), 'warm golden light b');
  assert.equal(cleanPromptText('x'.repeat(300)).length, 200);
  assert.equal(cleanPromptText(42), '');
  assert.equal(normalizeComicSettings({ gen: { styleExtra: 'soft «rim» light' } }).gen.styleExtra, 'soft rim light');
});

test('comicLook: defaults leave the drawing extras off; non-defaults are carried', () => {
  const d = comicLook({});
  assert.equal(d.pageNo, null);
  assert.equal(d.texture, 'none');
  assert.equal(d.borderStyle, 'solid');
  assert.equal(d.shadow, 0);
  assert.equal(d.sfxMax, Infinity);
  const look = comicLook({
    page: { numbers: true, numberPos: 'outer', numberSize: 'L', texture: 'halftone', safeArea: true },
    panel: { borderStyle: 'rough', shadow: true, shadowOffset: 10 },
    lettering: { stroke: 6, padding: 'L', lineHeight: 1.5, align: 'left', bold: false, minFont: 30, tail: 'L', shadow: true },
    captionStyle: { font: 'serif', size: 'L', style: 'strip', italic: false, border: 0 },
    sfx: { outline: 'L', font: 'hand', depth: true, max: 2 },
  });
  assert.deepEqual(look.pageNo, { pos: 'outer', size: 'L' });
  assert.equal(look.texture, 'halftone');
  assert.equal(look.safeArea, true);
  assert.equal(look.borderStyle, 'rough');
  assert.equal(look.shadow, 10);
  assert.equal(look.letter.stroke, 6);
  assert.equal(look.letter.align, 'left');
  assert.equal(look.letter.bold, false);
  assert.equal(look.letter.captionFont, 'Georgia, serif');
  assert.equal(look.letter.captionStyle, 'strip');
  assert.equal(look.sfxDepth, true);
  assert.equal(look.sfxMax, 2);
  assert.ok(look.sfxOutline > 1);
  assert.match(look.sfxFont, /Comic Sans/);
});

test('general settings and disabled providers: defaults, junk and valid values', () => {
  const s = mergeSettings({});
  assert.deepEqual(s.general, GENERAL_DEFAULTS);
  assert.equal(s.general.defaultStyle, DEFAULTS.styles[0]);
  assert.equal(s.general.defaultPages, 10);
  assert.equal(s.general.confirmDelete, true);
  assert.equal(s.general.ideaTab, true);
  assert.equal(s.general.reduceMotion, false);
  assert.deepEqual(s.disabledProviders, []);
  const bad = mergeSettings({ general: { defaultStyle: 'Cubism', defaultPages: 99, confirmDelete: 0, ideaTab: 'no', reduceMotion: 1 }, disabledProviders: 'gemini' });
  assert.deepEqual(bad.general, { ...GENERAL_DEFAULTS, defaultPages: 30 });
  assert.deepEqual(bad.disabledProviders, []);
  const ok = mergeSettings({ general: { defaultStyle: 'Akvarel', defaultPages: 3, reduceMotion: true }, disabledProviders: ['gemini', 'x', 'gemini', 'pollinations'] });
  assert.equal(ok.general.defaultStyle, 'Akvarel');
  assert.equal(ok.general.defaultPages, 10);
  assert.equal(ok.general.reduceMotion, true);
  assert.deepEqual(ok.disabledProviders, ['gemini', 'pollinations']);
});

test('settings export never contains API keys or Puter consent', () => {
  const s = mergeSettings({ keys: { gemini: 'AIzaSECRET123', openai: 'sk-SECRET456', pollinations: 'pk_SECRET789' }, puter: { consent: true }, comic: { page: { gutter: 30 } } });
  const text = exportSettings(s);
  for (const secret of ['AIzaSECRET123', 'sk-SECRET456', 'pk_SECRET789']) assert.ok(!text.includes(secret));
  const data = JSON.parse(text);
  assert.equal(data.format, SETTINGS_FILE_FORMAT);
  assert.equal(data.keys, undefined);
  assert.equal(data.puter, undefined);
  assert.equal(data.comic.page.gutter, 30);
  assert.ok(!/key|token|secret/i.test(Object.keys(data).join(',')));
});

test('settings import: keys always kept from the current settings; junk falls back to defaults', () => {
  const cur = mergeSettings({ keys: { gemini: 'MYKEY1234' }, puter: { consent: true }, language: 'ru' });
  const imported = importSettings(cur, JSON.stringify({
    format: SETTINGS_FILE_FORMAT, keys: { gemini: 'EVIL' }, puter: { consent: false }, language: 'en',
    comic: { page: { margin: 9999 }, gen: { concurrency: 'lots' } }, general: { defaultPages: 'x' },
  }));
  assert.equal(imported.keys.gemini, 'MYKEY1234');
  assert.equal(imported.puter.consent, true);
  assert.equal(imported.language, 'en');
  assert.equal(imported.comic.page.margin, 80);
  assert.equal(imported.comic.gen.concurrency, 1);
  assert.equal(imported.general.defaultPages, 10);
  assert.throws(() => importSettings(cur, '{"format":"other"}'));
  assert.throws(() => importSettings(cur, 'not json'));
  // the older comic-only file still loads its comic block
  const old = importSettings(cur, JSON.stringify({ format: 'komiks-ai-comic-settings', comic: { page: { gutter: 11 } }, comicCaps: true }));
  assert.equal(old.comic.page.gutter, 11);
  assert.equal(old.comicCaps, true);
  assert.equal(old.language, 'ru');
});

test('reset to defaults keeps the API keys and Puter state', () => {
  const cur = mergeSettings({ keys: { openai: 'sk-KEEP' }, puter: { enabled: false, consent: true }, comic: { page: { gutter: 30 } }, general: { confirmDelete: false } });
  const r = resetSettings(cur);
  assert.equal(r.keys.openai, 'sk-KEEP');
  assert.deepEqual(r.puter, { enabled: false, consent: true });
  assert.deepEqual(r.comic, COMIC_DEFAULTS);
  assert.equal(r.general.confirmDelete, true);
});
