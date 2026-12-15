// "Ssenariy va g'oya" options (settings.comic.story) as prompt lines. Each option adds text
// only when it differs from its default, so the default prompts stay exactly as they were.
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
