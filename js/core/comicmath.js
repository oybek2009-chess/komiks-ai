import { DEFAULTS } from './defaults.js';
import { INK } from './lettering.js';
import { ROT_MAX } from './overlaygeom.js';

// Bubble and caption geometry lives in lettering.js; re-exported here for existing importers.
export {
  FONT_FAMILY, BUBBLE_FONT_WEIGHT, INK, BUBBLE_FONTS, FONT_SCALES, FIT_MAX, STROKE, MIN_BUBBLE_FONT, CROWDED_MIN_FONT,
  CAPTION_FILL, DEFAULT_BUBBLE_STYLE, bubbleShape, bubbleFont, fitMax, fitLine, bubbleLayout, CONNECTOR_WIDTH, connectorLayout,
  connectorStroke, linkedPairs, letterStyle, minFontOf, floorFontOf, BUBBLE_SHADOW, SHADOW_FILL,
} from './lettering.js';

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
  const off = settings.disabledProviders ?? [];
  const list = (settings.order ?? []).filter((id) => !off.includes(id)).map((id) => providers[id]).filter(Boolean);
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
  const replaces = mode === 'all' && (project.pages ?? []).some((pg) => pg.panels?.length);
  const REPLACE = 'Mavjud kadrlar va rasmlar qayta yaratiladi.';
  if (mode === 'all' && project.reviewBeforeImages) {
    const stop = "Ssenariy kadrlarga bo'linadi va shu yerda to'xtaydi: rasmlar keyin chiziladi.";
    return { count: 0, paid: null, message: replaces ? `${stop}\n${REPLACE}` : stop };
  }
  const count = imageCount(project, mode);
  const writesScript = mode === 'all' && !project.script?.trim();
  const lines = [writesScript ? `Ssenariy yoziladi va ${count} ta rasm chiziladi.` : `${count} ta rasm chiziladi.`];
  if (replaces) lines.push(REPLACE);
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

// Auto framing of a panel image (no manual frame saved): centred, zoom 1, except when the crop
// cuts the top and bottom of the picture (it is taller than the panel's shape): then the focus
// moves up, where faces sit (0.38; 0.42 for close-up shots, whose face fills more of the frame).
const CLOSE_SHOTS = new Set(['close-up', 'extreme-close-up']);
export function autoFrame(imgW, imgH, w, h, shot) {
  const cutsHeight = imgH / imgW > h / w + 1e-9;
  const y = !cutsHeight ? 0.5 : CLOSE_SHOTS.has(shot) ? 0.42 : 0.38;
  return { x: 0.5, y, zoom: 1 };
}

const unit = (v, d) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d);

// Source rect of the image shown in a w x h panel (object-fit: cover, then zoom and pan).
// frame = { x, y, zoom }: x, y in 0..1 place the crop window along the room it has to move
// (0.5 = centre, like CSS object-position), zoom 1..3 (1 = plain cover). Without a frame the
// auto frame is used (shot: the panel's camera shot). The result always lies inside the image.
// Shared by the comic screen and the PNG/PDF export, so both crop identically.
export function frameRect(imgW, imgH, w, h, frame, shot) {
  const f = frame ?? autoFrame(imgW, imgH, w, h, shot);
  const zoom = Number.isFinite(f.zoom) ? Math.min(3, Math.max(1, f.zoom)) : 1;
  const s = Math.max(w / imgW, h / imgH) * zoom;
  const sw = Math.min(imgW, w / s), sh = Math.min(imgH, h / s);
  return { sx: (imgW - sw) * unit(f.x, 0.5), sy: (imgH - sh) * unit(f.y, 0.5), sw, sh };
}

// object-fit: cover source crop, centred.
export function coverRect(imgW, imgH, w, h) {
  return frameRect(imgW, imgH, w, h, { x: 0.5, y: 0.5, zoom: 1 });
}

// ---- Sound effects (drawn by the app, never by the image model) ----
export const SFX_FONT = 'Impact, "Arial Black", "Haettenschweiler", "Franklin Gothic Bold", sans-serif';
export const SFX_WEIGHT = 900;
export const SFX_COLORS = ['#ff6a00', '#ff2d2d', '#ffd400', '#ff8c1a'];
export const SFX_MAX = 12;
// Fill/outline per palette; classic keeps the word's own colour and the ink outline.
export const SFX_PALETTES = {
  classic: null,
  mono: { fill: '#ffffff', outline: '#000000' },
  fire: { fill: '#ffd400', outline: '#c1121f' },
  cool: { fill: '#7fe7ff', outline: '#0b3d91' },
};
const SFX_OVER = 0.08; // how far an SFX may stick out of its panel (fraction)

export function clampRotation(deg, max = 12) {
  const v = Number.isFinite(deg) ? deg : 0;
  return Math.max(-max, Math.min(max, v));
}

const num = (v, d) => (Number.isFinite(v) ? v : d);

export function clampSfx(s) {
  const text = String(s?.text ?? '').trim().toUpperCase().slice(0, SFX_MAX);
  if (!text) return null;
  const w = Math.min(1, Math.max(MIN_W, num(s.w, 0.42)));
  const h = Math.min(0.6, Math.max(MIN_H, num(s.h, 0.2)));
  const x = Math.min(1 + SFX_OVER - w, Math.max(-SFX_OVER, num(s.x, 1 - w)));
  const y = Math.min(1 + SFX_OVER - h, Math.max(-SFX_OVER, num(s.y, 1 - h)));
  return {
    text, x, y, w, h,
    rot: clampRotation(s.rot, s.manual === true ? ROT_MAX : 12), // turned by hand: up to ROT_MAX
    skew: clampRotation(s.skew, 10),
    color: SFX_COLORS.includes(s.color) ? s.color : SFX_COLORS[0],
    ...(s.manual === true ? { manual: true } : {}), // placed by the user: auto-layout leaves it
  };
}

export function normalizeSfxList(list) {
  return Array.isArray(list) ? list.map((s) => (s && typeof s === 'object' ? clampSfx(s) : null)).filter(Boolean) : [];
}

export function moveSfx(start, dx, dy) {
  return clampSfx({ ...start, x: start.x + dx, y: start.y + dy });
}

export function resizeSfx(start, dw, dh) {
  return clampSfx({ ...start, w: start.w + dw, h: start.h + dh });
}

function rand01(seed, salt) {
  let h = (Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) + salt * 0x27d4eb2d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  return ((h ^ (h >>> 12)) >>> 0) / 4294967296;
}

// New SFX in the panel corner opposite the bubbles, slightly overflowing the border.
export function placeSfx(dialogue, text, seed = 0) {
  const boxes = (dialogue ?? []).filter((d) => d && Number.isFinite(d.x) && d.w > 0);
  const cx = boxes.length ? boxes.reduce((k, d) => k + d.x + d.w / 2, 0) / boxes.length : 0.25;
  const cy = boxes.length ? boxes.reduce((k, d) => k + d.y + d.h / 2, 0) / boxes.length : 0.25;
  const w = 0.42, h = 0.2, over = 0.04;
  const x = cx < 0.5 ? 1 - w + over : -over;
  const y = cy < 0.5 ? 1 - h + over : -over;
  const rot = -12 + rand01(seed, 1) * 24;
  const skew = -8 + rand01(seed, 2) * 16;
  const color = SFX_COLORS[Math.floor(rand01(seed, 3) * SFX_COLORS.length)];
  return clampSfx({ text, x, y, w, h, rot: Math.round(rot), skew: Math.round(skew), color });
}

// Font size at which an SFX word, rotated then skewed (and outlined), fits its w x h box
// entirely, so a long word shrinks instead of spilling out. unit: text width per px of font.
export function sfxFontFit(unit, w, h, rot = 0, skew = 0) {
  const a = (Math.abs(Number(rot) || 0) * Math.PI) / 180;
  const sk = Math.abs(Math.tan(((Number(skew) || 0) * Math.PI) / 180));
  const th = 0.9 + 0.14;          // cap height plus the outline, per px of font
  const tw = unit + 0.14 + th * sk; // text plus outline plus the shear of its height
  const W = tw * Math.cos(a) + th * Math.sin(a);
  const H = tw * Math.sin(a) + th * Math.cos(a);
  return Math.max(8, Math.min((0.94 * w) / W, (0.94 * h) / H, h * 0.85));
}

// Canvas/SVG layout of one SFX in panel pixels; the text is centred at (cx, cy) and transformed
// by rotate(rot) then skewX(skew).
// opts (SFX settings): rotate, palette, outline (outline width factor), font (family), depth
// (an offset copy behind the word, in the outline colour).
export function sfxLayout(s, panelW, panelH, measure, { rotate = true, palette = 'classic', outline = 1, font: family = SFX_FONT, depth = false } = {}) {
  const w = s.w * panelW, h = s.h * panelH;
  const font = { fontStyle: 'normal', fontWeight: SFX_WEIGHT, fontFamily: family };
  const unit = Math.max(1e-6, measure(s.text, 100, font) / 100);
  const rot = rotate ? s.rot : 0; // SFX rotate off: drawn level
  const fontPx = sfxFontFit(unit, w, h, rot, s.skew);
  const pal = SFX_PALETTES[palette] ?? null;
  const lw = Math.max(4, fontPx * 0.14);
  const out = {
    text: s.text, cx: s.x * panelW + w / 2, cy: s.y * panelH + h / 2, x: s.x * panelW, y: s.y * panelH, w, h,
    rot, skew: s.skew, fontPx, font: family, weight: SFX_WEIGHT,
    fill: pal?.fill ?? s.color, outline: pal?.outline ?? INK, lineWidth: outline === 1 ? lw : lw * outline,
  };
  if (depth) out.depth = Math.max(3, fontPx * 0.07); // offset (down-right, before rotation) of the 3D copy
  return out;
}

// Steps a generation run goes through (matches generate.js): the script is written only by a
// full run without one, the split only by mode 'all'; sheets and images always.
export function runSteps(project, mode) {
  if (mode !== 'all') return ['characters', 'images'];
  return project.script?.trim() ? ['split', 'characters', 'images'] : ['script', 'split', 'characters', 'images'];
}

const STAGE_LABELS = {
  script: () => 'SSENARIY YOZILMOQDA',
  split: (p) => (p.total > 1 ? `KADRLARGA BO'LINMOQDA ${Math.min(p.total, p.done + 1)}/${p.total}` : "KADRLARGA BO'LINMOQDA"),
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

// Overlay drag gesture: a mouse/pen drag starts after DRAG_SLOP px; on touch a quick move
// scrolls the page and only a LONG_PRESS_MS hold starts the drag.
export const DRAG_SLOP = 6;
export const LONG_PRESS_MS = 300;
export function dragIntent({ dx, dy, ms, touch }) {
  if (ms >= LONG_PRESS_MS) return 'drag';
  if (Math.hypot(dx, dy) < DRAG_SLOP) return 'wait';
  return touch ? 'scroll' : 'drag';
}
