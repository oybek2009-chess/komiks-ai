// Chapters of a script: heading lines like "## 1-bob: Nomi" (the "Boblar" setting asks the AI for
// them). The split marks the first panel of each chapter with `chapter` (the heading text) and
// that page shows a chapter title strip (pagedeco.chapterStrip). Pure.

const WORD = "(?:bob|qism|bo['ʻ’`]?lim|chapter|глава|часть)";
const HEAD = new RegExp(`^((\\d{1,2})\\s*[-–]?\\s*${WORD}|${WORD}\\s*(\\d{1,2}))(?![\\p{L}\\p{N}])\\s*[:.\\-–—)]?\\s*(.*)$`, 'iu');
export const CHAPTER_MAX = 60;

// "## 1-bob: Nomi" / "**2-bob. Nomi**" / "Chapter 3: Night" -> { n, title, label }; else null.
export function parseChapterLine(line) {
  const t = String(line ?? '').trim().replace(/^#{1,6}\s*/, '').replace(/\*\*|__|\*/g, '').trim();
  const m = HEAD.exec(t);
  if (!m) return null;
  const head = m[1].replace(/\s*[-–]\s*/, '-').replace(/\s+/g, ' ');
  const title = m[4].replace(/\s+/g, ' ').trim().slice(0, CHAPTER_MAX).trim();
  return { n: Number(m[2] ?? m[3]), title, label: title ? `${head}: ${title}` : head };
}

// Every chapter heading of a script, with its place in the text (0..1).
export function scriptChapters(script) {
  const text = String(script ?? '');
  const out = [];
  let at = 0;
  for (const line of text.split('\n')) {
    const c = parseChapterLine(line);
    if (c) out.push({ ...c, pos: text.length ? at / text.length : 0 });
    at += line.length + 1;
  }
  return out;
}

const numberOf = (hint) => parseChapterLine(hint)?.n ?? Number(/\d{1,2}/.exec(String(hint ?? ''))?.[0] ?? NaN);

// Validates the split's chapter marks against the script's headings: a mark naming a heading
// (in order, each once) keeps that heading's text; anything else goes. When the AI marked none,
// the chapters are spread over the panels by where they sit in the script. Mutates and returns.
export function applyChapters(panels, script) {
  const chapters = scriptChapters(script);
  const marks = panels.map((p) => p.chapter);
  for (const p of panels) delete p.chapter;
  if (!chapters.length || !panels.length) return panels;
  let next = 0, found = 0;
  marks.forEach((hint, i) => {
    if (typeof hint !== 'string' || !hint.trim()) return;
    const k = chapters.findIndex((c, j) => j >= next && c.n === numberOf(hint));
    if (k < 0) return;
    panels[i].chapter = chapters[k].label;
    next = k + 1;
    found++;
  });
  if (found) return panels;
  let last = -1;
  for (const c of chapters) {
    const i = Math.min(panels.length - 1, Math.max(last + 1, Math.round(c.pos * panels.length)));
    if (i <= last) break;
    panels[i].chapter = c.label;
    last = i;
  }
  return panels;
}

// The chapter a page opens (its first marked panel), else null.
export function pageChapter(page) {
  const p = (page?.panels ?? []).find((x) => typeof x?.chapter === 'string' && x.chapter.trim());
  return p ? p.chapter.trim().slice(0, CHAPTER_MAX + 12) : null;
}
