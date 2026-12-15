// "Rasmni joylash" on the comic screen: the panel <img> laid out from the same source rect
// render.js draws (frameRect), and the pan/zoom editor that saves panel.frame.
import { frameRect, autoFrame } from '../core/comicmath.js';
import { normalizeFrame } from '../core/project.js';
import { el } from './common.js';

// The <img> is laid out from the same source rect render.js draws (frameRect), as percentages
// of the panel box, so the screen and the PNG/PDF crop identically.
export function placeImage(img, panel, rect, frame = panel.frame) {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  if (!iw || !ih) return null;
  const r = frameRect(iw, ih, rect.w, rect.h, frame, panel.shot);
  Object.assign(img.style, {
    objectFit: 'fill', maxWidth: 'none', right: 'auto', bottom: 'auto',
    width: `${(iw / r.sw) * 100}%`, height: `${(ih / r.sh) * 100}%`,
    left: `${(-r.sx / r.sw) * 100}%`, top: `${(-r.sy / r.sh) * 100}%`,
  });
  return r;
}

// Drag the picture to pan, slider to zoom (1..3), "Avtomatik" to reset. Saved as
// panel.frame = { x, y, zoom }; export reads the same frame. save(): persists the project.
// -> { open(p, host, img, panel, rect), close() }
export function createFraming(save) {
  let closeFraming = null;
  function open(p, host, img, panel, rect) {
    closeFraming?.();
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (!iw || !ih) return;
    let f = { ...(panel.frame ?? autoFrame(iw, ih, rect.w, rect.h, panel.shot)) };
    const apply = () => placeImage(img, panel, rect, f);
    const commit = () => { panel.frame = normalizeFrame(f); save(); };
    const surface = el('div', { className: 'pframe-drag' });
    surface.setAttribute('aria-hidden', 'true');
    let drag = null;
    surface.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      surface.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, f: { ...f } };
    });
    surface.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const r = frameRect(iw, ih, rect.w, rect.h, drag.f, panel.shot);
      const box = surface.getBoundingClientRect();
      // the picture follows the pointer: the crop window moves the other way
      const roomX = iw - r.sw, roomY = ih - r.sh;
      const dx = ((e.clientX - drag.x) * r.sw) / Math.max(1, box.width);
      const dy = ((e.clientY - drag.y) * r.sh) / Math.max(1, box.height);
      f = {
        ...f,
        x: roomX > 0 ? Math.min(1, Math.max(0, drag.f.x - dx / roomX)) : f.x,
        y: roomY > 0 ? Math.min(1, Math.max(0, drag.f.y - dy / roomY)) : f.y,
      };
      apply();
    });
    const end = (e) => { if (drag && e.pointerId === drag.id) { drag = null; commit(); } };
    surface.addEventListener('pointerup', end);
    surface.addEventListener('pointercancel', end);
    const zoom = el('input', { type: 'range', min: 1, max: 3, step: 0.05, value: f.zoom });
    zoom.setAttribute('aria-label', 'Kattalashtirish');
    zoom.oninput = () => { f = { ...f, zoom: Number(zoom.value) }; apply(); };
    zoom.onchange = commit;
    const auto = el('button', { type: 'button', textContent: 'Avtomatik', onclick: () => {
      delete panel.frame;
      f = autoFrame(iw, ih, rect.w, rect.h, panel.shot);
      zoom.value = String(f.zoom);
      placeImage(img, panel, rect);
      save();
    } });
    const done = el('button', { type: 'button', className: 'primary', textContent: 'Tayyor', onclick: () => closeFraming?.() });
    const bar = el('div', { className: 'pframe-bar', role: 'group' }, el('span', { textContent: 'Zoom' }), zoom, auto, done);
    bar.setAttribute('aria-label', 'Rasmni joylash');
    bar.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeFraming?.(); });
    host.append(surface);
    p.append(bar);
    p.classList.add('framing');
    zoom.focus({ preventScroll: true });
    closeFraming = () => {
      closeFraming = null;
      surface.remove();
      bar.remove();
      p.classList.remove('framing');
    };
  }
  return { open, close: () => closeFraming?.() };
}
