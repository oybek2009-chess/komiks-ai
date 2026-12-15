// Reader ("O'qish") logic, pure so it can be tested: page navigation, swipe/key mapping, the
// webtoon lazy window, the read-aloud queue and voice choice, and Web Share detection.

const clampIndex = (i, count) => Math.max(0, Math.min(Math.max(0, count - 1), Math.trunc(i) || 0));

export const readerState = (count, index = 0) => ({ index: clampIndex(index, count), count: Math.max(0, count | 0) });

// action: 'next' | 'prev' | 'first' | 'last' | a page index. Unknown actions keep the state.
export function navReader(s, action) {
  const to = typeof action === 'number' ? action
    : { next: s.index + 1, prev: s.index - 1, first: 0, last: s.count - 1 }[action];
  if (to === undefined) return s;
  return { ...s, index: clampIndex(to, s.count) };
}

export const pageCounter = (s) => `${s.count ? s.index + 1 : 0} / ${s.count}`;

// A horizontal swipe of at least `min` px (and more sideways than vertical) turns the page.
export function swipeAction(dx, dy, min = 50) {
  if (Math.abs(dx) < min || Math.abs(dx) < Math.abs(dy) * 1.2) return null;
  return dx < 0 ? 'next' : 'prev';
}

const KEYS = { ArrowRight: 'next', PageDown: 'next', ' ': 'next', ArrowLeft: 'prev', PageUp: 'prev', Home: 'first', End: 'last', Escape: 'close' };
export const keyAction = (key) => KEYS[key] ?? null;

// Double tap: zoomed in -> back to 1x, else 2x.
export const zoomStep = (scale) => (scale > 1.01 ? 1 : 2);

// Webtoon mode: pages stacked with height pageH and `gap` between them. Returns the inclusive
// range of page indices to render: the ones in the viewport plus `margin` pages on each side.
export function lazyWindow({ scrollTop = 0, viewportH = 0, pageH = 0, gap = 0, count = 0, margin = 1 }) {
  if (count <= 0) return { first: 0, last: -1 };
  if (!(pageH > 0)) return { first: 0, last: count - 1 };
  const step = pageH + gap;
  const top = Math.max(0, Math.min(scrollTop, count * step - gap - viewportH)); // never past the end
  const first = Math.floor(top / step) - margin;
  const last = Math.floor((top + Math.max(0, viewportH)) / step) + margin;
  return { first: clampIndex(first, count), last: clampIndex(last, count) };
}

const isCaption = (d) => d?.kind === 'caption' || d?.kind === 'narration';
const num = (v) => (Number.isFinite(v) ? v : 0);
const ROW = 0.1; // bubbles whose tops are this close (share of the panel) read as one row

// Lines in reading order: top to bottom by rows, left to right inside a row.
function readingOrder(items) {
  const byY = [...items].sort((a, b) => num(a.d.y) - num(b.d.y));
  const out = [];
  let row = [];
  for (const it of byY) {
    if (row.length && num(it.d.y) - num(row[0].d.y) > ROW) { out.push(...row.sort((a, b) => num(a.d.x) - num(b.d.x))); row = []; }
    row.push(it);
  }
  return out.concat(row.sort((a, b) => num(a.d.x) - num(b.d.x)));
}

// The lines read aloud for one page, in panel order; inside a panel the captions come first,
// then the bubbles in reading order. With slots, box is the line's box in page px.
export function readAloudQueue(page, slots = null) {
  const out = [];
  (page?.panels ?? []).forEach((panel, p) => {
    const lines = (panel.dialogue ?? []).map((d, line) => ({ d, line })).filter(({ d }) => String(d?.text ?? '').trim());
    const ordered = [...readingOrder(lines.filter(({ d }) => isCaption(d))), ...readingOrder(lines.filter(({ d }) => !isCaption(d)))];
    const r = slots?.[p]?.box;
    for (const { d, line } of ordered) {
      out.push({
        panel: p, line, text: String(d.text).trim(), caption: isCaption(d), characterId: d.characterId ?? null,
        box: r ? { x: r.x + num(d.x) * r.w, y: r.y + num(d.y) * r.h, w: num(d.w) * r.w, h: num(d.h) * r.h } : null,
      });
    }
  });
  return out;
}

// The voice for the project language ('uz' matches uz-UZ / uz_UZ), or null for the default.
export function pickVoice(voices, lang) {
  const code = String(lang ?? '').toLowerCase();
  if (!code || !Array.isArray(voices)) return null;
  return voices.find((v) => String(v?.lang ?? '').toLowerCase().replace('_', '-').split('-')[0] === code) ?? null;
}

export const RATE = { min: 0.75, max: 1.5 };
export function clampRate(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(RATE.min, Math.min(RATE.max, n)) : 1;
}

export const speechSynthAvailable = (win) => typeof win?.speechSynthesis?.speak === 'function'
  && typeof win.SpeechSynthesisUtterance === 'function';

// Web Share with files (phones): navigator.share plus a canShare that accepts these files.
export function canShareFiles(nav, files) {
  if (typeof nav?.share !== 'function' || typeof nav?.canShare !== 'function' || !files?.length) return false;
  try { return !!nav.canShare({ files }); } catch { return false; }
}
export function shareSupported(nav, FileCtor = globalThis.File) {
  if (typeof FileCtor !== 'function') return false;
  try { return canShareFiles(nav, [new FileCtor(['x'], 'komiks.pdf', { type: 'application/pdf' })]); } catch { return false; }
}
