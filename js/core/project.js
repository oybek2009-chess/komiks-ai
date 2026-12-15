import { DEFAULTS } from './defaults.js';
import { normalizeProjectPage } from './comicsettings.js';
import { isTemplate, isDynamic, pageSlots, dynamicVariants, DYNAMIC_COUNTS } from './layout.js';
import { normalizeSfxList } from './comicmath.js';
import { clampPageCount, clampPanelCount } from './uihelpers.js';
import { normalizeCharacterExtras } from './charopts.js';
import { normalizeProjectOverrides } from './projectopts.js';

const FORMAT = 'komiks-ai/1';
export const DATA_URL = /^data:image\/[a-z0-9.+-]+;base64,/i;
export const BAD_FILE_MESSAGE ="Fayl noto'g'ri formatda";
const BAD = "Fayl noto'g'ri formatda";

export function uid() {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

// review: the "Komiks ko'rinishi" default for the per-panel review step (settings.comic.gen.review).
// style, pages, perPage (Umumiy): the default style and page count of new projects.
export function createProject(name, { review = false, style, pages, perPage = 4 } = {}) {
  const now = Date.now();
  const project = {
    id: uid(),
    name,
    createdAt: now,
    updatedAt: now,
    idea: '',
    script: '',
    language: DEFAULTS.language,
    style: DEFAULTS.styles[0],
    locations: [],
    characters: [],
    defaultTemplate: 'dyn', // DINAMIK: dynamic layouts chosen per page
    pageCountTarget: 10, // the user edits pages; panels = pages x panels per page
    panelCountTarget: 40,
    reviewBeforeImages: review === true,
    pages: [{ id: uid(), template: 4, panels: [] }],
  };
  if (DEFAULTS.styles.includes(style)) project.style = style;
  if (pages !== undefined) { project.pageCountTarget = clampPageCount(pages); ensurePageCount(project, perPage); }
  return project;
}

export function serializeProject(project, images) {
  return JSON.stringify({ format: FORMAT, project, images: Object.fromEntries(images ?? []) });
}

export function parseProjectFile(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(BAD); }
  const ok = data && typeof data === 'object' && !Array.isArray(data) && data.format === FORMAT
    && data.project && typeof data.project === 'object' && !Array.isArray(data.project)
    && typeof data.project.name === 'string' && Array.isArray(data.project.pages)
    && Array.isArray(data.project.characters)
    && data.images && typeof data.images === 'object' && !Array.isArray(data.images);
  if (!ok) throw new Error(BAD);
  const images = new Map(Object.entries(data.images));
  for (const v of images.values()) if (typeof v !== 'string' || !DATA_URL.test(v)) throw new Error(BAD);
  const pages = data.project.pages.map(checkPage);
  const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const characters = data.project.characters.filter(isObj).map(normalizeCharacterExtras);
  const locations = Array.isArray(data.project.locations) ? data.project.locations.filter(isObj) : [];
  const project = { ...data.project, pages, characters, locations, id: uid() };
  if (project.defaultTemplate !== undefined && project.defaultTemplate !== 'dyn' && !DEFAULTS.templates.includes(project.defaultTemplate)) {
    project.defaultTemplate = 'dyn';
  }
  ensurePageCount(project);
  const page = normalizeProjectPage(project.page); // per-project page size / gutter / background
  if (page) project.page = page; else delete project.page;
  const overrides = normalizeProjectOverrides(project.overrides); // "Loyiha sozlamalari"
  if (overrides) project.overrides = overrides; else delete project.overrides;
  return { project, images };
}

// pageCountTarget (10..30) is what the user edits; panelCountTarget, which the prompts use, is
// derived from it: pages x panels per page. Old projects without one get
// max(10, ceil(panelCountTarget / perPage)). Mutates and returns the project.
export function ensurePageCount(project, perPage = 4) {
  const per = Math.min(6, Math.max(2, Math.round(Number(perPage)) || 4));
  const given = Number(project.pageCountTarget);
  if (Number.isFinite(given)) project.pageCountTarget = clampPageCount(given);
  else {
    const old = Number(project.panelCountTarget);
    project.pageCountTarget = clampPageCount(Number.isFinite(old) && old > 0 ? Math.ceil(old / per) : 0);
  }
  project.panelCountTarget = clampPanelCount(project.pageCountTarget * per);
  return project;
}

// Manual image framing of a panel: focus x,y in 0..1, zoom 1..3; anything else is dropped (null).
export function normalizeFrame(f) {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return null;
  const { x, y, zoom } = f;
  if (![x, y, zoom].every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const c = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  return { x: c(x, 0, 1), y: c(y, 0, 1), zoom: c(zoom, 1, 3) };
}

// Imported pages: known template, optional black background, clamped SFX overlays.
function checkPage(pg) {
  if (!pg || typeof pg !== 'object' || Array.isArray(pg) || !Array.isArray(pg.panels) || !isTemplate(pg.template)) throw new Error(BAD);
  const page = { ...pg, panels: pg.panels.map((panel) => {
    if (!panel || typeof panel !== 'object' || Array.isArray(panel)) throw new Error(BAD);
    const out = 'sfx' in panel ? { ...panel, sfx: normalizeSfxList(panel.sfx) } : { ...panel };
    if ('dialogue' in panel) {
      out.dialogue = (Array.isArray(panel.dialogue) ? panel.dialogue : [])
        .filter((d) => d && typeof d === 'object' && !Array.isArray(d))
        .map((d) => ({ ...d, text: d.text == null ? '' : String(d.text) }));
    }
    if ('frame' in panel) {
      const frame = normalizeFrame(panel.frame);
      if (frame) out.frame = frame; else delete out.frame;
    }
    return out;
  }) };
  page.template = fittingTemplate(page.template, page.panels.length);
  if (page.bg !== 'black') delete page.bg;
  return page;
}

// A dynamic layout is built for exactly its slot count; a legacy grid holds up to its size.
// Otherwise: a dynamic layout for that count, else the smallest legacy grid that holds them.
const LEGACY = DEFAULTS.templates.filter((t) => typeof t === 'number').sort((a, b) => a - b);
function fittingTemplate(template, count) {
  const slots = pageSlots(template).length;
  if (count === 0 || (isDynamic(template) ? count === slots : count <= slots)) return template;
  if (DYNAMIC_COUNTS.includes(count)) return dynamicVariants(count)[0].id;
  return LEGACY.find((n) => n >= count) ?? LEGACY[LEGACY.length - 1];
}
