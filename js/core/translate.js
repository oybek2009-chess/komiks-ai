// "Tarjima qilish": a copy of a project with its lettering in another language. Dialogue,
// captions/narration, SFX and chapter headings are translated in batched JSON text calls (one per
// TRANSLATE_BATCH lines); the pictures are reused by id and never redrawn. A line the reply does
// not map back (failed call, garbage, missing or empty entry) keeps its original text.
import { uid } from './project.js';
import { langName, extractJson } from '../ai/prompts.js';
import { SFX_MAX } from './comicmath.js';

export const TRANSLATE_BATCH = 30;
export const TRANSLATE_LANGS = [
  ['uz', "O'zbekcha"], ['ru', 'Ruscha'], ['en', 'Inglizcha'], ['tr', 'Turkcha'], ['kk', 'Qozoqcha'], ['ky', "Qirg'izcha"], ['tg', 'Tojikcha'],
];
const LINE_MAX = 400;

// Every translatable text of a project in reading order: [{ text, set(value) }].
export function collectLines(project) {
  const out = [];
  for (const page of project.pages ?? []) {
    for (const panel of page.panels ?? []) {
      if (typeof panel.chapter === 'string' && panel.chapter.trim()) out.push({ text: panel.chapter, set: (v) => { panel.chapter = v; } });
      for (const d of panel.dialogue ?? []) {
        if (typeof d?.text === 'string' && d.text.trim()) out.push({ text: d.text, set: (v) => { d.text = v; } });
      }
      for (const s of panel.sfx ?? []) {
        if (typeof s?.text === 'string' && s.text.trim()) out.push({ text: s.text, set: (v) => { s.text = v.slice(0, SFX_MAX); }, sfx: true });
      }
    }
  }
  return out;
}

export function batchLines(lines, size = TRANSLATE_BATCH) {
  const out = [];
  for (let i = 0; i < lines.length; i += size) out.push(lines.slice(i, i + size));
  return out;
}

export function buildTranslatePrompt(texts, from, to) {
  const obj = Object.fromEntries(texts.map((t, i) => [String(i + 1), t]));
  return `Translate the comic lettering below from ${langName(from)} to ${langName(to)}. `
    + 'Keep each line short and natural for a speech bubble; keep names; sound effects stay short loud words in capitals. '
    + 'Reply with JSON only, no prose, no code fences: an object with the same numbers as keys and the translated lines as values.\n'
    + JSON.stringify(obj, null, 1).replace(/\n\s*/g, ' ');
}

// -> array of `count` translated strings, null where the reply has nothing usable.
export function parseTranslation(reply, count) {
  const out = Array(count).fill(null);
  const text = String(reply ?? '');
  let data = extractJson(text);
  if (!data) {
    const a = text.indexOf('['), b = text.lastIndexOf(']');
    if (a >= 0 && b > a) { try { data = JSON.parse(text.slice(a, b + 1)); } catch { data = null; } }
  }
  if (!data || typeof data !== 'object') return out;
  for (let i = 0; i < count; i++) {
    const v = Array.isArray(data) ? data[i] : data[String(i + 1)];
    if (typeof v === 'string' && v.trim()) out[i] = v.replace(/\s+/g, ' ').trim().slice(0, LINE_MAX);
  }
  return out;
}

// run(prompt) -> reply text (one AI text call); refit(project): bubbles re-fitted to the new text.
// -> { project, translated, kept } (the source project is not changed).
export async function translateProject(src, { to, run, refit, signal } = {}) {
  const project = structuredClone(src);
  const now = Date.now();
  Object.assign(project, { id: uid(), name: `${src.name} (${String(to).toUpperCase()})`, language: to, translatedFrom: src.id, createdAt: now, updatedAt: now });
  const lines = collectLines(project);
  let translated = 0;
  for (const batch of batchLines(lines)) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    let got = [];
    try {
      got = parseTranslation(await run(buildTranslatePrompt(batch.map((l) => l.text), src.language, to)), batch.length);
    } catch (e) {
      if (e?.name === 'AbortError' || signal?.aborted) throw e;
    }
    batch.forEach((l, i) => { if (got[i]) { l.set(got[i]); translated++; } });
  }
  refit?.(project);
  return { project, translated, kept: lines.length - translated };
}
