// "O'qish": a full-screen reader for a finished comic. One page at a time (swipe, arrow keys,
// buttons, pinch / double-tap zoom) or "Pastga aylantirish" (webtoon: all pages stacked, only
// those near the viewport rendered). Pages are drawn by render.js, exactly like the export.
import { PAGE, pageSlots } from '../core/layout.js';
import { letterStyle } from '../core/comicmath.js';
import { fitPageOverlays } from '../core/panelfit.js';
import { readerState, navReader, pageCounter, swipeAction, keyAction, lazyWindow, readAloudQueue, zoomStep, speechSynthAvailable } from '../core/reader.js';
import { renderPage, measureText } from '../export/render.js';
import { useComicLook } from '../export/look.js';
import { exportPages } from '../export/export.js';
import { getImage } from '../store/db.js';
import { el, chipGroup } from './common.js';
import { icon, iconButton } from './icons.js';
import { createReadAloud } from './readAloud.js';
import { readerExtras } from './readerExtras.js';

let current = null; // one reader at a time

export function openReader(project, start = 0) {
  current?.close();
  const pages = exportPages(project);
  if (!pages.length) return;
  const { look, caps, comic } = useComicLook(project);
  let state = readerState(pages.length, start);
  let mode = 'page';
  const opener = document.activeElement;

  // rendered pages, by index (canvas promises); far ones are dropped to keep memory low
  const cache = new Map();
  const canvasFor = (i) => {
    if (!cache.has(i)) cache.set(i, renderPage(pages[i], project, { getImage, scale: 1, upper: caps, look, pageNo: i + 1 }));
    return cache.get(i);
  };
  const keepOnly = (first, last) => {
    for (const i of [...cache.keys()]) if (i < first || i > last) { cache.get(i).then((c) => { c.width = c.height = 0; }); cache.delete(i); }
  };

  const sheet = (i) => {
    const s = el('div', { className: 'reader-sheet' });
    s.style.aspectRatio = `${PAGE.width} / ${PAGE.height}`;
    s.dataset.page = String(i);
    return s;
  };
  const fill = (s, i) => {
    if (s.querySelector('canvas')) return;
    canvasFor(i).then((c) => { if (!c.width || s.dataset.page !== String(i) || !s.isConnected) return; c.setAttribute('aria-hidden', 'true'); s.prepend(c); });
  };

  // --- page mode ---
  const pageSheet = sheet(0);
  const zoomBox = el('div', { className: 'reader-zoom' }, pageSheet);
  const prev = iconButton('left', 'Oldingi sahifa', { className: 'reader-side prev', onclick: () => go('prev') });
  const next = iconButton('right', 'Keyingi sahifa', { className: 'reader-side next', onclick: () => go('next') });
  const stage = el('div', { className: 'reader-stage' }, zoomBox, prev, next);
  let zoom = { k: 1, x: 0, y: 0 };
  const setZoom = (z) => {
    zoom = z.k <= 1.01 ? { k: 1, x: 0, y: 0 } : z;
    zoomBox.style.transform = zoom.k === 1 ? '' : `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.k})`;
    stage.classList.toggle('zoomed', zoom.k > 1);
  };

  // --- webtoon mode ---
  const scroller = el('div', { className: 'reader-scroll', hidden: true });
  const slots = pages.map((p, i) => sheet(i));
  scroller.append(...slots);
  function onScroll() {
    const h = slots[0].offsetHeight;
    const w = lazyWindow({ scrollTop: scroller.scrollTop, viewportH: scroller.clientHeight, pageH: h, count: pages.length, margin: 1 });
    for (let i = 0; i < slots.length; i++) {
      if (i >= w.first && i <= w.last) fill(slots[i], i);
      else slots[i].querySelector('canvas')?.remove();
    }
    keepOnly(w.first - 1, w.last + 1);
    const mid = h ? Math.min(pages.length - 1, Math.floor((scroller.scrollTop + scroller.clientHeight / 2) / h)) : 0;
    if (mid !== state.index) { state = navReader(state, mid); counter.textContent = pageCounter(state); speech?.pageChanged(); extras.shown(state.index, false); }
  }
  scroller.addEventListener('scroll', onScroll, { passive: true });

  // --- bar ---
  const counter = el('span', { className: 'reader-count', role: 'status' });
  const closeBtn = iconButton('close', 'Yopish', { onclick: () => close() });
  const modes = chipGroup("O'qish usuli", [['page', 'Varaqlash'], ['scroll', 'Pastga aylantirish']], mode, (m) => setMode(m), { small: true });
  const bar = el('div', { className: 'reader-bar' }, closeBtn, el('h2', { textContent: project.name || 'Komiks' }), counter, modes);

  // --- read aloud (hidden without speechSynthesis) ---
  const hl = el('div', { className: 'reader-hl', hidden: true });
  let speech = null;
  if (speechSynthAvailable(window)) {
    const play = iconButton('play', "Ovozli o'qish", { onclick: () => speech.toggle() });
    const rate = el('select', { className: 'reader-rate' });
    for (const v of [0.75, 1, 1.25, 1.5]) rate.append(el('option', { value: String(v), textContent: `${v}x`, selected: v === 1 }));
    rate.setAttribute('aria-label', "O'qish tezligi");
    rate.onchange = () => speech.setRate(rate.value);
    bar.append(el('div', { className: 'reader-voice' }, play, rate));
    speech = createReadAloud({
      lang: project.language,
      characters: () => project.characters ?? [],
      getQueue: () => queueFor(state.index),
      onLine: (item) => showLine(item),
      nextPage: () => { if (state.index >= state.count - 1) return false; show(state.index + 1, false); return true; },
      onState: (on) => { play.replaceChildren(icon(on ? 'pause' : 'play')); play.setAttribute('aria-label', on ? "To'xtatish" : "Ovozli o'qish"); play.title = play.getAttribute('aria-label'); play.setAttribute('aria-pressed', String(on)); },
    });
    speech.setRate(1);
  }
  function queueFor(i) {
    useComicLook(project); // page geometry for this project
    const slotsOf = pageSlots(pages[i].template);
    const panels = pages[i].panels.slice(0, slotsOf.length);
    const fitted = fitPageOverlays(panels, slotsOf, measureText, { upper: caps, style: letterStyle(look) });
    return readAloudQueue({ panels: panels.map((p, k) => ({ ...p, ...fitted[k] })) }, slotsOf);
  }
  function showLine(item) {
    hl.hidden = !item?.box;
    if (!item?.box) return;
    const host = mode === 'page' ? pageSheet : slots[state.index];
    host.append(hl);
    const b = item.box;
    Object.assign(hl.style, { left: `${(b.x / PAGE.width) * 100}%`, top: `${(b.y / PAGE.height) * 100}%`, width: `${(b.w / PAGE.width) * 100}%`, height: `${(b.h / PAGE.height) * 100}%` });
  }

  const overlay = el('div', { className: 'reader' }, bar, stage, scroller);
  overlay.style.setProperty('--page-ar', String(PAGE.width / PAGE.height));
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', `O'qish: ${project.name || 'Komiks'}`);
  // transition, background, auto-play and page number (Sozlamalar → O'qish)
  const extras = readerExtras({ reader: comic.reader, bg: look.bg, overlay, stage, sheet: pageSheet, bar, canvasFor, getState: () => state, turn: (i) => show(i) });

  // userTurn: the reader turned the page itself (not read aloud), so reading restarts there
  function show(i, userTurn = true) {
    state = navReader(state, i);
    counter.textContent = pageCounter(state);
    if (mode === 'page') {
      setZoom({ k: 1 });
      pageSheet.querySelector('canvas')?.remove();
      pageSheet.dataset.page = String(state.index);
      fill(pageSheet, state.index);
      canvasFor(Math.min(state.index + 1, state.count - 1)); // pre-render the next page
      keepOnly(state.index - 1, state.index + 1);
      prev.disabled = state.index === 0;
      next.disabled = state.index === state.count - 1;
    } else slots[state.index].scrollIntoView({ block: 'start' });
    extras.shown(state.index, mode === 'page');
    if (userTurn) speech?.pageChanged();
  }
  const go = (action) => show(navReader(state, action).index);

  function setMode(m) {
    mode = m;
    stage.hidden = m !== 'page';
    scroller.hidden = m === 'page';
    hl.hidden = true;
    if (m === 'page') { for (const s of slots) s.querySelector('canvas')?.remove(); show(state.index, false); } else {
      pageSheet.querySelector('canvas')?.remove();
      slots[state.index].scrollIntoView({ block: 'start' });
      onScroll();
    }
    speech?.pageChanged();
  }

  // swipe / pinch / pan / double tap on the page
  const pts = new Map();
  let gesture = null, lastTap = 0;
  stage.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    try { stage.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a, b] = [...pts.values()];
    gesture = b ? { pinch: Math.hypot(a.x - b.x, a.y - b.y), k: zoom.k } : { x: e.clientX, y: e.clientY, zx: zoom.x, zy: zoom.y, moved: false };
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId) || !gesture) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const [a, b] = [...pts.values()];
    if (gesture.pinch && b) setZoom({ ...zoom, k: Math.max(1, Math.min(4, (gesture.k * Math.hypot(a.x - b.x, a.y - b.y)) / gesture.pinch)) });
    else if (!gesture.pinch) {
      const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
      if (Math.hypot(dx, dy) > 8) gesture.moved = true;
      if (zoom.k > 1) setZoom({ ...zoom, x: gesture.zx + dx, y: gesture.zy + dy });
    }
  });
  const end = (e) => {
    if (!pts.delete(e.pointerId) || !gesture) return;
    if (gesture.pinch) { if (!pts.size) gesture = null; return; }
    const dx = e.clientX - gesture.x, dy = e.clientY - gesture.y;
    if (zoom.k === 1 && e.type === 'pointerup') { const a = swipeAction(dx, dy); if (a) go(a); }
    if (!gesture.moved && e.type === 'pointerup') {
      const now = e.timeStamp;
      if (now - lastTap < 320) { setZoom({ k: zoomStep(zoom.k), x: 0, y: 0 }); lastTap = 0; } else lastTap = now;
    }
    gesture = null;
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);

  const onKey = (e) => {
    const a = keyAction(e.key);
    if (!a) return;
    if (a === 'close') { e.preventDefault(); close(); return; }
    if (mode !== 'page' || e.target.closest?.('select, input') || (e.key === ' ' && e.target.closest?.('button'))) return;
    e.preventDefault();
    go(a);
  };
  document.addEventListener('keydown', onKey);

  // the rest of the page is inert while reading
  const inert = [...document.body.children].filter((n) => !n.inert && n.id !== 'toasts');
  for (const n of inert) n.inert = true;
  document.body.append(overlay);
  document.body.classList.add('reading');

  function close() {
    speech?.dispose();
    extras.dispose();
    document.removeEventListener('keydown', onKey);
    for (const n of inert) n.inert = false;
    document.body.classList.remove('reading');
    overlay.remove();
    keepOnly(0, -1);
    current = null;
    opener?.focus?.({ preventScroll: true });
  }
  current = { close };
  show(state.index, false);
  extras.start();
  closeBtn.focus();
  return current;
}

export const closeReader = () => current?.close();
