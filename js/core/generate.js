import { createChain } from '../ai/chain.js';
import { PROVIDERS } from '../ai/providers/index.js';
import {
  buildScriptPrompt, buildSplitPrompt, parsePanels, buildImagePrompt, buildCharacterSheetPrompt,
  buildVisualDescriptionPrompt, parseVisualDescription, needsVisual, parseAutoCharacters,
} from '../ai/prompts.js';
import { pageSlots, paginate, assignTemplate, dynamicVariants, DYNAMIC_COUNTS } from './layout.js';
import { uid } from './project.js';
import { DEFAULTS } from './defaults.js';
import { cleanScript } from './scriptdoc.js';
import { genRetries } from './comicsettings.js';

const DYNAMIC_DEFAULT = 'dyn';
const NEED_INPUT = "Ssenariy yoki g'oya kiriting";
const SHEET_RECT = { x: 0, y: 0, w: 1024, h: 1024 };
const FALLBACK_ORDER = DEFAULTS.order;

const isAbort = (e) => e?.name === 'AbortError';

// One split call handles up to this many panels; longer comics are split in consecutive chunks.
export const SPLIT_CHUNK = 16;

// Cuts a script into at most n roughly equal consecutive chunks: by paragraph, else by line,
// else by sentence. Nothing is dropped or reordered.
export function splitScript(text, n) {
  const src = String(text ?? '').trim();
  if (!src || n <= 1) return src ? [src] : [];
  const ways = [[/\n\s*\n/, '\n\n'], [/\n/, '\n'], [/(?<=[.!?…])\s+/, ' ']];
  let pieces = [], glue = ' ';
  for (const [re, g] of ways) {
    pieces = src.split(re).map((x) => x.trim()).filter(Boolean);
    glue = g;
    if (pieces.length >= n) break;
  }
  const count = Math.min(n, pieces.length);
  const total = pieces.reduce((k, x) => k + x.length, 0);
  const groups = [];
  let cur = [], acc = 0;
  pieces.forEach((x, i) => {
    cur.push(x);
    acc += x.length;
    const left = pieces.length - i - 1; // pieces still to place
    const need = count - groups.length - 1; // groups still to fill after this one
    if (need > 0 && (acc >= (total * (groups.length + 1)) / count || left === need)) { groups.push(cur); cur = []; }
  });
  if (cur.length) groups.push(cur);
  return groups.map((g) => g.join(glue));
}

// Stable 31-bit number derived from a string id.
function seedFromId(id) {
  let h = 0;
  for (const ch of String(id)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
  return h % 2147483647;
}

export async function generateComic(project, opts = {}) {
  const {
    settings = {}, providers = PROVIDERS, saveImage, loadImage, saveProject,
    confirmPaid = async () => true, confirmConsent, onProgress = () => {}, signal, mode = 'all', panelIds, sleep,
  } = opts;
  const list = Array.isArray(providers) ? providers : Object.values(providers);
  const order = settings.order ?? FALLBACK_ORDER;
  const retries = genRetries(settings.comic); // "Komiks ko'rinishi": retries of a failed panel image

  const targetedOnly = Array.isArray(panelIds);
  const imagesOnly = targetedOnly || mode === 'missing' || mode === 'images' || mode === 'allOneProvider';
  const doScript = !imagesOnly && !project.script?.trim() && !!project.idea?.trim();
  const doSplit = !imagesOnly;
  if (doSplit && !project.script?.trim() && !project.idea?.trim()) throw new Error(NEED_INPUT);

  let chainProviders = list;
  let chainOrder = order;
  if (mode === 'allOneProvider') {
    const first = order.map((id) => list.find((p) => p.id === id)).find((p) => p?.isConfigured(settings));
    if (first) { chainProviders = [first]; chainOrder = [first.id]; }
  }
  const chain = createChain({ providers: chainProviders, order: chainOrder, settings, confirmPaid, ...(confirmConsent ? { confirmConsent } : {}), ...(sleep ? { sleep } : {}) });

  const progress = (stage, done, total, provider = null, message = '') => onProgress({ stage, done, total, provider, message });

  async function work() {
    if (doScript) {
      progress('script', 0, 1, null, 'Ssenariy yozilmoqda');
      const { value, provider } = await chain.run('text', (p) =>
        p.generateText(buildScriptPrompt(project.idea, project.language, project.panelCountTarget, project.pageCountTarget), { settings, signal }));
      project.script = cleanScript(value); // the AI's markdown in the Script screen's clean format
      await saveProject(project);
      progress('script', 1, 1, provider, '');
    }

    if (doSplit) {
      const { panels, provider } = await splitPanels();
      const pages = [];
      if (project.defaultTemplate === DYNAMIC_DEFAULT) {
        // DINAMIK: ~4 panels a page, each page gets the dynamic layout that fits its direction.
        let at = 0, prev = null;
        for (const n of paginate(panels.length, settings.comic?.panel?.perPage, project.pageCountTarget)) {
          const slice = panels.slice(at, at + n);
          at += n;
          const template = DYNAMIC_COUNTS.includes(n)
            ? assignTemplate(slice, dynamicVariants(n), seedFromId(project.id) + pages.length, prev)
            : 1;
          prev = typeof template === 'string' ? template : prev;
          pages.push({ id: uid(), template, panels: slice });
        }
      } else {
        const size = DEFAULTS.templates.includes(project.defaultTemplate) ? project.defaultTemplate : 4;
        for (let i = 0; i < panels.length; i += size) {
          pages.push({ id: uid(), template: size, panels: panels.slice(i, i + size) });
        }
      }
      project.pages = pages;
      await saveProject(project);
      progress('split', splitTotal, splitTotal, provider, '');
      if (project.reviewBeforeImages && mode === 'all') return { project, failed: 0 };
    }

    await translateCharacters();
    if (!targetedOnly) await makeSheets();

    const targets = [];
    for (const page of project.pages) {
      page.panels.forEach((panel, index) => {
        const wanted = targetedOnly ? panelIds.includes(panel.id) : mode === 'missing' ? panel.status !== 'done' : true;
        if (wanted) targets.push({ page, panel, index });
      });
    }

    const total = targets.length;
    let done = 0;
    let failed = 0;
    progress('images', 0, total, null, '');
    for (let t = 0; t < targets.length; t++) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const { page, panel, index } = targets[t];
      try {
        const slots = pageSlots(page.template);
        const rect = (slots[index] ?? slots[slots.length - 1]).box; // image fills the slot's bounding box
        const chars = (panel.characterIds ?? []).map((id) => project.characters.find((c) => c.id === id)).filter(Boolean);
        const refs = [];
        for (const c of chars) {
          if (!c.refImageId) continue;
          try {
            const blob = await loadImage(c.refImageId);
            if (blob) refs.push(blob);
          } catch { /* skip unreadable ref */ }
        }
        const seed = chars.find((c) => c.seed != null)?.seed ?? seedFromId(panel.id);
        const prompt = buildImagePrompt(panel, project);
        let attempt = 0;
        let out;
        for (;;) {
          try {
            out = await chain.run('image', (p) => p.generateImage(prompt, { settings, refs, rect, seed, signal }));
            break;
          } catch (err) {
            if (isAbort(err) || signal?.aborted || chain.allExhausted() || attempt >= retries) throw err;
            attempt++;
          }
        }
        const { value, provider } = out;
        panel.imageId = await saveImage(value);
        panel.provider = provider;
        panel.status = 'done';
        panel.error = null;
        delete panel.frame; // a new picture starts from the auto frame again
        await saveProject(project);
        done++;
        progress('images', done, total, provider, '');
      } catch (e) {
        if (isAbort(e) || signal?.aborted) throw e;
        const message = e?.message ?? String(e);
        // Only stop when every provider is spent; a refused prompt fails just its own panel.
        const stop = chain.allExhausted();
        const last = stop ? targets.length : t + 1;
        for (let r = t; r < last; r++) {
          targets[r].panel.status = 'error';
          targets[r].panel.error = message;
          failed++;
        }
        await saveProject(project);
        progress('images', done, total, null, message);
        if (stop) break;
      }
    }
    return { project, failed };
  }

  // Script -> panels. Up to SPLIT_CHUNK panels: one call, as always. Longer comics: the script is
  // cut into consecutive chunks and each chunk is split with its share of the panels; the
  // characters adopted from the first chunk are reused by the later ones.
  let splitTotal = 1;
  async function splitPanels() {
    const target = Number(project.panelCountTarget);
    const chunks = target > SPLIT_CHUNK ? splitScript(project.script, Math.ceil(target / SPLIT_CHUNK)) : [];
    // No characters yet: adopt the ones the split step proposes (English looks, auto: true),
    // so every panel prompt carries the same people. Existing characters are never replaced.
    const before = project.characters;
    if (chunks.length < 2) {
      progress('split', 0, 1, null, 'Panellarga bo\'linmoqda');
      const { value, provider } = await chain.run('text', (p) =>
        p.generateText(buildSplitPrompt(project), { settings, json: true, signal }));
      const auto = before?.length ? [] : parseAutoCharacters(value);
      if (auto.length) project.characters = auto;
      try { return { panels: parsePanels(value, project), provider }; } catch (e) { project.characters = before; throw e; }
    }
    const n = chunks.length;
    splitTotal = n;
    const base = Math.floor(target / n), extra = target % n;
    const panels = [];
    let provider = null;
    try {
      for (let i = 0; i < n; i++) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        progress('split', i, n, provider, `split ${i + 1}/${n}`);
        const part = { ...project, script: chunks[i], panelCountTarget: base + (i < extra ? 1 : 0) };
        const out = await chain.run('text', (p) =>
          p.generateText(buildSplitPrompt(part, { index: i + 1, count: n }), { settings, json: true, signal }));
        provider = out.provider;
        if (i === 0 && !before?.length) {
          const auto = parseAutoCharacters(out.value);
          if (auto.length) project.characters = auto;
        }
        panels.push(...parsePanels(out.value, { ...part, characters: project.characters }));
      }
    } catch (e) { project.characters = before; throw e; }
    return { panels, provider };
  }

  // English visual descriptions for image prompts: one text call per character whose visual
  // is missing or stale. A failure keeps the raw description and never blocks generation.
  async function translateCharacters() {
    let changed = false;
    for (const c of project.characters ?? []) {
      if (!needsVisual(c)) continue;
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      try {
        const source = c.description;
        const { value } = await chain.run('text', (p) => p.generateText(buildVisualDescriptionPrompt(c), { settings, signal }));
        const visual = parseVisualDescription(value);
        if (visual) { c.visual = visual; c.visualSource = source; changed = true; }
      } catch (e) {
        if (isAbort(e) || signal?.aborted) throw e;
      }
    }
    if (changed) await saveProject(project);
  }

  async function makeSheets() {
    const needed = project.characters.filter((c) => !c.refImageId);
    if (!needed.length) return;
    progress('characters', 0, needed.length, null, '');
    let done = 0;
    for (const c of needed) {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      try {
        const prompt = buildCharacterSheetPrompt(c, project.style);
        const { value, provider } = await chain.run('image', (p) =>
          p.generateImage(prompt, { settings, refs: [], rect: SHEET_RECT, seed: c.seed, signal }));
        c.refImageId = await saveImage(value);
        await saveProject(project);
        progress('characters', ++done, needed.length, provider, '');
      } catch (e) {
        if (isAbort(e) || signal?.aborted) throw e;
        progress('characters', ++done, needed.length, null, e?.message ?? '');
      }
    }
  }

  try {
    return await work();
  } catch (e) {
    if (isAbort(e) || signal?.aborted) {
      try { await saveProject(project); } catch { /* never mask the abort */ }
      throw isAbort(e) ? e : new DOMException('Aborted', 'AbortError');
    }
    throw e;
  }
}
