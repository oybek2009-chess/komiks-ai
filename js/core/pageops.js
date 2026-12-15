// Page and panel edits of the comic screen's editor. Every function is pure: it takes the
// project's pages and returns a new pages array (changed pages copied, the rest shared), or null
// when the edit is not possible. A page whose panel count changes gets its template re-chosen.
import { DEFAULTS } from './defaults.js';
import { uid } from './project.js';
import { isDynamic, dynamicVariants, assignTemplate, DYNAMIC_COUNTS } from './layout.js';

const GRIDS = DEFAULTS.templates.filter((t) => typeof t === 'number').sort((a, b) => a - b);
export const MAX_PANELS = GRIDS[GRIDS.length - 1]; // the biggest page holds 6 panels

// opts: { allow } (KADR settings: frameless / inset layouts), { preferDynamic } (the project's
// DINAMIK default, used when the page's own template cannot tell: a page of 0 or 1 panels),
// { seed, prev } (assignTemplate's seed and the previous page's dynamic layout).
export function fitTemplate(page, { allow, preferDynamic = false, seed = 0, prev = null } = {}) {
  const n = page.panels.length;
  if (!n) return page.template;
  const dynamic = isDynamic(page.template) || (preferDynamic && page.template === 1);
  if (dynamic && DYNAMIC_COUNTS.includes(n)) {
    return assignTemplate(page.panels, dynamicVariants(n, allow), seed, isDynamic(prev) ? prev : null) ?? page.template;
  }
  return GRIDS.find((t) => t >= n) ?? MAX_PANELS;
}

// Re-chooses the template of the pages at `changed` (indexes) whose panel count changed.
function refit(pages, changed, before, opts) {
  for (const i of changed) {
    if (!pages[i] || pages[i].panels.length === before[i]) continue;
    pages[i] = { ...pages[i], template: fitTemplate(pages[i], { ...opts, seed: (opts?.seed ?? 0) + i + 1, prev: pages[i - 1]?.template }) };
  }
  return pages;
}

const findPanel = (pages, panelId) => {
  for (let p = 0; p < pages.length; p++) {
    const k = pages[p].panels.findIndex((x) => x.id === panelId);
    if (k >= 0) return [p, k];
  }
  return null;
};

// Moves a panel to the previous (dir -1: appended at its end) or next page (dir +1: first).
export function movePanelToPage(pages, panelId, dir, opts) {
  const at = findPanel(pages, panelId);
  if (!at) return null;
  const [p, k] = at;
  const t = p + (dir < 0 ? -1 : 1);
  if (!pages[t] || pages[t].panels.length >= MAX_PANELS) return null;
  const out = [...pages];
  const before = out.map((pg) => pg.panels.length);
  const panel = out[p].panels[k];
  out[p] = { ...out[p], panels: out[p].panels.filter((_, i) => i !== k) };
  out[t] = { ...out[t], panels: dir < 0 ? [...out[t].panels, panel] : [panel, ...out[t].panels] };
  return refit(out, [p, t], before, opts);
}

// Moves a panel one place back (dir -1) or forward (dir +1) inside its page.
export function reorderPanel(pages, panelId, dir) {
  const at = findPanel(pages, panelId);
  if (!at) return null;
  const [p, k] = at;
  const j = k + (dir < 0 ? -1 : 1);
  if (j < 0 || j >= pages[p].panels.length) return null;
  const panels = [...pages[p].panels];
  [panels[k], panels[j]] = [panels[j], panels[k]];
  const out = [...pages];
  out[p] = { ...out[p], panels };
  return out;
}

// An empty page after index `after` (-1: first). Its template is the page of 1, which a later
// panel count re-chooses (dynamic when the project's default is DINAMIK).
export function addPage(pages, after) {
  const out = [...pages];
  out.splice(Math.max(0, Math.min(out.length, after + 1)), 0, { id: uid(), template: 1, panels: [] });
  return out;
}

export function deletePage(pages, index) {
  if (!pages[index]) return null;
  return pages.filter((_, i) => i !== index);
}

// A copy of the page right after it: new page and panel ids, the same pictures.
export function duplicatePage(pages, index) {
  const src = pages[index];
  if (!src) return null;
  const copy = JSON.parse(JSON.stringify(src));
  copy.id = uid();
  for (const panel of copy.panels) panel.id = uid();
  const out = [...pages];
  out.splice(index + 1, 0, copy);
  return out;
}
