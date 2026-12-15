// Comic script text <-> structured document for the Script screen's formatted view.
// The AI writes loose markdown ("**KADR 1**", "*Ko'rinish:* …", "*Mushuk (hayolida):* "…""),
// parseScriptDoc reads that and its variants; serializeScriptDoc writes one clean plain format:
//
//   SARLAVHA: Tungi sarguzasht
//
//   KADR 1
//   Ko'rinish: Tungi shahar.
//   Mushuk: Salom!
//   Mushuk (xayolida): Yana o'sha tun...
//   SFX: VUSH!
//   Izoh: Bir kuni...
//
// A chapter heading ("## 1-bob: Nomi", chapters.js) belongs to the panel after it (panel.chapter)
// and is written back on its own line right before that panel's KADR line.
//
// parse(serialize(doc)) gives doc back (panels renumbered 1..n).
import { parseChapterLine } from './chapters.js';

export const LINE_KINDS = ['scene', 'dialogue', 'thought', 'sfx', 'caption', 'text'];

const LABEL_OUT = { scene: "Ko'rinish", sfx: 'SFX', caption: 'Izoh' };
const THOUGHT_OUT = 'xayolida';
const DEFAULT_SPEAKER = 'Personaj';

// letters only, lower case: "Ko'rinish" -> "korinish", "SFX (Ovoz effekti)" -> "sfxovozeffekti"
const squash = (s) => s.toLowerCase().replace(/[^a-zа-яёʻ0-9]+/gi, '').replace(/ʻ/g, '');

const SCENE = new Set(['korinish', 'korinishi', 'komezon', 'korinsh', 'tasvir', 'tasviri', 'sahna', 'manzara', 'fon', 'joy', 'scene', 'setting', 'kadrtasviri']);
const isScene = (k) => SCENE.has(k) || /^ko.?ri?ni/.test(k);
const isSfx = (k) => /^(sfx|ovozeffekti|ovoz|tovush|soundeffect|sound)/.test(k);
const isCaption = (k) => /^(izoh|hikoya|hikoyachi|muallif|narrator|narration|caption)/.test(k);
const THOUGHT_RE = /\(\s*(x|h)ayol(ida|da)?\s*\)|\(\s*o['ʻ’`]?ylaydi\s*\)|\(\s*fikrida\s*\)|\(\s*ichida\s*\)|\(\s*thinks?\s*\)|\(\s*thought\s*\)/i;

const HEADER_A = /^(?:kadr|panel|sahifa\s+\d+\s*,?\s*kadr)\s*[#№]?\s*(\d+)\s*[:.)\-–—]?\s*(.*)$/i;
const HEADER_B = /^(\d+)\s*[-–—.)]?\s*(?:kadr|panel)\b\s*[:.\-–—]?\s*(.*)$/i;
const TITLE = /^(?:sarlavha|nomi|nom|title)\s*[:\-–—]\s*(.+)$/i;

// Strips markdown emphasis, heading marks and list bullets.
function plain(line) {
  return line
    .replace(/^\s*(?:#{1,6}\s+|[-•–]\s+|>\s*)/, '')
    .replace(/\*\*|__|\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// "…" / “…” / «…» / '…' around the whole value.
function unquote(s) {
  const t = s.trim();
  const pairs = [['"', '"'], ['“', '”'], ['«', '»'], ['„', '“'], ['„', '”'], ["'", "'"], ['‘', '’']];
  for (const [a, b] of pairs) {
    if (t.length >= 2 && t.startsWith(a) && t.endsWith(b)) {
      const inner = t.slice(a.length, t.length - b.length);
      if (!inner.includes(b) || a !== b) return inner.trim();
    }
  }
  return t;
}

function lineFrom(text) {
  const m = /^([^:]{1,48}?)\s*:\s*(.*)$/.exec(text);
  if (m && !/[.!?…"“”«»]/.test(m[1]) && m[1].trim().split(/\s+/).length <= 5) {
    const label = m[1].trim();
    const value = unquote(m[2]);
    const k = squash(label);
    if (isScene(k)) return { kind: 'scene', text: value };
    if (isSfx(k)) return { kind: 'sfx', text: value };
    if (isCaption(k)) return { kind: 'caption', text: value };
    if (THOUGHT_RE.test(label)) {
      return { kind: 'thought', speaker: label.replace(THOUGHT_RE, '').trim() || DEFAULT_SPEAKER, text: value };
    }
    return { kind: 'dialogue', speaker: label, text: value };
  }
  return { kind: 'text', text: unquote(text) };
}

export function parseScriptDoc(text) {
  const doc = { panels: [] };
  const intro = [];
  let current = null;
  let chapter = null; // a heading waiting for its first panel
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = plain(raw);
    if (!line) continue;
    const ch = parseChapterLine(raw);
    if (ch) { chapter = ch.label; continue; }
    const t = TITLE.exec(line);
    if (t && doc.title === undefined && !current) { doc.title = unquote(t[1]); continue; }
    const h = HEADER_A.exec(line) ?? HEADER_B.exec(line);
    if (h) {
      current = { n: doc.panels.length + 1, lines: [] };
      if (chapter) { current.chapter = chapter; chapter = null; }
      doc.panels.push(current);
      const rest = h[2].trim();
      if (rest) current.lines.push(/:/.test(rest) ? lineFrom(rest) : { kind: 'scene', text: unquote(rest) });
      continue;
    }
    (current ? current.lines : intro).push(lineFrom(line));
  }
  if (chapter) (current ? current.lines : intro).push({ kind: 'text', text: `## ${chapter}` }); // no panel after it
  if (intro.length) doc.intro = intro;
  return doc;
}

const oneLine = (s) => String(s ?? '').replace(/\s*\n\s*/g, ' ').trim();

function lineOut(l) {
  const text = oneLine(l.text);
  if (l.kind === 'dialogue') return `${oneLine(l.speaker) || DEFAULT_SPEAKER}: ${text}`;
  if (l.kind === 'thought') return `${oneLine(l.speaker) || DEFAULT_SPEAKER} (${THOUGHT_OUT}): ${text}`;
  if (LABEL_OUT[l.kind]) return `${LABEL_OUT[l.kind]}: ${text}`;
  return text; // plain text
}

export function serializeScriptDoc(doc) {
  const blocks = [];
  if (doc?.title && oneLine(doc.title)) blocks.push(`SARLAVHA: ${oneLine(doc.title)}`);
  const intro = (doc?.intro ?? []).map(lineOut).filter(Boolean);
  if (intro.length) blocks.push(intro.join('\n'));
  (doc?.panels ?? []).forEach((p, i) => {
    const head = p.chapter && oneLine(p.chapter) ? [`## ${oneLine(p.chapter)}`] : [];
    blocks.push([...head, `KADR ${i + 1}`, ...(p.lines ?? []).map(lineOut).filter((s) => s !== '')].join('\n')); // an empty plain line is dropped
  });
  return blocks.join('\n\n');
}

// AI output in the clean format when it has panels; free-form text is left as it is.
export function cleanScript(text) {
  const doc = parseScriptDoc(text);
  return doc.panels.length ? serializeScriptDoc(doc) : String(text ?? '').trim();
}
