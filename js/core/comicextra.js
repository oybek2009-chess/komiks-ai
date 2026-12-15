// The "professional" options of KOMIKS KO'RINISHI (page numbers, textures, border styles,
// lettering, captions, SFX extras, export, generation, story). Pure: defaults, validation and
// the derived drawing values. Every default reproduces the original behaviour and output.
import { obj, oneOf, bool, int, dec } from './norm.js';
import { BUBBLE_FONTS, SFX_FONT, STROKE } from './comicmath.js';

export const EXTRA_LIMITS = {
  shadowOffset: [0, 16], stroke: [1, 8], lineHeight: [1, 1.6], minFont: [12, 40], captionBorder: [0, 4],
  jpegQuality: [60, 100], pdfMargin: [0, 20], temperature: [0.2, 1.2], concurrency: [1, 3], timeout: [30, 180],
  maxWords: [6, 30], sfxMax: [0, 6],
};
export const PROMPT_TEXT_MAX = 200;

export const SIZE3 = ['S', 'M', 'L'];
export const PAD_K = { S: 0.6, M: 1, L: 1.5 };
export const TAIL_K = { S: 0.6, M: 1, L: 1.5 };
export const CAPTION_K = { S: 0.85, M: 1, L: 1.2 };
export const SFX_OUTLINE_K = { S: 0.5, M: 1, L: 1.6 };
export const PAGE_NO_PX = { S: 30, M: 40, L: 54 };
export const SFX_FONTS = {
  impact: SFX_FONT,
  comic: '"Comic Sans MS", "Chalkboard SE", "Arial Black", cursive',
  hand: '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive',
};
export const TEXTURES = ['none', 'grain', 'halftone'];
export const BORDER_STYLES = ['solid', 'double', 'rough'];
export const CAPTION_STYLES = ['box', 'strip', 'none'];
export const STORY = {
  ideaLength: ['3-4', '4-5', '6-8'],
  tone: ['any', 'funny', 'drama', 'adventure', 'horror', 'kids'],
  audience: ['any', 'kids', 'teens', 'adults'],
  dialogue: ['low', 'mid', 'high'],
};

export const EXTRA_DEFAULTS = Object.freeze({
  page: Object.freeze({ numbers: false, numberPos: 'center', numberSize: 'M', texture: 'none', safeArea: false }),
  panel: Object.freeze({ borderStyle: 'solid', shadow: false, shadowOffset: 8, frameless: true, inset: true }),
  lettering: Object.freeze({ stroke: STROKE, padding: 'M', lineHeight: 1.2, align: 'center', bold: true, minFont: 18, tail: 'M', shadow: false }),
  captionStyle: Object.freeze({ font: 'same', size: 'M', style: 'box', italic: true, border: 2 }),
  sfx: Object.freeze({ outline: 'M', font: 'impact', depth: false, max: 'all' }),
  export: Object.freeze({ format: 'png', jpegQuality: 92, pdfMargin: 0, cover: false }),
  gen: Object.freeze({ temperature: 'auto', concurrency: 1, timeout: 90, styleExtra: '', negative: '', lockSeed: false, autoCheck: false }),
  story: Object.freeze({ ideaLength: '4-5', tone: 'any', audience: 'any', dialogue: 'mid', wordsLimit: false, maxWords: 14, chapters: false }),
});

// Free text that goes into an image prompt: one line, no quotes/brackets (FLUX paints quoted
// words as lettering), no control characters, at most PROMPT_TEXT_MAX characters.
export function cleanPromptText(v) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/["'`“”„«»‘’<>{}[\]\\/|]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, PROMPT_TEXT_MAX)
    .trim();
}

const L = EXTRA_LIMITS;
const D = EXTRA_DEFAULTS;

// Extra fields per group, read from the raw stored settings (r = whole raw comic block).
export function normalizeExtra(raw) {
  const r = obj(raw);
  const p = obj(r.page), k = obj(r.panel), t = obj(r.lettering), c = obj(r.captionStyle), s = obj(r.sfx);
  const e = obj(r.export), g = obj(r.gen), y = obj(r.story);
  return {
    page: {
      numbers: bool(p.numbers, D.page.numbers),
      numberPos: oneOf(p.numberPos, ['center', 'outer'], D.page.numberPos),
      numberSize: oneOf(p.numberSize, SIZE3, D.page.numberSize),
      texture: oneOf(p.texture, TEXTURES, D.page.texture),
      safeArea: bool(p.safeArea, D.page.safeArea),
    },
    panel: {
      borderStyle: oneOf(k.borderStyle, BORDER_STYLES, D.panel.borderStyle),
      shadow: bool(k.shadow, D.panel.shadow),
      shadowOffset: int(k.shadowOffset, L.shadowOffset, D.panel.shadowOffset),
      frameless: bool(k.frameless, D.panel.frameless),
      inset: bool(k.inset, D.panel.inset),
    },
    lettering: {
      stroke: int(t.stroke, L.stroke, D.lettering.stroke),
      padding: oneOf(t.padding, SIZE3, D.lettering.padding),
      lineHeight: dec(t.lineHeight, L.lineHeight, 0.1, D.lettering.lineHeight),
      align: oneOf(t.align, ['center', 'left'], D.lettering.align),
      bold: bool(t.bold, D.lettering.bold),
      minFont: int(t.minFont, L.minFont, D.lettering.minFont),
      tail: oneOf(t.tail, SIZE3, D.lettering.tail),
      shadow: bool(t.shadow, D.lettering.shadow),
    },
    captionStyle: {
      font: oneOf(c.font, ['same', ...Object.keys(BUBBLE_FONTS)], D.captionStyle.font),
      size: oneOf(c.size, SIZE3, D.captionStyle.size),
      style: oneOf(c.style, CAPTION_STYLES, D.captionStyle.style),
      italic: bool(c.italic, D.captionStyle.italic),
      border: int(c.border, L.captionBorder, D.captionStyle.border),
    },
    sfx: {
      outline: oneOf(s.outline, SIZE3, D.sfx.outline),
      font: oneOf(s.font, Object.keys(SFX_FONTS), D.sfx.font),
      depth: bool(s.depth, D.sfx.depth),
      max: s.max === 'all' ? 'all' : Number.isInteger(s.max) && s.max >= L.sfxMax[0] && s.max <= L.sfxMax[1] ? s.max : D.sfx.max,
    },
    export: {
      format: oneOf(e.format, ['png', 'jpeg'], D.export.format),
      jpegQuality: int(e.jpegQuality, L.jpegQuality, D.export.jpegQuality),
      pdfMargin: int(e.pdfMargin, L.pdfMargin, D.export.pdfMargin),
      cover: bool(e.cover, D.export.cover),
    },
    gen: {
      temperature: g.temperature === 'auto' ? 'auto' : dec(g.temperature, L.temperature, 0.1, D.gen.temperature),
      concurrency: int(g.concurrency, L.concurrency, D.gen.concurrency),
      timeout: int(g.timeout, L.timeout, D.gen.timeout),
      styleExtra: cleanPromptText(g.styleExtra),
      negative: cleanPromptText(g.negative),
      lockSeed: bool(g.lockSeed, D.gen.lockSeed),
      autoCheck: bool(g.autoCheck, D.gen.autoCheck),
    },
    story: {
      ideaLength: oneOf(y.ideaLength, STORY.ideaLength, D.story.ideaLength),
      tone: oneOf(y.tone, STORY.tone, D.story.tone),
      audience: oneOf(y.audience, STORY.audience, D.story.audience),
      dialogue: oneOf(y.dialogue, STORY.dialogue, D.story.dialogue),
      wordsLimit: bool(y.wordsLimit, D.story.wordsLimit),
      maxWords: int(y.maxWords, L.maxWords, D.story.maxWords),
      chapters: bool(y.chapters, D.story.chapters),
    },
  };
}

// Lettering look (bubbles and captions) passed with the bubble style to comicmath/panelfit.
export const DEFAULT_LETTER = Object.freeze({
  stroke: STROKE, pad: 1, lineHeight: 1.2, align: 'center', bold: true, minFont: 18, tailW: 1, shadow: false,
  captionFont: null, captionScale: 1, captionStyle: 'box', captionItalic: true, captionBorder: 2,
});

// Drawing extras of comicLook(); with the defaults nothing changes.
export const LOOK_EXTRA_DEFAULTS = Object.freeze({
  pageNo: null, texture: 'none', safeArea: false, borderStyle: 'solid', shadow: 0,
  sfxOutline: 1, sfxFont: SFX_FONT, sfxDepth: false, sfxMax: Infinity, letter: DEFAULT_LETTER, chapters: false,
});

// c: a normalized comic block.
export function lookExtra(c) {
  const t = c.lettering, cs = c.captionStyle;
  return {
    pageNo: c.page.numbers ? { pos: c.page.numberPos, size: c.page.numberSize } : null,
    texture: c.page.texture,
    safeArea: c.page.safeArea,
    borderStyle: c.panel.borderStyle,
    shadow: c.panel.shadow ? c.panel.shadowOffset : 0,
    sfxOutline: SFX_OUTLINE_K[c.sfx.outline],
    sfxFont: SFX_FONTS[c.sfx.font],
    sfxDepth: c.sfx.depth,
    sfxMax: c.sfx.max === 'all' ? Infinity : c.sfx.max,
    chapters: c.story.chapters, // chapter title strips (Ssenariy va g'oya: Boblar)
    letter: {
      stroke: t.stroke, pad: PAD_K[t.padding], lineHeight: t.lineHeight, align: t.align, bold: t.bold,
      minFont: t.minFont, tailW: TAIL_K[t.tail], shadow: t.shadow,
      captionFont: cs.font === 'same' ? null : BUBBLE_FONTS[cs.font], captionScale: CAPTION_K[cs.size],
      captionStyle: cs.style, captionItalic: cs.italic, captionBorder: cs.border,
    },
  };
}
