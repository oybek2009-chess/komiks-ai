import { uid } from '../core/project.js';

const PARSE_ERROR = "AI javobini tushunib bo'lmadi";
// FLUX has no negative prompt and tends to draw whatever words a prompt names, so image prompts
// describe a wordless picture up front and keep only a short no-writing clause at the end.
const WORDLESS = 'Wordless illustration, pure visual storytelling.';
const NO_WRITING = 'Pure artwork, no writing.';
const KINDS = new Set(['speech', 'thought', 'shout', 'narration']);
const LANG_NAMES = { uz: 'Uzbek (Latin script)', en: 'English', ru: 'Russian' };

const langName = (code) => LANG_NAMES[code] ?? code;

export function buildScriptPrompt(idea, language, panelCountTarget) {
  return `Write a short comic script in ${langName(language)} based on this idea:\n${idea}\n\n`
    + `The script should fit about ${panelCountTarget} panels. Describe each scene briefly and give the characters short dialogue lines. `
    + 'Reply with the script text only.';
}

export function buildSplitPrompt(project) {
  const chars = (project.characters ?? []).map((c) => `- ${c.name}: ${c.description ?? ''}`).join('\n') || '- (none)';
  const locs = (project.locations ?? []).map((l) => `- ${l.name}: ${l.description ?? ''}`).join('\n') || '- (none)';
  return 'Split the comic script below into panels. Reply with JSON only, no prose, no code fences, in exactly this shape:\n'
    + '{"panels":[{"description":"<English scene>","characters":["<name>"],"location":"<name>|null",'
    + '"dialogue":[{"character":"<name>|null","text":"<in ' + langName(project.language) + '>","kind":"speech|thought|shout|narration"}]}]}\n'
    + `Produce exactly ${project.panelCountTarget} panels. Use only the character and location names listed below.\n`
    + `Characters:\n${chars}\nLocations:\n${locs}\n\nScript:\n${project.script ?? ''}`;
}

function extractJson(text) {
  const s = String(text ?? '');
  const start = s.indexOf('{');
  if (start < 0) return null;
  // Balanced scan from the first '{' (ignores braces inside strings), so trailing prose is dropped.
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) {
      try { return JSON.parse(s.slice(start, i + 1)); } catch { break; }
    }
  }
  const end = s.lastIndexOf('}');
  if (end > start) { try { return JSON.parse(s.slice(start, end + 1)); } catch { /* fall through */ } }
  return null;
}

function placeBubbles(dialogue) {
  const h = 0.2, w = 0.42;
  let y = 0.02, side = 0;
  for (const d of dialogue) {
    if (d.kind === 'narration') {
      Object.assign(d, { x: 0.02, y: 0.02, w: 0.96, h: 0.12 });
      y = Math.max(y, 0.16);
      continue;
    }
    // Clamp so stacked bubbles never leave the panel.
    const top = Math.min(y, 1 - h);
    Object.assign(d, { x: side ? 0.56 : 0.02, y: top, w, h });
    side ^= 1;
    y = Math.min(top + 0.16, 1 - h);
  }
}

const byName = (list, name) => {
  if (typeof name !== 'string') return null;
  const n = name.trim().toLowerCase();
  return (list ?? []).find((x) => String(x.name).trim().toLowerCase() === n) ?? null;
};

export function parsePanels(text, project) {
  const data = extractJson(text);
  const raw = Array.isArray(data?.panels) ? data.panels : null;
  if (!raw) throw new Error(PARSE_ERROR);
  const panels = [];
  for (const p of raw) {
    if (!p || typeof p.description !== 'string' || !p.description.trim()) continue;
    const characterIds = [];
    for (const n of Array.isArray(p.characters) ? p.characters : []) {
      const c = byName(project.characters, n);
      if (c && !characterIds.includes(c.id)) characterIds.push(c.id);
    }
    const dialogue = [];
    for (const d of Array.isArray(p.dialogue) ? p.dialogue : []) {
      if (!d || typeof d.text !== 'string' || !d.text.trim()) continue;
      dialogue.push({
        characterId: byName(project.characters, d.character)?.id ?? null,
        text: d.text.trim(),
        kind: KINDS.has(d.kind) ? d.kind : 'speech',
        x: 0, y: 0, w: 0, h: 0,
      });
    }
    placeBubbles(dialogue);
    panels.push({
      id: uid(),
      description: p.description.trim(),
      characterIds,
      locationId: byName(project.locations, p.location)?.id ?? null,
      dialogue,
      imageId: null, provider: null, status: 'empty', error: null,
    });
  }
  if (!panels.length) throw new Error(PARSE_ERROR);
  return panels;
}

export function buildImagePrompt(panel, project) {
  const parts = [WORDLESS, `Comic book panel. Style: ${project.style}.`, `Scene: ${panel.description}.`];
  const loc = (project.locations ?? []).find((l) => l.id === panel.locationId);
  if (loc) parts.push(`Location: ${loc.name}${loc.description ? ' - ' + loc.description : ''}.`);
  for (const id of panel.characterIds ?? []) {
    const c = (project.characters ?? []).find((x) => x.id === id);
    if (c) parts.push(`Character ${c.name}: ${characterLook(c)}.`);
  }
  parts.push(`Keep characters visually consistent. ${NO_WRITING}`);
  return parts.join(' ');
}

// One person only: "sheet"/"turnaround" wording made FLUX draw several different people.
export function buildCharacterSheetPrompt(character, style) {
  return `${WORDLESS} Single character portrait of one person only, full body, front view, standing, centered, plain white background. Style: ${style}. `
    + `Character ${character.name}: ${characterLook(character)}. ${NO_WRITING}`;
}

// Image models ignore Uzbek/Russian, so character descriptions are rewritten into English
// once (cached on the character as visual + visualSource) and reused by every image prompt.
const VISUAL_MAX = 400;

export function buildVisualDescriptionPrompt(character) {
  return 'Rewrite as a concise English visual description of ONE person for an image generator '
    + '(appearance, clothing, accessories, build, hair). Output only the description.\n\n'
    + `Name: ${character.name ?? ''}\nDescription: ${character.description ?? ''}`;
}

export function parseVisualDescription(text) {
  return String(text ?? '').trim().slice(0, VISUAL_MAX).trim();
}

// True when there is a description and no visual made from that exact description.
export function needsVisual(character) {
  const desc = character.description ?? '';
  return !!desc.trim() && !(character.visual && character.visualSource === desc);
}

// What image prompts show for a character: the fresh English visual, else the raw description.
export function characterLook(character) {
  const desc = character.description ?? '';
  return character.visual && character.visualSource === desc ? character.visual : desc;
}
