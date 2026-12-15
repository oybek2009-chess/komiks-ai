import { DEFAULTS } from './defaults.js';
import { isTemplate } from './layout.js';
import { normalizeSfxList } from './comicmath.js';

const FORMAT = 'komiks-ai/1';
export const DATA_URL = /^data:image\/[a-z0-9.+-]+;base64,/i;
export const BAD_FILE_MESSAGE ="Fayl noto'g'ri formatda";
const BAD = "Fayl noto'g'ri formatda";

export function uid() {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createProject(name) {
  const now = Date.now();
  return {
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
    panelCountTarget: 8,
    reviewBeforeImages: false,
    pages: [{ id: uid(), template: 4, panels: [] }],
  };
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
  const project = { ...data.project, pages, id: uid() };
  if (project.defaultTemplate !== undefined && project.defaultTemplate !== 'dyn' && !DEFAULTS.templates.includes(project.defaultTemplate)) {
    project.defaultTemplate = 'dyn';
  }
  return { project, images };
}

// Imported pages: known template, optional black background, clamped SFX overlays.
function checkPage(pg) {
  if (!pg || typeof pg !== 'object' || Array.isArray(pg) || !Array.isArray(pg.panels) || !isTemplate(pg.template)) throw new Error(BAD);
  const page = { ...pg, panels: pg.panels.map((panel) => {
    if (!panel || typeof panel !== 'object' || Array.isArray(panel)) throw new Error(BAD);
    return 'sfx' in panel ? { ...panel, sfx: normalizeSfxList(panel.sfx) } : panel;
  }) };
  if (page.bg !== 'black') delete page.bg;
  return page;
}
