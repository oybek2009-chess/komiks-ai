import {
  bubbleLayout, moveBox, resizeBox, defaultBubbleBox, INK, STROKE,
  connectorLayout, linkedPairs, sfxLayout, moveSfx, resizeSfx, placeSfx, clampSfx, SFX_MAX,
  DEFAULT_BUBBLE_STYLE, connectorStroke, SHADOW_FILL,
} from '../core/comicmath.js';
import { snapBox, canRotate } from '../core/overlaygeom.js';
import { measureText, sfxOptions, DEFAULT_LOOK } from '../export/render.js';
import { el } from './common.js';
import { iconButton } from './icons.js';
import { trackDrag, rotateHandle } from './overlayDrag.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

function shapeNode(s, ink = INK) {
  const common = { fill: s.fill, stroke: s.stroke ? ink : 'none', 'stroke-width': s.lw ?? STROKE, 'stroke-linejoin': 'round' };
  if (s.type === 'rect') return svgEl('rect', { ...common, x: s.x, y: s.y, width: s.w, height: s.h, rx: s.r, ry: s.r });
  if (s.type === 'ellipse') return svgEl('ellipse', { ...common, cx: s.cx, cy: s.cy, rx: s.rx, ry: s.ry });
  if (s.type === 'circle') return svgEl('circle', { ...common, cx: s.cx, cy: s.cy, r: s.r });
  return svgEl('polygon', { ...common, points: s.points.map((p) => p.join(',')).join(' ') });
}

// SVG with the same geometry/text layout the canvas renderer draws.
export function bubbleSvg(layout) {
  const svg = svgEl('svg', { viewBox: `0 0 ${layout.w} ${layout.h}`, preserveAspectRatio: 'none', width: '100%', height: '100%' });
  svg.style.overflow = layout.shadow ? 'visible' : 'hidden';
  svg.style.display = 'block';
  if (layout.shadow) {
    // bubble drop shadow (render.js drawBubble draws the same shapes moved down-right)
    const g = svgEl('g', { transform: `translate(${layout.shadow} ${layout.shadow})` });
    for (const s of layout.shapes) if (s.stroke || s.type !== 'poly') g.append(shapeNode({ ...s, fill: SHADOW_FILL, stroke: false }));
    svg.append(g);
  }
  for (const s of layout.shapes) svg.append(shapeNode(s, layout.borderInk ?? layout.ink));
  for (const l of layout.lines) {
    const t = svgEl('text', {
      x: l.x, y: l.y, 'text-anchor': layout.align === 'left' ? 'start' : 'middle', 'dominant-baseline': 'central', fill: layout.ink ?? INK,
      'font-size': layout.fontPx, 'font-weight': layout.fontWeight, 'font-family': layout.fontFamily, 'font-style': layout.fontStyle,
      ...(layout.halo ? { stroke: layout.halo.color, 'stroke-width': layout.halo.width, 'stroke-linejoin': 'round', 'paint-order': 'stroke' } : {}),
    });
    t.textContent = l.text;
    svg.append(t);
  }
  return svg;
}

// Draggable, resizable bubble over a panel. Box values are fractions of the panel (0..1).
// panelEl: the positioned panel element; rect: page-pixel size of the panel.
// constrain(d) -> box keeps it inside the panel polygon (panelfit.js).
// snap: { xs, ys } edge lines (fractions) a dragged edge snaps to within SNAP_PX.
// Captions and narration also get a rotate handle (d.rot, drawn the same by render.js).
// Touch screens have no hover: the tapped bubble/SFX becomes "active" and only it shows its handles.
let activeWatch = false;
function watchActive() {
  if (activeWatch || typeof document === 'undefined') return;
  activeWatch = true;
  document.addEventListener('pointerdown', (e) => {
    const hit = e.target?.closest?.('.bubble, .sfx') ?? null;
    for (const x of document.querySelectorAll('.bubble.active, .sfx.active')) if (x !== hit) x.classList.remove('active');
    hit?.classList.add('active');
  }, true);
}

export function mountBubble(panelEl, d, rect, { isLocked, onChange, onMove = () => {}, upper = false, style, constrain = () => ({}), snap = null }) {
  const box = el('div', { className: 'bubble' });
  watchActive();
  const handle = el('div', { className: 'bubble-handle', title: "O'lchamini o'zgartirish" });
  box.append(handle);

  function draw() {
    const layout = bubbleLayout(d, rect.w, rect.h, measureText, { upper, style });
    Object.assign(box.style, {
      left: `${d.x * 100}%`, top: `${d.y * 100}%`, width: `${d.w * 100}%`, height: `${d.h * 100}%`,
      transform: layout.rot ? `rotate(${layout.rot}deg)` : '',
    });
    box.firstChild?.tagName === 'svg' && box.firstChild.remove();
    box.prepend(bubbleSvg(layout));
  }

  const track = (e, apply, resize) => trackDrag(e, panelEl, isLocked, () => ({ ...d }), resize,
    (start, fx, fy, t) => {
      Object.assign(d, apply(start, fx, fy));
      if (snap) Object.assign(d, snapBox(d, { ...snap, ...t, resize }));
      Object.assign(d, constrain(d));
      draw(); onMove();
    }, onChange);
  box.addEventListener('pointerdown', (e) => track(e, moveBox, false));
  handle.addEventListener('pointerdown', (e) => track(e, resizeBox, true));
  if (canRotate(d)) {
    box.classList.add('can-rotate');
    box.append(rotateHandle(box, { isLocked, getRot: () => d.rot ?? 0, setRot: (v) => { if (v) d.rot = v; else delete d.rot; draw(); }, onDone: onChange }));
  }
  draw();
  panelEl.append(box);
  return box;
}

// Bars joining linked bubbles (same SVG geometry as render.js drawConnector); redraw() after moves.
export function mountConnectors(panelEl, panel, rect, style = DEFAULT_BUBBLE_STYLE) {
  const svg = svgEl('svg', { viewBox: `0 0 ${rect.w} ${rect.h}`, preserveAspectRatio: 'none', class: 'connectors' });
  svg.setAttribute('aria-hidden', 'true');
  function redraw() {
    svg.replaceChildren(...linkedPairs(panel.dialogue).map(([a, b]) => svgEl('polygon', {
      points: connectorLayout(a, b, rect.w, rect.h).points.map((p) => p.join(',')).join(' '),
      fill: style.fill, stroke: style.ink, 'stroke-width': connectorStroke(style) ?? STROKE, 'stroke-linejoin': 'round',
    })));
  }
  redraw();
  panelEl.append(svg);
  return redraw;
}

// SVG of one SFX in its own box (text centred, rotate then skewX, like render.js drawSfx).
export function sfxSvg(l) {
  const svg = svgEl('svg', { viewBox: `0 0 ${l.w} ${l.h}`, preserveAspectRatio: 'none', width: '100%', height: '100%' });
  svg.style.overflow = 'visible';
  svg.style.display = 'block';
  const word = (dx, fill) => {
    const t = svgEl('text', {
      x: dx, y: dx, transform: `translate(${l.w / 2} ${l.h / 2}) rotate(${l.rot}) skewX(${l.skew})`,
      'text-anchor': 'middle', 'dominant-baseline': 'central', fill, stroke: l.outline,
      'stroke-width': l.lineWidth, 'stroke-linejoin': 'round', 'paint-order': 'stroke',
      'font-size': l.fontPx, 'font-weight': l.weight, 'font-family': l.font,
    });
    t.textContent = l.text;
    return t;
  };
  if (l.depth) svg.append(word(l.depth, l.outline)); // 3D depth: a solid copy behind, offset down-right
  svg.append(word(0, l.fill));
  return svg;
}

// Draggable, resizable sound effect; may stick out of the panel a little.
// constrain(s) -> s keeps it inside the page and the panel's allowed overflow.
// snap: { xs, ys } as for bubbles; with SFX rotation on (look.sfxRotate) a rotate handle turns it.
export function mountSfx(panelEl, s, rect, { isLocked, onChange, constrain = (v) => v, look = {}, snap = null }) {
  const box = el('div', { className: 'sfx' });
  box.setAttribute('aria-label', `Ovoz effekti: ${s.text}`);
  watchActive();
  const handle = el('div', { className: 'bubble-handle', title: "O'lchamini o'zgartirish" });
  box.append(handle);
  function draw() {
    Object.assign(box.style, { left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: `${s.w * 100}%`, height: `${s.h * 100}%` });
    box.firstChild?.tagName === 'svg' && box.firstChild.remove();
    box.prepend(sfxSvg(sfxLayout(s, rect.w, rect.h, measureText, sfxOptions({ ...DEFAULT_LOOK, ...look }))));
  }
  const track = (e, apply, resize) => trackDrag(e, panelEl, isLocked, () => ({ ...s }), resize,
    (start, fx, fy, t) => {
      const next = apply(start, fx, fy);
      Object.assign(s, constrain({ ...(snap ? snapBox(next, { ...snap, ...t, resize }) : next), manual: true }));
      draw();
    }, onChange);
  box.addEventListener('pointerdown', (e) => track(e, moveSfx, false));
  handle.addEventListener('pointerdown', (e) => track(e, resizeSfx, true));
  if (look.sfxRotate !== false) {
    box.classList.add('can-rotate');
    box.append(rotateHandle(box, { isLocked, getRot: () => s.rot ?? 0, setRot: (v) => { Object.assign(s, constrain({ ...s, rot: v, manual: true })); draw(); }, onDone: onChange }));
  }
  draw();
  panelEl.append(box);
  return box;
}

// Open panel editors; closed when the comic screen is disposed or the route changes.
const openEditors = new Set();
export function closePanelEditors() { for (const close of [...openEditors]) close(); }

const KINDS = [['speech', 'Gap'], ['thought', "O'y"], ['shout', 'Baqiriq'], ['narration', 'Muallif'], ['caption', 'Izoh']];

// Modal editing a panel's description and dialogue lines; calls onSave() after applying.
export function openPanelEditor(project, panel, onSave) {
  const lines = (panel.dialogue ?? []).map((d) => ({ ...d }));
  const effects = (panel.sfx ?? []).map((s) => ({ ...s }));
  const sfxList = el('div', { className: 'lines' });
  function drawSfxRows() {
    sfxList.replaceChildren(...effects.map((s, i) => {
      const text = el('input', { type: 'text', value: s.text, maxLength: SFX_MAX, placeholder: 'BAM!' });
      text.setAttribute('aria-label', 'Ovoz effekti matni');
      text.oninput = () => { s.text = text.value; };
      const del = iconButton('trash', "O'chirish", { className: 'danger', onclick: () => { effects.splice(i, 1); drawSfxRows(); } });
      return el('div', { className: 'line sfx-line' }, el('div', { className: 'row' }, text, del));
    }));
  }
  const addSfx = el('button', {
    type: 'button', className: 'add-line', textContent: "+ Ovoz effekti (SFX)",
    onclick: () => { effects.push(placeSfx(lines, 'BAM!', effects.length + lines.length * 7 + 1)); drawSfxRows(); },
  });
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
  const close = () => {
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', close);
    openEditors.delete(close);
    overlay.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const save = el('button', {
    className: 'primary', textContent: 'Saqlash',
    onclick: () => {
      panel.description = desc.value.trim();
      panel.dialogue = lines.filter((l) => l.text.trim()).map((l) => ({ ...l, text: l.text.trim() }));
      // a removed line breaks its link; the first line can never be linked
      panel.dialogue.forEach((l, i) => {
        if (l.link && (i === 0 || panel.dialogue[i - 1].characterId !== l.characterId)) delete l.link;
        if (l.tail === 'none' && !panel.dialogue[i + 1]?.link) delete l.tail;
      });
      panel.sfx = effects.map(clampSfx).filter(Boolean);
      close();
      onSave();
    },
  });
  drawLines();
  drawSfxRows();
  dialog.append(
    el('h2', { textContent: 'Kadrni tahrirlash' }),
    el('label', { className: 'field' }, el('span', { textContent: 'Tavsif (rasm uchun)' }), desc),
    el('h2', { textContent: 'Dialoglar' }), list, add,
    el('h2', { textContent: 'Ovoz effektlari' }), sfxList, addSfx,
    el('div', { className: 'actions' }, el('button', { textContent: 'Bekor qilish', onclick: close }), save));
  overlay.append(dialog);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', close);
  openEditors.add(close);
  document.body.append(overlay);
  desc.focus();
}
