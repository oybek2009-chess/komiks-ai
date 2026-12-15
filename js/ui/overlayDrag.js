// Pointer gestures of the overlays (bubbles, captions, SFX) on the comic screen: drag/resize and
// the rotate handle. Mouse, pen and touch all arrive as pointer events.
import { toFraction, dragIntent, LONG_PRESS_MS } from '../core/comicmath.js';
import { SNAP_PX, pointerAngle, rotateBy } from '../core/overlaygeom.js';
import { el } from './common.js';

// Shared pointer bookkeeping: capture, the end events, and the "dragging" outline.
function follow(e, target, { onMove, onEnd, noScroll = () => false }) {
  try { target.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  const block = (ev) => { if (noScroll() && ev.cancelable) ev.preventDefault(); };
  const EVENTS = ['pointerup', 'pointercancel', 'lostpointercapture'];
  let finished = false;
  function finish() {
    if (finished) return;
    finished = true;
    target.removeEventListener('pointermove', onMove);
    target.removeEventListener('touchmove', block);
    for (const k of EVENTS) target.removeEventListener(k, finish);
    target.classList.remove('dragging');
    onEnd();
  }
  target.addEventListener('pointermove', onMove);
  target.addEventListener('touchmove', block, { passive: false });
  for (const k of EVENTS) target.addEventListener(k, finish);
  return { finish, done: () => finished };
}

// Pointer drag of an overlay inside panelEl. The box itself waits for dragIntent (6px with a
// mouse; a 300ms hold on touch, so a swipe still scrolls the page); a resize handle starts at once.
// apply(start, fx, fy, snap) gets the drag delta as panel fractions and the snap threshold
// ({ tx, ty }: SNAP_PX in panel fractions); onDone() runs after a real drag.
export function trackDrag(e, panelEl, isLocked, snapshot, immediate, apply, onDone) {
  if (isLocked() || e.button > 0) return;
  e.stopPropagation();
  const touch = e.pointerType === 'touch';
  if (!touch || immediate) e.preventDefault();
  const target = e.currentTarget;
  const sx = e.clientX, sy = e.clientY, t0 = performance.now();
  let active = false, start = null, pw = 1, ph = 1;
  const begin = () => {
    active = true;
    pw = panelEl.clientWidth; ph = panelEl.clientHeight;
    start = snapshot();
    target.classList.add('dragging');
  };
  const move = (ev) => {
    if (!active) {
      const intent = dragIntent({ dx: ev.clientX - sx, dy: ev.clientY - sy, ms: performance.now() - t0, touch });
      if (intent === 'scroll') { g.finish(); return; }
      if (intent === 'wait') return;
      begin();
    }
    apply(start, toFraction(ev.clientX - sx, pw), toFraction(ev.clientY - sy, ph), { tx: toFraction(SNAP_PX, pw), ty: toFraction(SNAP_PX, ph) });
  };
  let timer = 0;
  const g = follow(e, target, { onMove: move, onEnd: () => { clearTimeout(timer); if (active) onDone(); }, noScroll: () => active });
  if (immediate) begin();
  else timer = setTimeout(() => { if (!g.done()) begin(); }, LONG_PRESS_MS);
}

// Rotate handle above a box: dragging it turns the box around its centre (whole degrees, flat
// near 0, at most ROT_MAX either way). getRot() -> degrees; setRot(deg) applies and redraws.
export function rotateHandle(box, { isLocked, getRot, setRot, onDone }) {
  const handle = el('div', { className: 'rot-handle', title: 'Burish' });
  handle.setAttribute('aria-hidden', 'true');
  handle.addEventListener('pointerdown', (e) => {
    if (isLocked() || e.button > 0) return;
    e.stopPropagation();
    e.preventDefault();
    const r = box.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const a0 = pointerAngle(cx, cy, e.clientX, e.clientY);
    const start = getRot();
    let moved = false;
    box.classList.add('dragging');
    follow(e, handle, {
      onMove: (ev) => {
        const next = rotateBy(start, a0, pointerAngle(cx, cy, ev.clientX, ev.clientY));
        if (next !== getRot()) { moved = true; setRot(next); }
      },
      onEnd: () => { box.classList.remove('dragging'); if (moved) onDone(); },
      noScroll: () => true,
    });
  });
  return handle;
}
