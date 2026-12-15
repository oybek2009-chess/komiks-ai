import { uid } from '../core/project.js';
import { placeSfx } from '../core/comicmath.js';
import { stylePrompt } from '../core/defaults.js';
import { ideaLength, toneLines, dialogueLines, sequelLines, chapterLines } from './storyprompt.js';
import { scriptChapters } from '../core/chapters.js';

const PARSE_ERROR = "AI javobini tushunib bo'lmadi";
// FLUX has no negative prompt and tends to draw whatever words a prompt names, so image prompts
// describe a wordless picture up front and keep only a short no-writing clause at the end.
const WORDLESS = 'Wordless illustration, pure visual storytelling.';
const NO_WRITING = 'Pure artwork, no lettering, no signature, no watermark.';
// The app draws the panel frame and all lettering itself: the model paints one picture only.
const ONE_PICTURE = 'One single full-bleed illustration filling the whole frame edge to edge: no frames, no borders, no inset pictures, no split screen, no page layout, no text anywhere.';
const SINGLE_FIGURE = 'Single figure, no duplicates, no twins, no reflection copies.';
const DETAIL = 'Highly detailed, professional comic illustration: crisp clean line work, well-defined faces, hands and eyes, rich textures, detailed background, sharp focus.';
const ONLY_PROPS = 'Show only the props named in the scene, nothing extra in their hands.';
const KINDS = new Set(['speech', 'thought', 'shout', 'narration', 'caption']);
export const SHOTS = ['extreme-close-up', 'close-up', 'medium', 'wide', 'establishing', 'over-the-shoulder', 'low-angle', 'high-angle', 'dutch-angle'];
const EMPHASIS = new Set(['low', 'normal', 'high']);
const SIDES = new Set(['left', 'right', 'center']);
const CAPTION_MAX = 200;
const SHOT_TEXT = {
  'extreme-close-up': 'Extreme close-up shot: the face fills the frame, eyes and expression in sharp detail.',
  'close-up': 'Close-up shot of the head and shoulders, strong facial expression.',
  medium: 'Medium shot from the waist up, clear body language.',
  wide: 'Wide shot showing full bodies in their surroundings.',
  establishing: 'Establishing shot: very wide view of the whole location, people small in the scene.',
  'over-the-shoulder': 'Over-the-shoulder shot from behind one person toward the other.',
  'low-angle': 'Low-angle shot looking up at the subject, imposing and heroic.',
  'high-angle': 'High-angle shot looking down on the subject, making them look small.',
  'dutch-angle': 'Dutch angle shot: tilted camera, tense and off-balance.',
};
const DYNAMIC = 'Dynamic composition, expressive acting, strong silhouette.';

export function shotPrompt(shot) {
  return SHOT_TEXT[shot] ?? '';
}
const LANG_NAMES = {
  uz: 'Uzbek (Latin script)', en: 'English', ru: 'Russian', tr: 'Turkish', kk: 'Kazakh', ky: 'Kyrgyz', tg: 'Tajik',
};

export const langName = (code) => LANG_NAMES[code] ?? code;

// pageCountTarget (optional): the comic is long, so the story must carry that many pages.
// story (optional): settings.comic.story; non-default tone/audience/dialogue add lines.
export function buildScriptPrompt(idea, language, panelCountTarget, pageCountTarget, story) {
  const pages = Number(pageCountTarget) > 0 ? Math.round(Number(pageCountTarget)) : Math.max(1, Math.ceil(Number(panelCountTarget) / 4) || 1);
  const extra = [...toneLines(story), ...dialogueLines(story), ...chapterLines(story)];
  return `Write a comic script in ${langName(language)} based on this idea:\n${idea}\n\n`
    + sequelLines(story).join('')
    + `The story must be long enough for about ${panelCountTarget} panels across ${pages} pages, with a clear beginning, middle and end. `
    + 'Write it as many short consecutive scenes, separated by blank lines. Describe each scene briefly and give the characters short dialogue lines. '
    + (extra.length ? `${extra.join(' ')} ` : '')
    + 'Reply with the script text only.';
}

// "Tab writes an idea": a fresh premise from random ingredients, never one of the recent ideas.
export function buildIdeaPrompt({ language, seedText = '', avoid = [], ingredients = {}, story } = {}) {
  const seed = String(seedText ?? '').trim();
  const lines = [
    `Invent one original comic book idea in ${langName(language)}.`,
    `It must be a surprising, specific premise with a clear hook, a named protagonist and a twist, written as ${ideaLength(story)} sentences: the setting, the named protagonist and what they want, the inciting event, the obstacle, and the twist.`,
    'No clichés: no "chosen one", no "it was all a dream", no generic good-versus-evil.',
    `Use these ingredients: genre: ${ingredients.genre}; setting: ${ingredients.setting}; protagonist: ${ingredients.protagonist}; twist: ${ingredients.twist}; tone: ${ingredients.tone}.`,
    ...toneLines(story), // "Ssenariy va g'oya": the chosen tone/audience win over the random one
    ...sequelLines(story).map((x) => x.trim()), // a sequel's idea continues the earlier part
  ];
  if (seed) lines.push(`Start from the user's text below. Keep the user's words and continue or expand them into the full idea:\n${seed}`);
  const recent = (avoid ?? []).filter((x) => typeof x === 'string' && x.trim());
  if (recent.length) lines.push(`Do not repeat these earlier ideas or their premises:\n${recent.map((x) => `- ${x}`).join('\n')}`);
  lines.push('Reply with the idea text only, no title, no quotes.');
  return lines.join('\n');
}

// part (optional): { index, count } when a long script is split in consecutive chunks.
// story (optional): settings.comic.story; dialogue density and words per bubble add a line.
export function buildSplitPrompt(project, part = null, story) {
  const talk = dialogueLines(story);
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
    + '"shot":"' + SHOTS.join('|') + '","emphasis":"low|normal|high","sfx":"<sound effect, max 10 letters>|null",'
    + '"caption":"<narration or inner monologue in ' + lang + '>|null","speakerSide":"left|right|center",'
    + '"dialogue":[{"character":"<name>|null","text":"<in ' + lang + '>","kind":"speech|thought|shout|narration"}]}]}\n'
    + `Produce exactly ${project.panelCountTarget} panels.\n`
    + (part && part.count > 1
      ? `The script below is part ${part.index} of ${part.count} of a longer story: split only this part, ${part.index === 1 ? 'it is the opening' : 'it continues straight from the previous part (no new establishing recap unless the place changes)'}.\n`
      : '')
    + 'Direct the page like a professional comic artist: open with an establishing shot; use an extreme close-up on emotional beats; '
    + 'never give two consecutive panels the same shot; mark exactly one panel per page (about every 4 panels) with "emphasis":"high" for the key moment, others normal or low. '
    + '"sfx" only for real sounds or strong motion (BAM, VUSH, TAQ), at most 1-2 per page, otherwise null. '
    + '"caption" is a short narration box (time, place, inner monologue), otherwise null; a character\'s thoughts stay dialogue lines with kind "thought". '
    + '"speakerSide" is where the first speaker stands in the frame.\n'
    + (talk.length ? `${talk.join(' ')}\n` : '')
    + (story?.chapters && scriptChapters(project.script).length
      ? 'The script has chapter heading lines starting with "##". Give the first panel of each chapter an extra field "chapter":"<that heading without the ##>"; other panels get no "chapter".\n'
      : '')
    + 'Rules for "scene": plain English for an image generator. Describe every visible person by age, look and clothing '
    + '(not by name), plus the setting, the action and the camera framing. No dialogue, no quoted text, no written words or signs.\n'
    + (hasChars
      ? 'Use only the character and location names listed below.\n'
      : 'List every recurring character of the script in "characters" with one consistent English look, and use exactly those names in the panels. Use only the location names listed below.\n')
    + `Characters:\n${chars}\nLocations:\n${locs}\n\nScript:\n${project.script ?? ''}`;
}

export function extractJson(text) {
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

const OPPOSITE = { left: 'right', right: 'left', center: 'right' };
const SIDE_X = { left: 0.02, right: 0.56, center: 0.29 };

// Tails toward the speaker (panel speakerSide for the first speaker, the opposite side for the
// next one) and linked bubbles for consecutive lines of one speaker. Without a speakerSide and
// without links the placement is the original alternating one.
function directBubbles(dialogue, speakerSide) {
  const sides = new Map();
  let next = speakerSide;
  dialogue.forEach((d, i) => {
    if (d.kind === 'narration' || d.kind === 'caption') return;
    const prev = dialogue[i - 1];
    if (prev && d.kind === 'speech' && prev.kind === 'speech' && d.characterId != null && d.characterId === prev.characterId) {
      d.link = true;
      prev.tail = 'none';
    }
    if (!speakerSide) return;
    const key = d.characterId ?? '(narrator)';
    if (!sides.has(key)) { sides.set(key, next); next = OPPOSITE[next] ?? 'left'; }
    if (d.kind === 'speech' && d.tail !== 'none') d.tail = sides.get(key);
    d.side = sides.get(key);
  });
}

function placeBubbles(dialogue, speakerSide = null) {
  directBubbles(dialogue, speakerSide);
  const h = 0.2, w = 0.42;
  let y = 0.02, side = 0;
  let prevBox = null;
  for (const d of dialogue) {
    if (d.kind === 'caption') {
      Object.assign(d, { x: 0, y: 0, w: 0.55, h: 0.13 });
      y = Math.max(y, 0.16);
      continue;
    }
    if (d.kind === 'narration') {
      Object.assign(d, { x: 0.02, y: 0.02, w: 0.96, h: 0.12 });
      y = Math.max(y, 0.16);
      continue;
    }
    let top, x;
    if (d.link && prevBox) {
      top = Math.min(prevBox.y + 0.17, 1 - h);
      x = Math.min(1 - w, prevBox.x + 0.06);
    } else {
      // Clamp so stacked bubbles never leave the panel.
      top = Math.min(y, 1 - h);
      x = d.side ? SIDE_X[d.side] : side ? 0.56 : 0.02;
    }
    Object.assign(d, { x, y: top, w, h });
    delete d.side;
    prevBox = d;
    side ^= 1;
    y = Math.min(top + 0.16, 1 - h);
  }
}

function seedOf(str) {
  let h = 0;
  for (const ch of String(str)) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
  return h;
}

const byName = (list, name) => {
  if (typeof name !== 'string') return null;
  const n = name.trim().toLowerCase();
  return (list ?? []).find((x) => String(x.name).trim().toLowerCase() === n) ?? null;
};

// A split never yields more panels than asked for (and never more than MAX_PANELS).
export const MAX_PANELS = 180; // 30 pages x 6 panels
export function parsePanels(text, project) {
  const data = extractJson(text);
  const raw = Array.isArray(data?.panels) ? data.panels : null;
  if (!raw) throw new Error(PARSE_ERROR);
  const panels = [];
  const target = Number(project.panelCountTarget);
  const limit = Math.min(MAX_PANELS, Number.isInteger(target) && target > 0 ? target : MAX_PANELS);
  for (const p of raw) {
    if (panels.length >= limit) break;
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
    const caption = typeof p.caption === 'string' ? p.caption.trim().slice(0, CAPTION_MAX) : '';
    if (caption) dialogue.unshift({ characterId: null, text: caption, kind: 'caption', x: 0, y: 0, w: 0, h: 0 });
    const speakerSide = SIDES.has(p.speakerSide) ? p.speakerSide : null;
    placeBubbles(dialogue, speakerSide);
    const sfxText = typeof p.sfx === 'string' ? p.sfx.trim() : '';
    const sfx = sfxText ? [placeSfx(dialogue, sfxText, seedOf(p.description + panels.length))].filter(Boolean) : [];
    panels.push({
      id: uid(),
      description: p.description.trim(),
      shot: SHOTS.includes(p.shot) ? p.shot : 'medium',
      emphasis: EMPHASIS.has(p.emphasis) ? p.emphasis : 'normal',
      speakerSide,
      sfx,
      scene: typeof p.scene === 'string' && sanitizeScene(p.scene) ? sanitizeScene(p.scene) : null,
      characterIds,
      locationId: byName(project.locations, p.location)?.id ?? null,
      dialogue,
      imageId: null, provider: null, status: 'empty', error: null,
      ...(typeof p.chapter === 'string' && p.chapter.trim() ? { chapter: p.chapter.trim().slice(0, 80) } : {}), // generate.js validates it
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

// A clause that talks about lettering ("a caption box says…", "SFX: BOOM", "sound effect lines")
// makes the model paint a box with gibberish in it: the whole clause goes.
const LETTERING = /[^.!?\n]*\b(?:captions?|sfx|sound[- ]effects?|onomatopoeia|speech[- ]bubbles?|speech[- ]balloons?|text[- ]box(?:es)?|lettering|subtitles?)\b[^.!?\n]*[.!?]?/gi;

export function sanitizeScene(text) {
  return String(text ?? '')
    .replace(LETTERING, '')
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

// extras (optional, genopts.imageExtras): { style, avoid } free text from the settings.
const styleDetails = (extras) => (extras?.style ? [`Style details: ${extras.style}.`] : []);
const avoidWords = (extras) => (extras?.avoid ? [`Avoid: ${extras.avoid}.`] : []);

// "O'zgartirib qayta chizish": the user's own words for one redraw, e.g. "endi yomg'ir yog'sin".
// One line, lettering clauses dropped (sanitizeScene), no quotes or brackets (FLUX paints quoted
// words as lettering; an apostrophe inside a word stays), at most CHANGE_MAX characters.
export const CHANGE_MAX = 200;
export function cleanChange(text) {
  if (typeof text !== 'string') return '';
  const plain = text.replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/[‘’ʻʼ`]/g, "'")
    .replace(/["“”„«»<>{}[\]\\/|]/g, ' ')
    .replace(/'(?!\p{L})|(?<!\p{L})'/gu, ' '); // quote marks go, the quoted words stay
  return sanitizeScene(plain)
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, CHANGE_MAX)
    .trim()
    .replace(/[.\s]+$/, '');
}

// change (optional): the user's words for this one redraw, added as "Change: ...".
export function buildImagePrompt(panel, project, extras, change) {
  const chars = (panel.characterIds ?? [])
    .map((id) => (project.characters ?? []).find((x) => x.id === id)).filter(Boolean);
  const parts = [WORDLESS, `Style: ${stylePrompt(project.style)}.`, ...styleDetails(extras), DETAIL, ONE_PICTURE];
  if (chars.length) {
    const people = chars.length === 1 ? lookOf(chars[0]) : chars.map((c, i) => `(${i + 1}) ${lookOf(c)}`).join('; ');
    parts.push(`The image shows exactly ${peopleCount(chars.length)}: ${people}.`);
    if (chars.length === 1) parts.push(SINGLE_FIGURE);
  }
  // panel.scene is the English visual description from the split step; dialogue is never used.
  const scene = withoutNames(sanitizeScene(panel.scene || panel.description || ''), project.characters).replace(/[.\s]+$/, '');
  if (scene) parts.push(`Scene: ${scene}.`);
  const loc = (project.locations ?? []).find((l) => l.id === panel.locationId);
  if (loc) parts.push(`Location: ${sanitizeScene(`${loc.name}${loc.description ? ' - ' + loc.description : ''}`)}.`);
  // Camera direction from the split step (legacy panels without a shot are unchanged).
  if (shotPrompt(panel.shot)) parts.push(shotPrompt(panel.shot), DYNAMIC);
  const wanted = cleanChange(change);
  if (wanted) parts.push(`Change: ${wanted}.`);
  parts.push('Leave clear empty space in the upper part of the frame.');
  if (chars.length) parts.push('Keep characters visually consistent.');
  parts.push(ONLY_PROPS);
  parts.push(...avoidWords(extras));
  parts.push(NO_WRITING);
  return parts.join(' ');
}

// One person only: "sheet"/"turnaround" wording made FLUX draw several different people.
export function buildCharacterSheetPrompt(character, style, extras) {
  return [`${WORDLESS} Single character portrait of one person only, full body, front view, standing, centered, plain white background. Style: ${stylePrompt(style)}.`,
    ...styleDetails(extras), `The person: ${lookOf(character)}.`, ...avoidWords(extras), NO_WRITING].join(' ');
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
