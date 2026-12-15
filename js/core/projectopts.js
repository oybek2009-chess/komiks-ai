// "Loyiha sozlamalari": per-project overrides of the global settings. Pure.
// - style, page count and language already live on the project (project.style, pageCountTarget,
//   language); "Umumiy sozlamadan" writes the global value there.
// - tone, audience, dialogue density and the image mode go to project.overrides (validated) and
//   win over settings.comic (and over a template's tone/audience) for this project only.
// - page preset / background are the existing project.page overrides.
import { DEFAULTS } from './defaults.js';
import { STORY } from './comicextra.js';
import { IMAGE_ROUTES } from './moreopts.js';
import { PAGE_PRESETS, PAGE_BGS, normalizeProjectPage } from './comicsettings.js';
import { ensurePageCount } from './project.js';
import { clampPageCount } from './uihelpers.js';
import { TRANSLATE_LANGS } from './translate.js';

export const INHERIT = 'inherit';
const CHOICES = { tone: STORY.tone, audience: STORY.audience, dialogue: STORY.dialogue, imageRoute: IMAGE_ROUTES };
export const PROJECT_LANGS = TRANSLATE_LANGS.map(([v]) => v);

// project.overrides from a stored / imported value: known keys with allowed values, else undefined.
export function normalizeProjectOverrides(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out = {};
  for (const [k, list] of Object.entries(CHOICES)) if (list.includes(raw[k])) out[k] = raw[k];
  return Object.keys(out).length ? out : undefined;
}

// The settings one project runs with: the global ones, its overrides on top. Unchanged (the same
// object) when the project has none.
export function projectSettings(settings, project) {
  const o = normalizeProjectOverrides(project?.overrides);
  if (!o) return settings;
  const comic = settings?.comic ?? {};
  const story = { ...comic.story };
  for (const k of ['tone', 'audience', 'dialogue']) if (o[k]) story[k] = o[k];
  const gen = o.imageRoute ? { ...comic.gen, imageRoute: o.imageRoute } : comic.gen;
  return { ...settings, comic: { ...comic, story, gen } };
}

const globals = (settings) => ({
  style: settings?.general?.defaultStyle ?? DEFAULTS.styles[0],
  pages: settings?.general?.defaultPages ?? 10,
  language: settings?.language ?? DEFAULTS.language,
});

// The dialog's starting choices: INHERIT where the project follows the global setting.
export function projectDialogState(project, settings) {
  const g = globals(settings);
  const o = normalizeProjectOverrides(project?.overrides) ?? {};
  const page = normalizeProjectPage(project?.page) ?? {};
  const own = (v, global) => (v === undefined || v === global ? INHERIT : v);
  return {
    style: own(project?.style, g.style),
    pages: own(project?.pageCountTarget, g.pages),
    language: own(project?.language, g.language),
    tone: o.tone ?? INHERIT,
    audience: o.audience ?? INHERIT,
    dialogue: o.dialogue ?? INHERIT,
    imageRoute: o.imageRoute ?? INHERIT,
    preset: page.preset ?? INHERIT,
    bg: page.bg ?? INHERIT,
  };
}

// Applies the dialog's choices to the project (mutates and returns it). Invalid choices are ignored.
export function applyProjectDialog(project, choices, settings) {
  const g = globals(settings);
  const c = choices ?? {};
  if (c.style === INHERIT) project.style = g.style;
  else if (DEFAULTS.styles.includes(c.style)) project.style = c.style;
  const pages = c.pages === INHERIT ? g.pages : Number(c.pages);
  if (Number.isFinite(pages)) {
    project.pageCountTarget = clampPageCount(pages);
    ensurePageCount(project, settings?.comic?.panel?.perPage);
  }
  if (c.language === INHERIT) project.language = g.language;
  else if (PROJECT_LANGS.includes(c.language)) project.language = c.language;
  const o = { ...normalizeProjectOverrides(project.overrides) };
  for (const [k, list] of Object.entries(CHOICES)) {
    if (c[k] === INHERIT) delete o[k];
    else if (list.includes(c[k])) o[k] = c[k];
  }
  const overrides = normalizeProjectOverrides(o);
  if (overrides) project.overrides = overrides; else delete project.overrides;
  const page = { ...normalizeProjectPage(project.page) };
  if (c.preset === INHERIT) delete page.preset; else if (c.preset in PAGE_PRESETS) page.preset = c.preset;
  if (c.bg === INHERIT) delete page.bg; else if (c.bg in PAGE_BGS) page.bg = c.bg;
  if (Object.keys(page).length) project.page = page; else delete project.page;
  return project;
}
