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
import { genRetries, layoutAllow, normalizeComicSettings } from './comicsettings.js';
import { textTemperature, imageConcurrency, imageExtras, lockSeed, autoCheck } from './genopts.js';
import { projectStory } from '../ai/storyprompt.js';
import { applyChapters } from './chapters.js';
import { ensureIdentities } from '../ai/identitygen.js';
import { checkedDraw } from './imagecheck.js';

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
    changes = {}, // panel id -> the user's words for this redraw (O'zgartirib qayta chizish)
    checkImage, // (blob, question, { signal }) -> answer text: "Rasmni avtomatik tekshirish"
    onSwitch, // (from, to, error): the chain moved on to the next provider (told once per pair)
  } = opts;
  const list = Array.isArray(providers) ? providers : Object.values(providers);
  const order = settings.order ?? FALLBACK_ORDER;
  const retries = genRetries(settings.comic); // "Komiks ko'rinishi": retries of a failed panel image
  // "Ssenariy va g'oya" prompt options + the project's template tone/audience and sequel summary
  const story = projectStory(normalizeComicSettings(settings.comic).story, project);
  // "Boblar": the first panel of each chapter keeps its heading (validated), otherwise none do
  const chapters = (panels, script) => (story.chapters ? applyChapters(panels, script) : panels.map((x) => { delete x.chapter; return x; }));
  const extras = imageExtras(settings.comic); // style details and "Avoid:" words of every image prompt
  const temperature = textTemperature(settings.comic);
  const checking = autoCheck(settings.comic) && typeof checkImage === 'function';

  const targetedOnly = Array.isArray(panelIds);
  const imagesOnly = targetedOnly || mode === 'missing' || mode === 'images' || mode === 'allOneProvider';
  const doScript = !imagesOnly && !project.script?.trim() && !!project.idea?.trim();
  const doSplit = !imagesOnly;
  if (doSplit && !project.script?.trim() && !project.idea?.trim()) throw new Error(NEED_INPUT);

  let chainProviders = list;
  let chainOrder = order;
  if (mode === 'allOneProvider') {
    const off = settings.disabledProviders ?? [];
    const first = order.filter((id) => !off.includes(id)).map((id) => list.find((p) => p.id === id)).find((p) => p?.isConfigured(settings));
    if (first) { chainProviders = [first]; chainOrder = [first.id]; }
  }
  const told = new Set();
  const switched = onSwitch && ((from, to, e) => { if (!told.has(`${from}>${to}`)) { told.add(`${from}>${to}`); onSwitch(from, to, e); } });
  const chain = createChain({ providers: chainProviders, order: chainOrder, settings, confirmPaid, ...(confirmConsent ? { confirmConsent } : {}), ...(sleep ? { sleep } : {}), ...(switched ? { onSwitch: switched } : {}) });

  const progress = (stage, done, total, provider = null, message = '') => onProgress({ stage, done, total, provider, message });

  async function work() {
    if (doScript) {
      progress('script', 0, 1, null, 'Ssenariy yozilmoqda');
      const { value, provider } = await chain.run('text', (p) =>
        p.generateText(buildScriptPrompt(project.idea, project.language, project.panelCountTarget, project.pageCountTarget, story), { settings, signal, temperature }));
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
            ? assignTemplate(slice, dynamicVariants(n, layoutAllow(settings.comic)), seedFromId(project.id) + pages.length, prev)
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
    const targets = [];
    let seq = 0; // the panel's place in the whole comic (locked seeds)
    for (const page of project.pages) {
      page.panels.forEach((panel, index) => {
        const wanted = targetedOnly ? panelIds.includes(panel.id) : mode === 'missing' ? panel.status !== 'done' : true;
        if (wanted) targets.push({ page, panel, index, seq });
        seq++;
      });
    }
    await giveIdentities(targets);
    if (!targetedOnly) await makeSheets();

    const locked = lockSeed(settings.comic);

    const total = targets.length;
    let done = 0;
    let failed = 0;
    let redrawn = 0; // panels the automatic check had drawn once more
    let checkOff = false; // the check route ran out of quota: the rest of the run is not checked
    const note = () => (checking ? `Tekshiruv: ${redrawn} ta kadr qayta chizildi` : '');
    const checkOnce = async (blob, question) => {
      try { return await checkImage(blob, question, { signal }); } catch (e) {
        if (e?.kind === 'quota' || e?.rateLimited) checkOff = true;
        throw e;
      }
    };
    progress('images', 0, total, null, '');
    // Panels are drawn by `imageConcurrency` workers (1 = one after another, as always). Each
    // takes the next target; once every provider is spent, the targets not started fail.
    let next = 0;
    async function drawOne(t) {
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
        // "Seed'ni qulflash": the seed follows the panel's place, so a regenerated comic repeats it
        const own = locked ? (seedFromId(project.id) + targets[t].seq * 7919) % 2147483647 : seedFromId(panel.id);
        const seed = chars.find((c) => c.seed != null)?.seed ?? own;
        // emphasis: the stronger lines of an automatic-check redraw (a new seed for it too)
        const drawImage = async (emphasis) => {
          const prompt = buildImagePrompt(panel, project, extras, changes?.[panel.id], emphasis);
          const s = emphasis.length ? (seed + 1) % 2147483647 : seed;
          for (let attempt = 0; ; attempt++) {
            try {
              // onStatus: a queued free route (AI Horde) reports its place in the queue
              return await chain.run('image', (p) => p.generateImage(prompt, { settings, refs, rect, seed: s, signal, onStatus: (m) => progress('images', done, total, null, m) }));
            } catch (err) {
              if (isAbort(err) || signal?.aborted || chain.allExhausted() || attempt >= retries) throw err;
            }
          }
        };
        let out, checked;
        if (checking && !checkOff) {
          ({ out, checked } = await checkedDraw({ draw: drawImage, check: checkOnce, expected: chars.length }));
          if (checked === 'redrawn') redrawn++;
        } else {
          out = await drawImage([]);
          checked = checking ? 'skipped' : undefined;
        }
        const { value, provider } = out;
        panel.imageId = await saveImage(value);
        panel.provider = provider;
        panel.status = 'done';
        panel.error = null;
        delete panel.frame; // a new picture starts from the auto frame again
        if (checked) panel.checked = checked; else delete panel.checked;
        await saveProject(project);
        done++;
        progress('images', done, total, provider, note());
      } catch (e) {
        if (isAbort(e) || signal?.aborted) throw e;
        const message = e?.message ?? String(e);
        // Only stop when every provider is spent; a refused prompt fails just its own panel.
        const stop = chain.allExhausted();
        const failing = [t];
        if (stop) { for (let r = next; r < targets.length; r++) failing.push(r); next = targets.length; }
        for (const r of failing) {
          targets[r].panel.status = 'error';
          targets[r].panel.error = message;
          failed++;
        }
        await saveProject(project);
        progress('images', done, total, null, message);
      }
    }
    async function worker() {
      while (next < targets.length) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        await drawOne(next++);
      }
    }
    const workers = Math.min(imageConcurrency(settings.comic), Math.max(1, targets.length));
    await Promise.all(Array.from({ length: workers }, worker));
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
        p.generateText(buildSplitPrompt(project, null, story), { settings, json: true, signal }));
      const auto = before?.length ? [] : parseAutoCharacters(value);
      if (auto.length) project.characters = auto;
      try { return { panels: chapters(parsePanels(value, project), project.script), provider }; } catch (e) { project.characters = before; throw e; }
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
          p.generateText(buildSplitPrompt(part, { index: i + 1, count: n }, story), { settings, json: true, signal }));
        provider = out.provider;
        if (i === 0 && !before?.length) {
          const auto = parseAutoCharacters(out.value);
          if (auto.length) project.characters = auto;
        }
        panels.push(...chapters(parsePanels(out.value, { ...part, characters: project.characters }), chunks[i]));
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

  // Fixed identities for the characters and locations about to be drawn (once; see identitygen.js).
  async function giveIdentities(targets) {
    const used = new Set(targets.flatMap((t) => t.panel.characterIds ?? []));
    const places = new Set(targets.map((t) => t.panel.locationId).filter(Boolean));
    const chars = (project.characters ?? []).filter((c) => used.has(c.id) || (!targetedOnly && !c.refImageId));
    const locs = (project.locations ?? []).filter((l) => places.has(l.id));
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const changed = await ensureIdentities(project, chars, locs, async (prompt) =>
      (await chain.run('text', (p) => p.generateText(prompt, { settings, json: true, signal }))).value);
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
        const prompt = buildCharacterSheetPrompt(c, project.style, extras);
        const { value, provider } = await chain.run('image', (p) =>
          p.generateImage(prompt, { settings, refs: [], rect: SHEET_RECT, seed: c.seed, signal, onStatus: (m) => progress('characters', done, needed.length, null, m) }));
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
