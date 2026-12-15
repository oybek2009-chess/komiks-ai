import { DEFAULTS } from './defaults.js';
import { fitText } from './bubbles.js';

export const FONT_FAMILY = 'system-ui, "Segoe UI", Arial, sans-serif';
export const BUBBLE_FONT_WEIGHT = 700;
export const INK = '#1d1d28';
export const STROKE = 4;
export const MIN_W = 0.12;
export const MIN_H = 0.08;

export const clamp01 = (v) => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

// Keeps a fractional bubble box inside the panel (0..1) with a minimum size.
export function clampBox(b) {
  const w = Math.min(1, Math.max(MIN_W, Number.isFinite(b.w) ? b.w : MIN_W));
  const h = Math.min(1, Math.max(MIN_H, Number.isFinite(b.h) ? b.h : MIN_H));
  const x = Math.min(1 - w, clamp01(b.x));
  const y = Math.min(1 - h, clamp01(b.y));
  return { x, y, w, h };
}

export const toFraction = (deltaPx, sizePx) => (sizePx > 0 ? deltaPx / sizePx : 0);

export function moveBox(start, dx, dy) {
  return clampBox({ ...start, x: start.x + dx, y: start.y + dy });
}

export function resizeBox(start, dw, dh) {
  const w = Math.min(1 - start.x, Math.max(MIN_W, start.w + dw));
  const h = Math.min(1 - start.y, Math.max(MIN_H, start.h + dh));
  return clampBox({ ...start, w, h });
}

const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// Default box for a new dialogue line; avoids existing boxes when a free slot exists.
export function defaultBubbleBox(existing, kind) {
  if (kind === 'narration') return { x: 0.02, y: 0.02, w: 0.96, h: 0.12 };
  const w = 0.42, h = 0.2;
  const slots = [];
  for (const y of [0.16, 0.38, 0.6, 0.78]) for (const x of [0.02, 0.56]) slots.push({ x, y, w, h });
  const used = existing.filter((d) => d && Number.isFinite(d.x));
  return slots.find((s) => !used.some((u) => overlaps(s, u))) ?? slots[slots.length - 1];
}

// Templates a page can switch to: only those with enough slots for its panels (current always kept).
export function templateOptions(panelCount, current, templates = DEFAULTS.templates) {
  return templates.filter((n) => n >= panelCount || n === current);
}

export function paidProviderFor(settings, providers, mode) {
  if (!settings.askBeforePaid) return null;
  const list = (settings.order ?? []).map((id) => providers[id]).filter(Boolean);
  const configured = list.filter((p) => p.isConfigured(settings));
  const pool = mode === 'allOneProvider' ? configured.slice(0, 1) : configured;
  return pool.find((p) => p.paid) ?? null;
}

// Images a run will draw: panels plus reference sheets for characters without one
// (sheets are skipped only for a single-panel redraw, pass {sheets:false}).
export function imageCount(project, mode, { sheets = true } = {}) {
  const panels = (project.pages ?? []).flatMap((pg) => pg.panels ?? []);
  let n;
  if (mode === 'missing') n = panels.filter((p) => p.status !== 'done').length;
  else if (mode === 'all') n = project.panelCountTarget;
  else n = panels.length;
  if (sheets) n += (project.characters ?? []).filter((c) => !c.refImageId).length;
  return n;
}

// Text for the pre-run confirm dialog.
export function confirmPlan(project, settings, providers, mode) {
  if (mode === 'all' && project.reviewBeforeImages) {
    return { count: 0, paid: null, message: "Ssenariy kadrlarga bo'linadi va shu yerda to'xtaydi: rasmlar keyin chiziladi." };
  }
  const count = imageCount(project, mode);
  const writesScript = mode === 'all' && !project.script?.trim();
  const lines = [writesScript ? `Ssenariy yoziladi va ${count} ta rasm chiziladi.` : `${count} ta rasm chiziladi.`];
  if (mode === 'all' && (project.pages ?? []).some((pg) => pg.panels?.length)) {
    lines.push('Mavjud kadrlar va rasmlar qayta yaratiladi.');
  }
  const paid = paidProviderFor(settings, providers, mode);
  if (paid) lines.push(`${paid.name} pullik — taxminan ${count} ta rasm`);
  return { count, message: lines.join('\n'), paid };
}

// Buttons shown under GENERATSIYA depending on how complete the comic is.
export function runActions(project) {
  const panels = (project.pages ?? []).flatMap((pg) => pg.panels ?? []);
  if (!panels.length) return [];
  const notDone = panels.filter((p) => p.status !== 'done').length;
  if (!notDone) return [];
  if (notDone === panels.length && !panels.some((p) => p.status === 'error')) {
    return [{ mode: 'images', label: 'Rasmlarni chizish' }];
  }
  return [
    { mode: 'missing', label: 'Qolganlarini chizish' },
    { mode: 'allOneProvider', label: 'Hammasini bitta xizmatda qayta chizish' },
  ];
}

// object-fit: cover source crop.
export function coverRect(imgW, imgH, w, h) {
  const s = Math.max(w / imgW, h / imgH);
  const sw = w / s, sh = h / s;
  return { sx: (imgW - sw) / 2, sy: (imgH - sh) / 2, sw, sh };
}

const lerp = (a, b, t) => a + (b - a) * t;

function shoutPoints(w, h, spikes = 12) {
  const pts = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = (Math.PI * i) / spikes - Math.PI / 2;
    const r = i % 2 ? 0.78 : 1;
    pts.push([w / 2 + Math.cos(a) * r * (w / 2 - STROKE), h / 2 + Math.sin(a) * r * (h / 2 - STROKE)]);
  }
  return pts;
}

// Geometry shared by the DOM (SVG) bubbles and the canvas renderer, in bubble pixels.
// shapes: {type:'rect'|'ellipse'|'poly'|'circle', fill, stroke, ...}; text: inner box for fitText.
export function bubbleShape(kind, w, h) {
  const sw = STROKE / 2;
  const white = '#ffffff';
  if (kind === 'narration') {
    return {
      shapes: [{ type: 'rect', x: sw, y: sw, w: w - STROKE, h: h - STROKE, r: 0, fill: '#fff1a8', stroke: true }],
      text: { x: 10, y: 6, w: Math.max(1, w - 20), h: Math.max(1, h - 12) },
    };
  }
  if (kind === 'shout') {
    return {
      shapes: [{ type: 'poly', points: shoutPoints(w, h), fill: '#fff7d6', stroke: true }],
      text: { x: w * 0.2, y: h * 0.2, w: Math.max(1, w * 0.6), h: Math.max(1, h * 0.6) },
    };
  }
  const th = Math.min(h * 0.2, 40);
  const bh = h - th;
  if (kind === 'thought') {
    const shapes = [
      { type: 'ellipse', cx: w / 2, cy: bh / 2, rx: w / 2 - sw, ry: bh / 2 - sw, fill: white, stroke: true },
      { type: 'circle', cx: w * 0.2, cy: bh + th * 0.4, r: Math.max(2, th * 0.3), fill: white, stroke: true },
      { type: 'circle', cx: w * 0.13, cy: bh + th * 0.82, r: Math.max(2, th * 0.17), fill: white, stroke: true },
    ];
    return { shapes, text: { x: w * 0.14, y: bh * 0.14, w: Math.max(1, w * 0.72), h: Math.max(1, bh * 0.72) } };
  }
  // speech (default)
  const L = [w * 0.2, bh - 4];
  const R = [w * 0.42, bh - 4];
  const T = [w * 0.12, h - sw];
  const edge = (p, y) => lerp(p[0], T[0], (y - p[1]) / (T[1] - p[1]));
  const y0 = bh - sw;
  const y1 = bh + sw;
  const patch = [[edge(L, y0) + sw, y0], [edge(R, y0) - sw, y0], [edge(R, y1) - sw, y1], [edge(L, y1) + sw, y1]];
  const r = Math.min(26, bh * 0.3);
  const pad = Math.max(8, Math.min(w, bh) * 0.06) + r * 0.3;
  return {
    shapes: [
      { type: 'poly', points: [L, R, T], fill: white, stroke: true },
      { type: 'rect', x: sw, y: sw, w: w - STROKE, h: bh - STROKE, r, fill: white, stroke: true },
      { type: 'poly', points: patch, fill: white, stroke: false },
    ],
    text: { x: pad, y: pad, w: Math.max(1, w - 2 * pad), h: Math.max(1, bh - 2 * pad) },
  };
}

// Full layout for one dialogue line inside a panel of panelW x panelH (page pixels).
export function bubbleLayout(d, panelW, panelH, measure) {
  const w = Math.max(1, d.w * panelW);
  const h = Math.max(1, d.h * panelH);
  const { shapes, text } = bubbleShape(d.kind, w, h);
  const fit = fitText(String(d.text ?? ''), { w: text.w, h: text.h }, measure);
  const lh = fit.fontPx * 1.2;
  const top = text.y + (text.h - fit.lines.length * lh) / 2;
  const lines = fit.lines.map((t, i) => ({ text: t, x: text.x + text.w / 2, y: top + (i + 0.5) * lh }));
  return { x: d.x * panelW, y: d.y * panelH, w, h, shapes, fontPx: fit.fontPx, overflow: fit.overflow, lines };
}

// Steps a generation run goes through (matches generate.js): the script is written only by a
// full run without one, the split only by mode 'all'; sheets and images always.
export function runSteps(project, mode) {
  if (mode !== 'all') return ['characters', 'images'];
  return project.script?.trim() ? ['split', 'characters', 'images'] : ['script', 'split', 'characters', 'images'];
}

const STAGE_LABELS = {
  script: () => 'SSENARIY YOZILMOQDA',
  split: () => "KADRLARGA BO'LINMOQDA",
  characters: () => 'PERSONAJLAR CHIZILMOQDA',
  images: (p) => `RASMLAR ${p.done}/${p.total}`,
};

// Action-bar label for a progress event, e.g. "4/4 RASMLAR 3/8".
export function stageLabel(progress, steps) {
  const label = STAGE_LABELS[progress.stage];
  if (!label) return String(progress.stage ?? '').toUpperCase();
  const i = steps.indexOf(progress.stage);
  return i < 0 ? label(progress) : `${i + 1}/${steps.length} ${label(progress)}`;
}
