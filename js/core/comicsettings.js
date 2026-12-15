// "Komiks ko'rinishi" settings (settings.comic in localStorage, project.page per project).
// Pure: defaults, validation and the derived values the layout, renderer and export use.
// The defaults reproduce the original fixed page exactly (1600x2263, margin 48, gutter 24).
import { INK, CAPTION_FILL, BUBBLE_FONTS, FONT_SCALES, SFX_PALETTES, DEFAULT_BUBBLE_STYLE } from './comicmath.js';
import { obj, color, oneOf, int } from './norm.js';
import { EXTRA_DEFAULTS, normalizeExtra, lookExtra } from './comicextra.js';
import { MORE_DEFAULTS, normalizeMore } from './moreopts.js';

export const PAGE_PRESETS = {
  a4p: { label: 'A4 tik', width: 1600, height: 2263, pdf: { format: 'a4', orientation: 'portrait' } },
  a4l: { label: 'A4 yotiq', width: 2263, height: 1600, pdf: { format: 'a4', orientation: 'landscape' } },
  square: { label: '1:1', width: 1600, height: 1600, pdf: { format: [210, 210], orientation: 'portrait' } },
  us: { label: 'US komiks', width: 1600, height: 2475, pdf: { format: [168.3, 260.4], orientation: 'portrait' } }, // 6.625 x 10.25 in
  webtoon: { label: 'Webtoon', width: 800, height: 2000, pdf: { format: [210, 525], orientation: 'portrait' } },
};
export const PAGE_BGS = { white: '#ffffff', cream: '#f6efdc', black: '#000000' };
export const ANGLE_LEVELS = { flat: 0, mid: 1, sharp: 1.5 };
export const SFX_SIZES = { S: 0.75, M: 1, L: 1.3 };
export const QUALITY_LONG = { fast: 768, balanced: 1024, best: 1536 };
export const TEMPLATE_CHOICES = ['dyn', 1, 2, 3, 4, 6];

export const LIMITS = {
  margin: [0, 80], gutter: [4, 40], border: [0, 12], perPage: [2, 6], bubbleRadius: [0, 100], panelRadius: [0, 40], retries: [0, 3],
};

const X = EXTRA_DEFAULTS;
const M = MORE_DEFAULTS;
export const COMIC_DEFAULTS = Object.freeze({
  page: Object.freeze({ preset: 'a4p', margin: 48, gutter: 24, bg: 'white', bgCustom: '#ffffff', ...X.page }),
  panel: Object.freeze({ border: 6, borderColor: INK, angle: 'mid', template: 'dyn', perPage: 4, radius: 0, ...X.panel }),
  bubble: Object.freeze({ font: 'comic', fontScale: 'M', fill: '#ffffff', ink: INK, radius: 100 }),
  lettering: X.lettering, // more bubble typography: outline, padding, line height, alignment...
  caption: Object.freeze({ fill: CAPTION_FILL, ink: INK, position: 'top' }),
  captionStyle: X.captionStyle, // caption font, size, box / strip / none, italic, border
  sfx: Object.freeze({ enabled: true, size: 'M', rotate: true, palette: 'classic', ...X.sfx }),
  export: Object.freeze({ pngScale: 1, filename: '{nom}', ...X.export, ...M.export }),
  gen: Object.freeze({ quality: 'balanced', review: false, retries: 0, ...X.gen, ...M.gen }),
  story: X.story, // "Ssenariy va g'oya": options of the idea, script and split prompts
  reader: M.reader, // "O'qish": page transition, background, auto-play, page numbers
});

export function normalizeComicSettings(raw) {
  const r = obj(raw);
  const D = COMIC_DEFAULTS;
  const x = normalizeExtra(r);
  const m = normalizeMore(r);
  const p = obj(r.page), k = obj(r.panel), s = obj(r.sfx), e = obj(r.export), g = obj(r.gen), b = obj(r.bubble), c = obj(r.caption);
  const tpl = TEMPLATE_CHOICES.includes(k.template) ? k.template : D.panel.template;
  const name = typeof e.filename === 'string' && e.filename.trim() ? e.filename.trim().slice(0, 80) : D.export.filename;
  return {
    page: {
      preset: oneOf(p.preset, Object.keys(PAGE_PRESETS), D.page.preset),
      margin: int(p.margin, LIMITS.margin, D.page.margin),
      gutter: int(p.gutter, LIMITS.gutter, D.page.gutter),
      bg: oneOf(p.bg, [...Object.keys(PAGE_BGS), 'custom'], D.page.bg),
      bgCustom: color(p.bgCustom, D.page.bgCustom),
      ...x.page,
    },
    panel: {
      border: int(k.border, LIMITS.border, D.panel.border),
      borderColor: color(k.borderColor, D.panel.borderColor),
      angle: oneOf(k.angle, Object.keys(ANGLE_LEVELS), D.panel.angle),
      template: tpl,
      perPage: int(k.perPage, LIMITS.perPage, D.panel.perPage),
      radius: int(k.radius, LIMITS.panelRadius, D.panel.radius),
      ...x.panel,
    },
    bubble: {
      font: oneOf(b.font, Object.keys(BUBBLE_FONTS), D.bubble.font),
      fontScale: oneOf(b.fontScale, Object.keys(FONT_SCALES), D.bubble.fontScale),
      fill: color(b.fill, D.bubble.fill),
      ink: color(b.ink, D.bubble.ink),
      radius: int(b.radius, LIMITS.bubbleRadius, D.bubble.radius),
    },
    lettering: x.lettering,
    caption: {
      fill: color(c.fill, D.caption.fill),
      ink: color(c.ink, D.caption.ink),
      position: oneOf(c.position, ['top', 'bottom'], D.caption.position),
    },
    captionStyle: x.captionStyle,
    sfx: {
      enabled: typeof s.enabled === 'boolean' ? s.enabled : D.sfx.enabled,
      size: oneOf(s.size, Object.keys(SFX_SIZES), D.sfx.size),
      rotate: typeof s.rotate === 'boolean' ? s.rotate : D.sfx.rotate,
      palette: oneOf(s.palette, Object.keys(SFX_PALETTES), D.sfx.palette),
      ...x.sfx,
    },
    export: {
      pngScale: int(e.pngScale, [1, 3], D.export.pngScale),
      filename: name,
      ...x.export,
      ...m.export,
    },
    gen: {
      quality: oneOf(g.quality, Object.keys(QUALITY_LONG), D.gen.quality),
      review: typeof g.review === 'boolean' ? g.review : D.gen.review,
      retries: int(g.retries, LIMITS.retries, D.gen.retries),
      ...x.gen,
      ...m.gen,
    },
    story: x.story,
    reader: m.reader,
  };
}

// project.page: per-project overrides of preset, gutter and background (validated on import).
export function normalizeProjectPage(raw) {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out = {};
  if (Object.keys(PAGE_PRESETS).includes(raw.preset)) out.preset = raw.preset;
  const gutter = int(raw.gutter, LIMITS.gutter, null);
  if (gutter !== null) out.gutter = gutter;
  if (Object.keys(PAGE_BGS).includes(raw.bg)) out.bg = raw.bg;
  return out;
}

// Page geometry for layout.js setPageConfig().
export function pageConfig(comic, projectPage) {
  const c = normalizeComicSettings(comic);
  const o = normalizeProjectPage(projectPage) ?? {};
  const preset = PAGE_PRESETS[o.preset ?? c.page.preset];
  return { width: preset.width, height: preset.height, margin: c.page.margin, gutter: o.gutter ?? c.page.gutter, angle: ANGLE_LEVELS[c.panel.angle] };
}

export function pageBg(comic, projectPage) {
  const c = normalizeComicSettings(comic);
  const bg = normalizeProjectPage(projectPage)?.bg ?? c.page.bg;
  return bg === 'custom' ? c.page.bgCustom : PAGE_BGS[bg];
}

// Drawing options shared by the comic screen and render.js.
export function comicLook(comic, projectPage) {
  const c = normalizeComicSettings(comic);
  return {
    bg: pageBg(c, projectPage), border: c.panel.border, borderColor: c.panel.borderColor, panelRadius: c.panel.radius,
    sfx: c.sfx.enabled, sfxScale: SFX_SIZES[c.sfx.size], sfxRotate: c.sfx.rotate, sfxPalette: c.sfx.palette,
    bubble: {
      ...DEFAULT_BUBBLE_STYLE,
      fontFamily: BUBBLE_FONTS[c.bubble.font], fontScale: FONT_SCALES[c.bubble.fontScale], fill: c.bubble.fill, ink: c.bubble.ink,
      radius: c.bubble.radius, captionFill: c.caption.fill, captionInk: c.caption.ink, captionPos: c.caption.position,
    },
    ...lookExtra(c), // page numbers, texture, border style, shadows, lettering and SFX extras
  };
}

// Which dynamic layouts new pages may use (KADR: frameless hero panels, inset panels).
export function layoutAllow(comic) {
  const c = normalizeComicSettings(comic);
  return { frameless: c.panel.frameless, inset: c.panel.inset };
}

// How often a failed panel image is retried (generate.js); 0 = today's behaviour.
export const genRetries = (comic) => normalizeComicSettings(comic).gen.retries;
export const sfxScale = (size) => SFX_SIZES[size] ?? 1;
export const qualityLongSide = (q) => QUALITY_LONG[q] ?? QUALITY_LONG.balanced;
export const pdfFormat = (preset) => (PAGE_PRESETS[preset] ?? PAGE_PRESETS.a4p).pdf;

const pad = (n) => String(n).padStart(2, '0');
const slug = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// File name from a pattern with {nom}, {sana} (YYYY-MM-DD), {sahifa}; only [a-z0-9-] survive.
// A page export without {sahifa} gets '-sahifa-N' (the old name) so pages never overwrite each other.
export function exportFileName(pattern, { name, date = new Date(), page } = {}, ext) {
  const sana = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  let p = typeof pattern === 'string' && pattern.trim() ? pattern : '{nom}-{sana}';
  if (page !== undefined && !p.includes('{sahifa}')) p += '-sahifa-{sahifa}';
  const filled = p.replace(/\{nom\}/g, `\u0001${slug(name) || 'komiks'}\u0001`)
    .replace(/\{sana\}/g, `\u0001${sana}\u0001`)
    .replace(/\{sahifa\}/g, `\u0001${page ?? ''}\u0001`);
  const out = slug(filled.replace(/\u0001/g, '-')).slice(0, 100).replace(/-+$/, '');
  return `${out || 'komiks'}.${ext}`;
}
