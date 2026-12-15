// "Ssenariy va g'oya" options (settings.comic.story) as prompt lines. Each option adds text
// only when it differs from its default, so the default prompts stay exactly as they were.
import { STORY } from '../core/comicextra.js';

const TONES = {
  funny: 'Tone: funny and light-hearted, with comic timing.',
  drama: 'Tone: dramatic and emotional.',
  adventure: 'Tone: an exciting adventure full of action and discovery.',
  horror: 'Tone: spooky and suspenseful horror, without gore.',
  kids: 'Tone: gentle, warm and safe for young children.',
};
const AUDIENCES = {
  kids: 'Audience: children aged 6-10: simple words, short sentences, no violence.',
  teens: 'Audience: teenagers.',
  adults: 'Audience: adults.',
};
const DIALOGUE = {
  low: 'Use little dialogue: let the pictures tell the story, at most one short line per panel and many silent panels.',
  high: 'Use plenty of dialogue: most panels have two or three lines.',
};

// Sentence count of the idea ("4-5" is the original wording).
export const ideaLength = (story) => story?.ideaLength ?? '4-5';

// Tone and audience lines (idea, script).
export function toneLines(story) {
  const out = [];
  if (TONES[story?.tone]) out.push(TONES[story.tone]);
  if (AUDIENCES[story?.audience]) out.push(AUDIENCES[story.audience]);
  return out;
}

// Dialogue density and the words-per-bubble limit (script, split).
export function dialogueLines(story) {
  const out = [];
  if (DIALOGUE[story?.dialogue]) out.push(DIALOGUE[story.dialogue]);
  if (story?.wordsLimit && Number.isInteger(story.maxWords)) out.push(`Keep every dialogue line short: at most ${story.maxWords} words.`);
  return out;
}

// The story options a project's prompts use: the settings ("Ssenariy va g'oya"), the tone and
// audience a template chose for this project (project.story), and the summary of the previous
// part for a sequel (previous). "Loyiha sozlamalari" (project.overrides) win over the template.
// Bad project values are ignored.
export function projectStory(story, project) {
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const o = obj(project?.overrides);
  const own = { ...obj(project?.story), ...(o.tone ? { tone: o.tone } : {}), ...(o.audience ? { audience: o.audience } : {}) };
  const out = { ...story };
  if (STORY.tone.includes(own.tone)) out.tone = own.tone;
  if (STORY.audience.includes(own.audience)) out.audience = own.audience;
  if (STORY.dialogue.includes(o.dialogue)) out.dialogue = o.dialogue;
  const prev = typeof project?.sequelSummary === 'string' ? project.sequelSummary.trim() : '';
  if (prev) out.previous = prev;
  return out;
}

// Sequel: the earlier part's summary (idea, script).
export function sequelLines(story) {
  return story?.previous
    ? [`This is a sequel: continue the earlier story summarised here, with the same characters, starting after its ending:\n${story.previous}\n`]
    : [];
}

// "Boblar" on: the script marks its chapters with heading lines the app reads (chapters.js).
export function chapterLines(story) {
  return story?.chapters
    ? ['Divide the story into 2-4 chapters. Start each chapter with its own heading line written exactly like "## 1-bob: <chapter title>" (two hashes, the number, -bob, a colon, a short title).']
    : [];
}
