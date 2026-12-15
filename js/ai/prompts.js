import { uid } from '../core/project.js';

const PARSE_ERROR = "AI javobini tushunib bo'lmadi";
// FLUX has no negative prompt and tends to draw whatever words a prompt names, so image prompts
// describe a wordless picture up front and keep only a short no-writing clause at the end.
const WORDLESS = 'Wordless illustration, pure visual storytelling.';
const NO_WRITING = 'Pure artwork, no lettering, no signature, no watermark.';
const KINDS = new Set(['speech', 'thought', 'shout', 'narration']);
const LANG_NAMES = { uz: 'Uzbek (Latin script)', en: 'English', ru: 'Russian' };

const langName = (code) => LANG_NAMES[code] ?? code;

export function buildScriptPrompt(idea, language, panelCountTarget) {
  return `Write a short comic script in ${langName(language)} based on this idea:\n${idea}\n\n`
    + `The script should fit about ${panelCountTarget} panels. Describe each scene briefly and give the characters short dialogue lines. `
    + 'Reply with the script text only.';
}

// "Tab writes an idea": a fresh premise from random ingredients, never one of the recent ideas.
export function buildIdeaPrompt({ language, seedText = '', avoid = [], ingredients = {} } = {}) {
  const seed = String(seedText ?? '').trim();
  const lines = [
    `Invent one original comic book idea in ${langName(language)}.`,
    'It must be a surprising, specific premise with a clear hook, a named protagonist and a twist, in at most 2 sentences.',
    'No clichés: no "chosen one", no "it was all a dream", no generic good-versus-evil.',
    `Use these ingredients: genre: ${ingredients.genre}; setting: ${ingredients.setting}; protagonist: ${ingredients.protagonist}; twist: ${ingredients.twist}; tone: ${ingredients.tone}.`,
  ];
  if (seed) lines.push(`Start from the user's text below. Keep the user's words and continue or expand them into the full idea:\n${seed}`);
  const recent = (avoid ?? []).filter((x) => typeof x === 'string' && x.trim());
  if (recent.length) lines.push(`Do not repeat these earlier ideas or their premises:\n${recent.map((x) => `- ${x}`).join('\n')}`);
  lines.push('Reply with the idea text only, no title, no quotes.');
  return lines.join('\n');
}

export function buildSplitPrompt(project) {
  const hasChars = (project.characters ?? []).length > 0;
  const chars = (project.characters ?? []).map((c) => `- ${c.name}: ${c.description ?? ''}`).join('\n') || '- (none)';
  const locs = (project.locations ?? []).map((l) => `- ${l.name}: ${l.description ?? ''}`).join('\n') || '- (none)';
  const lang = langName(project.language);
  return 'Split the comic script below into panels. Reply with JSON only, no prose, no code fences, in exactly this shape:\n'
    + (hasChars
      ? '{"characters":[],'
      : '{"characters":[{"name":"<name>","look":"<English visual description: age, gender, hair, clothing, distinguishing marks>"}],')
    + '"panels":[{"description":"<short summary in ' + lang + '>",'
    + '"scene":"<English visual description of what is visible>","characters":["<name>"],"location":"<name>|null",'
    + '"dialogue":[{"character":"<name>|null","text":"<in ' + lang + '>","kind":"speech|thought|shout|narration"}]}]}\n'
    + `Produce exactly ${project.panelCountTarget} panels.\n`
    + 'Rules for "scene": plain English for an image generator. Describe every visible person by age, look and clothing '
    + '(not by name), plus the setting, the action and the camera framing. No dialogue, no quoted text, no written words or signs.\n'
    + (hasChars
      ? 'Use only the character and location names listed below.\n'
      : 'List every recurring character of the script in "characters" with one consistent English look, and use exactly those names in the panels. Use only the location names listed below.\n')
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
      const c = byName(project.characters, n) ?? (project.characters ?? []).find((x) => x.id === n);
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
      scene: typeof p.scene === 'string' && sanitizeScene(p.scene) ? sanitizeScene(p.scene) : null,
      characterIds,
      locationId: byName(project.locations, p.location)?.id ?? null,
      dialogue,
      imageId: null, provider: null, status: 'empty', error: null,
    });
  }
  if (!panels.length) throw new Error(PARSE_ERROR);
  return panels;
}

// Text that must never reach an image prompt: quoted strings ("…", “…”, «…», ‘…’, '…') and
// speech introduced by a verb and a colon ("he says: …"). FLUX draws such words as lettering.
const SPEECH = /\b(?:says?|said|saying|shouts?|shouted|yells?|yelled|whispers?|whispered|asks?|asked|replies|replied|thinks?|thought|exclaims?|exclaimed|screams?|screamed|announces?|announced)\s*:[^.!?\n]*/gi;
const QUOTED = /"[^"]*"|“[^”]*”|«[^»]*»|„[^“”]*[“”]|‘[^’]*’|(?<=^|[\s(])'[^']+'(?=$|[\s.,!?;:)])/g;
const SCENE_MAX = 600;

export function sanitizeScene(text) {
  return String(text ?? '')
    .replace(SPEECH, '')
    .replace(QUOTED, '')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/([,;:])(?:\s*[,;:])+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, SCENE_MAX)
    .trim();
}

// Names can be drawn as lettering, so image prompts describe people by look only.
function withoutNames(text, characters) {
  let out = text;
  for (const c of characters ?? []) {
    const name = String(c.name ?? '').trim();
    if (name.length < 2) continue;
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}'])${esc}(?![\\p{L}\\p{N}])('s)?`, 'giu'), 'the character$1');
  }
  return out;
}

const COUNT_WORDS = ['', 'one person', 'two people', 'three people', 'four people', 'five people', 'six people'];
const peopleCount = (n) => COUNT_WORDS[n] ?? `${n} people`;
const lookOf = (c) => sanitizeScene(characterLook(c)).replace(/[.\s]+$/, '');

export function buildImagePrompt(panel, project) {
  const chars = (panel.characterIds ?? [])
    .map((id) => (project.characters ?? []).find((x) => x.id === id)).filter(Boolean);
  const parts = [WORDLESS, `Comic book panel. Style: ${project.style}.`];
  if (chars.length) {
    const people = chars.length === 1 ? lookOf(chars[0]) : chars.map((c, i) => `(${i + 1}) ${lookOf(c)}`).join('; ');
    parts.push(`The image shows exactly ${peopleCount(chars.length)}: ${people}.`);
  }
  // panel.scene is the English visual description from the split step; dialogue is never used.
  const scene = withoutNames(sanitizeScene(panel.scene || panel.description || ''), project.characters).replace(/[.\s]+$/, '');
  if (scene) parts.push(`Scene: ${scene}.`);
  const loc = (project.locations ?? []).find((l) => l.id === panel.locationId);
  if (loc) parts.push(`Location: ${sanitizeScene(`${loc.name}${loc.description ? ' - ' + loc.description : ''}`)}.`);
  parts.push('Leave clear empty space in the upper part of the frame.');
  if (chars.length) parts.push('Keep characters visually consistent.');
  parts.push(NO_WRITING);
  return parts.join(' ');
}

// One person only: "sheet"/"turnaround" wording made FLUX draw several different people.
export function buildCharacterSheetPrompt(character, style) {
  return `${WORDLESS} Single character portrait of one person only, full body, front view, standing, centered, plain white background. Style: ${style}. `
    + `The person: ${lookOf(character)}. ${NO_WRITING}`;
}

// Characters the split step proposes when the project has none (English looks, marked auto).
export function parseAutoCharacters(text, rand = Math.random) {
  const list = extractJson(text)?.characters;
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const c of list) {
    const name = typeof c?.name === 'string' ? c.name.trim() : '';
    const look = parseVisualDescription(typeof c?.look === 'string' ? c.look : c?.description);
    if (!name || !look || seen.has(name.toLowerCase()) || out.length >= 12) continue;
    seen.add(name.toLowerCase());
    out.push({ id: uid(), name, description: look, visual: look, visualSource: look, refImageId: null, seed: 1 + Math.floor(rand() * 999999), auto: true });
  }
  return out;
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
