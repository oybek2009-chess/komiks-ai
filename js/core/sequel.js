// "Davomini yaratish": a new project that continues an old one. It is linked (sequelOf), keeps
// the characters (with their reference images, shared by id like a copy), the locations, the
// style and the comic options, and starts with an empty script and no panels. Its idea and
// script prompts get a short summary of the earlier story (sequelSummary, storyprompt.js).
import { createProject } from './project.js';
import { langName } from '../ai/prompts.js';

export const SUMMARY_MAX = 900;

// "Ertak" -> "Ertak 2-qism"; "Ertak 2-qism" -> "Ertak 3-qism".
export function sequelName(name) {
  const m = /^(.*?)\s*(\d+)-qism$/.exec(String(name ?? '').trim());
  return m && m[1] ? `${m[1]} ${Number(m[2]) + 1}-qism` : `${String(name ?? '').trim() || 'Komiks'} 2-qism`;
}

export function makeSequel(src, { summary = '' } = {}) {
  const p = createProject(sequelName(src.name), { review: !!src.reviewBeforeImages });
  p.sequelOf = src.id;
  for (const k of ['style', 'language', 'defaultTemplate', 'pageCountTarget', 'panelCountTarget']) if (src[k] !== undefined) p[k] = src[k];
  for (const k of ['page', 'story']) if (src[k] && typeof src[k] === 'object') p[k] = structuredClone(src[k]);
  p.characters = structuredClone(src.characters ?? []);
  p.locations = structuredClone(src.locations ?? []);
  const s = cleanSummary(summary);
  if (s) p.sequelSummary = s;
  return p;
}

export function buildSummaryPrompt(script, language) {
  return `Summarise the comic script below in at most 5 sentences in ${langName(language)}: who the characters are, what happened and how it ended. `
    + `Reply with the summary only.\n\nScript:\n${String(script ?? '').slice(0, 12000)}`;
}

// One paragraph, quotes around it dropped, at most 5 sentences and SUMMARY_MAX characters.
export function cleanSummary(text) {
  let t = String(text ?? '').replace(/\s+/g, ' ').trim().replace(/^["“«']+|["”»']+$/g, '').trim();
  const sentences = t.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) ?? [];
  if (sentences.length > 5) t = sentences.slice(0, 5).join('').trim();
  return t.slice(0, SUMMARY_MAX).trim();
}
