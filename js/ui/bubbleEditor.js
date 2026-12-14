import { bubbleLayout, moveBox, resizeBox, toFraction, defaultBubbleBox, FONT_FAMILY, BUBBLE_FONT_WEIGHT, INK, STROKE } from '../core/comicmath.js';
import { measureText } from '../export/render.js';
import { el } from './common.js';
import { iconButton } from './icons.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

function shapeNode(s) {
  const common = { fill: s.fill, stroke: s.stroke ? INK : 'none', 'stroke-width': STROKE, 'stroke-linejoin': 'round' };
  if (s.type === 'rect') return svgEl('rect', { ...common, x: s.x, y: s.y, width: s.w, height: s.h, rx: s.r, ry: s.r });
  if (s.type === 'ellipse') return svgEl('ellipse', { ...common, cx: s.cx, cy: s.cy, rx: s.rx, ry: s.ry });
  if (s.type === 'circle') return svgEl('circle', { ...common, cx: s.cx, cy: s.cy, r: s.r });
  return svgEl('polygon', { ...common, points: s.points.map((p) => p.join(',')).join(' ') });
}

// SVG with the same geometry/text layout the canvas renderer draws.
export function bubbleSvg(layout) {
  const svg = svgEl('svg', { viewBox: `0 0 ${layout.w} ${layout.h}`, preserveAspectRatio: 'none', width: '100%', height: '100%' });
  svg.style.overflow = 'hidden';
  svg.style.display = 'block';
  for (const s of layout.shapes) svg.append(shapeNode(s));
  for (const l of layout.lines) {
    const t = svgEl('text', {
      x: l.x, y: l.y, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: INK,
      'font-size': layout.fontPx, 'font-weight': BUBBLE_FONT_WEIGHT, 'font-family': FONT_FAMILY,
    });
    t.textContent = l.text;
    svg.append(t);
  }
  return svg;
}

// Draggable, resizable bubble over a panel. Box values are fractions of the panel (0..1).
// panelEl: the positioned panel element; rect: page-pixel size of the panel.
export function mountBubble(panelEl, d, rect, { isLocked, onChange }) {
  const box = el('div', { className: 'bubble' });
  const handle = el('div', { className: 'bubble-handle', title: "O'lchamini o'zgartirish" });
  box.append(handle);

  function draw() {
    Object.assign(box.style, { left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.w * 100}%`, height: `${d.h * 100}%` });
    box.firstChild?.tagName === 'svg' && box.firstChild.remove();
    box.prepend(bubbleSvg(bubbleLayout(d, rect.w, rect.h, measureText)));
  }

  function track(e, apply) {
    if (isLocked()) return;
    e.preventDefault();
    e.stopPropagation();
    const pw = panelEl.clientWidth, ph = panelEl.clientHeight;
    const start = { x: d.x, y: d.y, w: d.w, h: d.h };
    const sx = e.clientX, sy = e.clientY;
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const move = (ev) => {
      Object.assign(d, apply(start, toFraction(ev.clientX - sx, pw), toFraction(ev.clientY - sy, ph)));
      draw();
    };
    const up = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', up);
      target.removeEventListener('pointercancel', up);
      target.removeEventListener('lostpointercapture', up);
      onChange();
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', up);
    target.addEventListener('lostpointercapture', up);
  }

  box.addEventListener('pointerdown', (e) => track(e, moveBox));
  handle.addEventListener('pointerdown', (e) => track(e, resizeBox));
  draw();
  panelEl.append(box);
  return box;
}

const KINDS = [['speech', 'Gap'], ['thought', "O'y"], ['shout', 'Baqiriq'], ['narration', 'Muallif']];

// Modal editing a panel's description and dialogue lines; calls onSave() after applying.
export function openPanelEditor(project, panel, onSave) {
  const lines = (panel.dialogue ?? []).map((d) => ({ ...d }));
  const overlay = el('div', { className: 'overlay' });
  const dialog = el('div', { className: 'dialog wide', role: 'dialog' });
  dialog.setAttribute('aria-modal', 'true');
  const desc = el('textarea', { rows: 3, value: panel.description ?? '' });
  const list = el('div', { className: 'lines' });

  function speakerSelect(line) {
    const sel = el('select');
    sel.append(el('option', { value: '', textContent: 'Hikoyachi', selected: line.characterId == null }));
    for (const c of project.characters ?? []) sel.append(el('option', { value: c.id, textContent: c.name || '(nomsiz)', selected: line.characterId === c.id }));
    sel.onchange = () => { line.characterId = sel.value || null; };
    return sel;
  }

  function drawLines() {
    list.replaceChildren();
    lines.forEach((line, i) => {
      const text = el('textarea', { rows: 2, value: line.text, placeholder: 'Matn' });
      text.oninput = () => { line.text = text.value; };
      const kind = el('select');
      for (const [v, t] of KINDS) kind.append(el('option', { value: v, textContent: t, selected: line.kind === v }));
      kind.onchange = () => { line.kind = kind.value; };
      const del = iconButton('trash', "O'chirish", { className: 'danger', onclick: () => { lines.splice(i, 1); drawLines(); } });
      list.append(el('div', { className: 'line' }, text, el('div', { className: 'row' }, kind, speakerSelect(line), del)));
    });
  }

  const add = el('button', {
    className: 'add-line', textContent: "+ Qator qo'shish",
    onclick: () => {
      const box = defaultBubbleBox(lines, 'speech');
      lines.push({ characterId: null, text: '', kind: 'speech', ...box });
      drawLines();
    },
  });
  const close = () => { document.removeEventListener('keydown', onKey); overlay.remove(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const save = el('button', {
    className: 'primary', textContent: 'Saqlash',
    onclick: () => {
      panel.description = desc.value.trim();
      panel.dialogue = lines.filter((l) => l.text.trim()).map((l) => ({ ...l, text: l.text.trim() }));
      close();
      onSave();
    },
  });
  drawLines();
  dialog.append(
    el('h2', { textContent: 'Kadrni tahrirlash' }),
    el('label', { className: 'field' }, el('span', { textContent: 'Tavsif (rasm uchun)' }), desc),
    el('h2', { textContent: 'Dialoglar' }), list, add,
    el('div', { className: 'actions' }, el('button', { textContent: 'Bekor qilish', onclick: close }), save));
  overlay.append(dialog);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);
  document.body.append(overlay);
  desc.focus();
}
