// Speech bubbles, captions and connectors: geometry and text layout shared by the DOM (SVG)
// bubbles and the canvas renderer (re-exported by comicmath.js). The lettering options of
// "Komiks ko'rinishi" (outline, padding, line height, alignment, weight, minimum size, tail
// width, shadow, caption font/size/style/italic/border) arrive in `style`; with the defaults
// every bubble is drawn exactly as before.
import { fitText } from './bubbles.js';
import { canRotate, clampRot } from './overlaygeom.js';

export const FONT_FAMILY = 'system-ui, "Segoe UI", Arial, sans-serif';
export const BUBBLE_FONT_WEIGHT = 700;
export const INK = '#1d1d28';
export const BUBBLE_FONTS = {
  comic: FONT_FAMILY,
  sans: 'Arial, sans-serif',
  serif: 'Georgia, serif',
  hand: '"Comic Sans MS", "Segoe Print", cursive',
};
export const FONT_SCALES = { S: 0.85, M: 1, L: 1.2 };
export const FIT_MAX = 32; // lettering size the text fit starts from at scale 1
export const STROKE = 4;
// Smallest bubble/caption lettering in page px (about 10px on screen at a 620px-wide page,
// 13px at 800px); panelfit.js grows a bubble until its text fits at this size.
export const MIN_BUBBLE_FONT = 26;
// A crowded small panel may step its lettering down to this size (the "minimum text size"
// setting raises or lowers it; the default is the original floor).
export const CROWDED_MIN_FONT = 18;
export const BUBBLE_SHADOW = 8; // page px offset of the bubble drop shadow
export const SHADOW_FILL = 'rgba(0,0,0,0.3)';

const lerp = (a, b, t) => a + (b - a) * t;

function shoutPoints(w, h, sw2, spikes = 12) {
  const pts = [];
  for (let i = 0; i < spikes * 2; i++) {
    const a = (Math.PI * i) / spikes - Math.PI / 2;
    const r = i % 2 ? 0.78 : 1;
    pts.push([w / 2 + Math.cos(a) * r * (w / 2 - sw2), h / 2 + Math.sin(a) * r * (h / 2 - sw2)]);
  }
  return pts;
}

// Geometry shared by the DOM (SVG) bubbles and the canvas renderer, in bubble pixels.
// shapes: {type:'rect'|'ellipse'|'poly'|'circle', fill, stroke, lw?, ...}; text: inner box for fitText.
// opts.tail: 'left' (default, the original look) | 'right' | 'center' | 'none' (first of a linked pair).
export const CAPTION_FILL = '#fbf3dc';
const CAPTION_LW = 2;
// Lettering look from "Komiks ko'rinishi" (comicsettings.js comicLook().bubble); the defaults
// draw the original bubbles exactly. radius: percent of the speech bubble's corner radius.
export const DEFAULT_BUBBLE_STYLE = Object.freeze({
  fontFamily: FONT_FAMILY, fontScale: 1, fill: '#ffffff', ink: INK, radius: 100,
  captionFill: CAPTION_FILL, captionInk: INK, captionPos: 'top',
});
// Lettering extras (comicextra.js DEFAULT_LETTER, merged into the style by letterStyle()).
const LETTER = {
  stroke: STROKE, pad: 1, lineHeight: 1.2, align: 'center', bold: true, minFont: CROWDED_MIN_FONT, tailW: 1, shadow: false,
  captionFont: null, captionScale: 1, captionStyle: 'box', captionItalic: true, captionBorder: CAPTION_LW,
};
const styleOf = (style) => ({ ...DEFAULT_BUBBLE_STYLE, ...LETTER, ...style });
const inkOf = (kind, st) => (kind === 'caption' ? st.captionInk : st.ink);

// The style the lettering functions take: the bubble colours/font plus the lettering extras.
export const letterStyle = (look) => ({ ...(look?.bubble ?? {}), ...(look?.letter ?? {}) });

// Normal minimum lettering size and the crowded-panel floor for a style.
export const minFontOf = (style) => Math.max(MIN_BUBBLE_FONT, styleOf(style).minFont);
export const floorFontOf = (style) => styleOf(style).minFont;

const TAILS = { left: [0.2, 0.42, 0.12], right: [0.58, 0.8, 0.88], center: [0.4, 0.6, 0.5] };
// Tail base widened/narrowed around its centre (k = 1: the original tail, untouched).
function tailSpan(tail, k) {
  const [l, r, t] = TAILS[tail] ?? TAILS.left;
  if (k === 1) return [l, r, t];
  const c = (l + r) / 2, half = ((r - l) / 2) * k;
  return [Math.max(0.02, c - half), Math.min(0.98, c + half), t];
}

export function bubbleShape(kind, w, h, { tail = 'left', style } = {}) {
  const st = styleOf(style);
  const lw = st.stroke;
  const sw = lw / 2;
  const white = st.fill;
  const pad = st.pad;
  if (kind === 'narration') {
    return {
      shapes: [{ type: 'rect', x: sw, y: sw, w: w - lw, h: h - lw, r: 0, fill: '#fff1a8', stroke: true, ...(lw !== STROKE ? { lw } : {}) }],
      text: { x: 10 * pad, y: 6 * pad, w: Math.max(1, w - 20 * pad), h: Math.max(1, h - 12 * pad) },
    };
  }
  if (kind === 'caption') {
    const text = { x: 14 * pad, y: 8 * pad, w: Math.max(1, w - 28 * pad), h: Math.max(1, h - 16 * pad) };
    if (st.captionStyle === 'none') return { shapes: [], text };
    const b = st.captionBorder;
    const c = b / 2;
    return {
      shapes: [{ type: 'rect', x: c, y: c, w: w - b, h: h - b, r: 0, fill: st.captionFill, stroke: b > 0, lw: b }],
      text,
    };
  }
  if (kind === 'shout') {
    const [k, k2] = pad === 1 ? [0.2, 0.6] : [0.2 * Math.min(1.5, pad), 1 - 0.4 * Math.min(1.5, pad)];
    return {
      shapes: [{ type: 'poly', points: shoutPoints(w, h, lw), fill: '#fff7d6', stroke: true, ...(lw !== STROKE ? { lw } : {}) }],
      text: { x: w * k, y: h * k, w: Math.max(1, w * k2), h: Math.max(1, h * k2) },
    };
  }
  const th = Math.min(h * 0.2, 40);
  const bh = h - th;
  const own = lw !== STROKE ? { lw } : {};
  if (kind === 'thought') {
    const shapes = [
      { type: 'ellipse', cx: w / 2, cy: bh / 2, rx: w / 2 - sw, ry: bh / 2 - sw, fill: white, stroke: true, ...own },
      { type: 'circle', cx: w * 0.2, cy: bh + th * 0.4, r: Math.max(2, th * 0.3), fill: white, stroke: true, ...own },
      { type: 'circle', cx: w * 0.13, cy: bh + th * 0.82, r: Math.max(2, th * 0.17), fill: white, stroke: true, ...own },
    ];
    const [k, k2] = pad === 1 ? [0.14, 0.72] : [0.14 * Math.min(1.5, pad), 1 - 0.28 * Math.min(1.5, pad)];
    return { shapes, text: { x: w * k, y: bh * k, w: Math.max(1, w * k2), h: Math.max(1, bh * k2) } };
  }
  // speech (default)
  const r = (Math.min(26, bh * 0.3) * st.radius) / 100;
  const inner = Math.max(8, Math.min(w, bh) * 0.06) + r * 0.3;
  const p = pad === 1 ? inner : inner * pad;
  const body = { type: 'rect', x: sw, y: sw, w: w - lw, h: bh - lw, r, fill: white, stroke: true, ...own };
  const text = { x: p, y: p, w: Math.max(1, w - 2 * p), h: Math.max(1, bh - 2 * p) };
  if (tail === 'none') return { shapes: [body], text };
  const [l, rr, t] = tailSpan(tail, st.tailW);
  const L = [w * l, bh - 4];
  const R = [w * rr, bh - 4];
  const T = [w * t, h - sw];
  const edge = (pt, y) => lerp(pt[0], T[0], (y - pt[1]) / (T[1] - pt[1]));
  const y0 = bh - sw;
  const y1 = bh + sw;
  const patch = [[edge(L, y0) + sw, y0], [edge(R, y0) - sw, y0], [edge(R, y1) - sw, y1], [edge(L, y1) + sw, y1]];
  return {
    shapes: [
      { type: 'poly', points: [L, R, T], fill: white, stroke: true, ...own },
      body,
      { type: 'poly', points: patch, fill: white, stroke: false },
    ],
    text,
  };
}

// Font of a dialogue kind: captions are italic regular, everything else bold upright (the
// lettering options can change the caption font/slant and the bubble weight).
export function bubbleFont(kind, style) {
  const st = styleOf(style);
  return kind === 'caption'
    ? { fontStyle: st.captionItalic ? 'italic' : 'normal', fontWeight: 400, fontFamily: st.captionFont ?? st.fontFamily }
    : { fontStyle: 'normal', fontWeight: st.bold ? BUBBLE_FONT_WEIGHT : 400, fontFamily: st.fontFamily };
}

// Largest lettering size the text fit tries first (the font-size settings scale it).
export const fitMax = (style, kind) => {
  const st = styleOf(style);
  return Math.round(FIT_MAX * st.fontScale * (kind === 'caption' ? st.captionScale : 1));
};

// Text fit of a line in its text box: shared by bubbleLayout and panelfit.js.
export function fitLine(d, text, measure, { upper = false, style, min } = {}) {
  const st = styleOf(style);
  const font = bubbleFont(d.kind, style);
  const raw = String(d.text ?? '');
  return fitText(upper ? raw.toUpperCase() : raw, { w: text.w, h: text.h }, (t, px) => measure(t, px, font),
    { max: fitMax(style, d.kind), min, lineHeight: st.lineHeight });
}

// Full layout for one dialogue line inside a panel of panelW x panelH (page pixels).
// measure(text, px, font) -> width; opts.upper: comic uppercase lettering.
export function bubbleLayout(d, panelW, panelH, measure, { upper = false, style } = {}) {
  const st = styleOf(style);
  const w = Math.max(1, d.w * panelW);
  const h = Math.max(1, d.h * panelH);
  const { shapes, text } = bubbleShape(d.kind, w, h, { ...(d.tail ? { tail: d.tail } : {}), style });
  const font = bubbleFont(d.kind, style);
  const target = minFontOf(style);
  const fit = fitLine(d, text, measure, { upper, style, min: Number.isFinite(d.minPx) ? Math.min(target, d.minPx) : target });
  const lh = fit.fontPx * st.lineHeight;
  const top = text.y + (text.h - fit.lines.length * lh) / 2;
  const left = st.align === 'left';
  const lines = fit.lines.map((t, i) => ({ text: t, x: left ? text.x : text.x + text.w / 2, y: top + (i + 0.5) * lh }));
  const out = { x: d.x * panelW, y: d.y * panelH, w, h, shapes, fontPx: fit.fontPx, overflow: fit.overflow, lines, ink: inkOf(d.kind, st), ...font };
  if (left) out.align = 'left';
  // caption style "none": the text alone, outlined in the caption colour so it reads on the picture
  if (d.kind === 'caption' && st.captionStyle === 'none') out.halo = { color: st.captionFill, width: Math.max(3, fit.fontPx * 0.2) };
  if (st.shadow && shapes.length) out.shadow = BUBBLE_SHADOW;
  // the speaking character's lettering colour tints the bubble border (Personajlar; off by default)
  const tint = d.kind !== 'caption' && d.kind !== 'narration' && d.characterId != null ? st.tints?.[d.characterId] : null;
  if (tint) out.borderInk = tint;
  // a caption or narration box turned with its rotate handle (degrees, around the box centre)
  const rot = canRotate(d) ? Math.round(clampRot(Number(d.rot))) : 0;
  if (rot) out.rot = rot;
  return out;
}

// Body centre of a bubble box in panel pixels (speech bodies leave room for the tail).
function bodyCenter(d, pw, ph) {
  const w = d.w * pw, h = d.h * ph;
  const bh = d.kind === 'speech' || d.kind === 'thought' || !d.kind ? h - Math.min(h * 0.2, 40) : h;
  return [d.x * pw + w / 2, d.y * ph + bh / 2];
}

// Bar joining two linked bubbles of one speaker; drawn under both so only the middle shows.
export const CONNECTOR_WIDTH = 18;
export function connectorLayout(a, b, pw, ph) {
  const from = bodyCenter(a, pw, ph), to = bodyCenter(b, pw, ph);
  const dx = to[0] - from[0], dy = to[1] - from[1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * (CONNECTOR_WIDTH / 2), ny = (dx / len) * (CONNECTOR_WIDTH / 2);
  return {
    from, to,
    points: [[from[0] + nx, from[1] + ny], [to[0] + nx, to[1] + ny], [to[0] - nx, to[1] - ny], [from[0] - nx, from[1] - ny]],
  };
}

// Outline width of the connector (the bubble outline setting).
export const connectorStroke = (style) => styleOf(style).stroke;

// Linked pairs inside a panel's dialogue: line i+1 has link: true.
export function linkedPairs(dialogue) {
  const out = [];
  (dialogue ?? []).forEach((d, i) => { if (i > 0 && d?.link) out.push([dialogue[i - 1], d]); });
  return out;
}
