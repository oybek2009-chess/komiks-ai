// "Rasmni avtomatik tekshirish": a free vision model looks at each new panel image and answers
// YES/NO per item; a panel with a YES is drawn once more with a stronger prompt. Pure, except
// that checkedDraw calls the draw / check functions it is given.

const LABELS = { text: 'TEXT', hands: 'HANDS', people: 'PEOPLE' };
// Words a model may use instead of the label (first match after the word counts).
const ALIASES = {
  text: 'text|letters?|lettering|writing|words?',
  hands: 'hands?|fingers?',
  people: 'people|persons?|count',
};

// The people item needs an expected count; a panel without characters skips it.
export const checkItems = (expected) => (expected > 0 ? ['text', 'hands', 'people'] : ['text', 'hands']);

export function checkQuestion(expected) {
  const q = {
    text: 'Does the image contain any written text, letters, numbers or words?',
    hands: 'Does any person have a deformed hand, an extra hand or extra fingers?',
    people: `Does the image show a number of people other than exactly ${expected}?`,
  };
  const items = checkItems(expected);
  return 'Look at this comic panel and answer each question with only YES or NO.\n'
    + items.map((k, i) => `${i + 1}. ${LABELS[k]}: ${q[k]}`).join('\n')
    + '\nReply exactly in this format:\n'
    + items.map((k) => `${LABELS[k]}: YES or NO`).join('\n');
}

const verdict = (w) => w.toLowerCase() === 'yes';

// -> { item: true (YES) | false (NO) | null (no answer found) } for each item asked about.
// Tolerant: "TEXT: no", "**Hands:** Yes", "2) yes", or just "No, no, yes." in order.
export function parseCheckAnswer(text, items) {
  const s = String(text ?? '').replace(/\byes\s*(?:or|\/)\s*no\b/gi, ' '); // an echoed format line
  const out = Object.fromEntries(items.map((k) => [k, null]));
  let found = false;
  for (const k of items) {
    const m = s.match(new RegExp(`\\b(?:${ALIASES[k]})\\b[^a-z0-9\\n]{0,6}\\b(yes|no)\\b`, 'i'));
    if (m) { out[k] = verdict(m[1]); found = true; }
  }
  if (found) return out;
  for (const m of s.matchAll(/(?:^|[\s*])([1-9])\s*[.):-]\s*\**\s*(yes|no)\b/gi)) {
    const k = items[Number(m[1]) - 1];
    if (k && out[k] === null) { out[k] = verdict(m[2]); found = true; }
  }
  if (found) return out;
  const words = [...s.matchAll(/\b(yes|no)\b/gi)].map((m) => m[1]);
  if (words.length === items.length) items.forEach((k, i) => { out[k] = verdict(words[i]); });
  return out;
}

// Stronger prompt lines for the items that failed (put first in the redraw's prompt).
export function emphasisFor(failed, expected) {
  const lines = {
    text: 'Absolutely no text, letters, numbers, signs or writing anywhere in the image.',
    hands: 'Anatomically correct hands: every person has exactly two hands with five fingers each.',
    people: `Exactly ${expected} ${expected === 1 ? 'person' : 'people'} in the image, no other people or background figures.`,
  };
  return failed.map((k) => lines[k]).filter(Boolean);
}

const isAbort = (e) => e?.name === 'AbortError';

// Asks once; -> { failed: [items] } or null when the check failed or the answer is unreadable.
async function ask(check, blob, expected) {
  const items = checkItems(expected);
  let answer;
  try {
    answer = await check(blob, checkQuestion(expected));
  } catch (e) {
    if (isAbort(e)) throw e;
    return null;
  }
  const got = parseCheckAnswer(answer, items);
  if (items.every((k) => got[k] === null)) return null;
  return { failed: items.filter((k) => got[k] === true) };
}

// draw(emphasis) -> { value: Blob, provider }; check(blob, question) -> answer text.
// -> { out, checked: 'ok' | 'redrawn' | 'skipped' }. At most one redraw. After a redraw the image
// with fewer failed items is kept; on a tie or when the second check fails, the second one.
export async function checkedDraw({ draw, check, expected }) {
  const first = await draw([]);
  const v1 = await ask(check, first.value, expected);
  if (!v1) return { out: first, checked: 'skipped' };
  if (!v1.failed.length) return { out: first, checked: 'ok' };
  let second;
  try {
    second = await draw(emphasisFor(v1.failed, expected));
  } catch (e) {
    if (isAbort(e)) throw e;
    return { out: first, checked: 'skipped' }; // the first image stays; the redraw could not run
  }
  const v2 = await ask(check, second.value, expected);
  const keepFirst = v2 && v2.failed.length > v1.failed.length;
  return { out: keepFirst ? first : second, checked: 'redrawn' };
}
