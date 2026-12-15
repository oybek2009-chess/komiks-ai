// Little original preview panels for the Style screen, drawn as SVG by the app (no downloads,
// no AI, no borrowed art). Every preview shows the same scene: a figure on a horizon under a
// sun or moon, rendered in one style's look. Built with createElementNS only.
const NS = 'http://www.w3.org/2000/svg';
const W = 120, H = 90;
let seq = 0;

function s(tag, attrs = {}, ...kids) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
}

function frame(...kids) {
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'style-preview', 'aria-hidden': 'true', focusable: 'false' }, ...kids);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  return svg;
}

// The shared figure: head, torso, legs; x is the centre, y the feet.
function figure(x, y, attrs, scale = 1) {
  const k = scale;
  return s('g', attrs,
    s('circle', { cx: x, cy: y - 34 * k, r: 6 * k }),
    s('path', { d: `M${x - 7 * k} ${y - 27 * k} h${14 * k} l${2 * k} ${16 * k} h${-18 * k} z` }),
    s('path', { d: `M${x - 6 * k} ${y - 11 * k} l${-3 * k} ${11 * k} h${5 * k} l${4 * k} ${-9 * k} l${4 * k} ${9 * k} h${5 * k} l${-3 * k} ${-11 * k} z` }));
}

function manga() {
  const id = `st${++seq}`;
  const lines = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    lines.push(s('line', { x1: 84 + Math.cos(a) * 18, y1: 28 + Math.sin(a) * 18, x2: 84 + Math.cos(a) * 140, y2: 28 + Math.sin(a) * 140, stroke: '#111', 'stroke-width': i % 3 ? 0.6 : 1.4 }));
  }
  return frame(
    s('defs', {}, s('pattern', { id: `${id}d`, width: 4, height: 4, patternUnits: 'userSpaceOnUse' }, s('circle', { cx: 2, cy: 2, r: 0.9, fill: '#111' }))),
    s('rect', { width: W, height: H, fill: '#fff' }),
    s('rect', { width: W, height: 62, fill: `url(#${id}d)`, opacity: 0.55 }),
    ...lines,
    s('circle', { cx: 84, cy: 28, r: 13, fill: '#fff', stroke: '#111', 'stroke-width': 1.5 }),
    s('rect', { y: 62, width: W, height: 28, fill: '#fff' }),
    s('line', { x1: 0, y1: 62, x2: W, y2: 62, stroke: '#111', 'stroke-width': 1.5 }),
    figure(40, 82, { fill: '#111' }));
}

function american() {
  const id = `st${++seq}`;
  return frame(
    s('defs', {}, s('pattern', { id: `${id}b`, width: 5, height: 5, patternUnits: 'userSpaceOnUse' }, s('circle', { cx: 2.5, cy: 2.5, r: 1.3, fill: '#ff3b30' }))),
    s('rect', { width: W, height: H, fill: '#ffd60a' }),
    s('rect', { width: W, height: 62, fill: `url(#${id}b)` }),
    s('circle', { cx: 88, cy: 26, r: 13, fill: '#ff3b30', stroke: '#000', 'stroke-width': 3 }),
    s('rect', { x: -2, y: 62, width: W + 4, height: 30, fill: '#1e5eff', stroke: '#000', 'stroke-width': 3 }),
    figure(42, 82, { fill: '#e10600', stroke: '#000', 'stroke-width': 2.6, 'stroke-linejoin': 'round' }));
}

function cartoon() {
  const id = `st${++seq}`;
  const rays = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    rays.push(s('line', { x1: 90 + Math.cos(a) * 16, y1: 24 + Math.sin(a) * 16, x2: 90 + Math.cos(a) * 22, y2: 24 + Math.sin(a) * 22, stroke: '#ffb703', 'stroke-width': 3, 'stroke-linecap': 'round' }));
  }
  return frame(
    s('defs', {}, s('linearGradient', { id: `${id}g`, x1: 0, y1: 0, x2: 0, y2: 1 },
      s('stop', { offset: 0, 'stop-color': '#a0e7ff' }), s('stop', { offset: 1, 'stop-color': '#ffd6f0' }))),
    s('rect', { width: W, height: H, fill: `url(#${id}g)` }),
    ...rays,
    s('circle', { cx: 90, cy: 24, r: 12, fill: '#ffd166' }),
    s('ellipse', { cx: 30, cy: 80, rx: 70, ry: 26, fill: '#8ee69b' }),
    s('ellipse', { cx: 100, cy: 86, rx: 50, ry: 18, fill: '#6fd38a' }),
    s('ellipse', { cx: 46, cy: 81, rx: 14, ry: 3, fill: '#000', opacity: 0.15 }),
    s('g', { fill: '#ff7aa2' },
      s('circle', { cx: 44, cy: 46, r: 9 }),
      s('rect', { x: 36, y: 55, width: 16, height: 18, rx: 8 }),
      s('rect', { x: 37, y: 70, width: 6, height: 10, rx: 3 }),
      s('rect', { x: 45, y: 70, width: 6, height: 10, rx: 3 })),
    s('circle', { cx: 41, cy: 45, r: 1.4, fill: '#222' }),
    s('circle', { cx: 47, cy: 45, r: 1.4, fill: '#222' }));
}

function realistic() {
  const id = `st${++seq}`;
  return frame(
    s('defs', {},
      s('linearGradient', { id: `${id}s`, x1: 0, y1: 0, x2: 0, y2: 1 },
        s('stop', { offset: 0, 'stop-color': '#5b7083' }), s('stop', { offset: 0.65, 'stop-color': '#c9a27e' }), s('stop', { offset: 1, 'stop-color': '#e8c39e' })),
      s('linearGradient', { id: `${id}g`, x1: 0, y1: 0, x2: 0, y2: 1 },
        s('stop', { offset: 0, 'stop-color': '#55634a' }), s('stop', { offset: 1, 'stop-color': '#2f3a2a' })),
      s('radialGradient', { id: `${id}r` },
        s('stop', { offset: 0, 'stop-color': '#fff4d6' }), s('stop', { offset: 0.35, 'stop-color': '#ffd9a0', 'stop-opacity': 0.8 }), s('stop', { offset: 1, 'stop-color': '#ffd9a0', 'stop-opacity': 0 })),
      s('linearGradient', { id: `${id}f`, x1: 0, y1: 0, x2: 1, y2: 0 },
        s('stop', { offset: 0, 'stop-color': '#2a2522' }), s('stop', { offset: 1, 'stop-color': '#4a403a' }))),
    s('rect', { width: W, height: H, fill: `url(#${id}s)` }),
    s('circle', { cx: 86, cy: 52, r: 26, fill: `url(#${id}r)` }),
    s('path', { d: `M0 60 Q30 54 60 59 T120 57 V90 H0 Z`, fill: `url(#${id}g)` }),
    s('ellipse', { cx: 50, cy: 81, rx: 12, ry: 2, fill: '#000', opacity: 0.35 }),
    figure(44, 81, { fill: `url(#${id}f)` }));
}

function watercolor() {
  const id = `st${++seq}`;
  const blob = (cx, cy, rx, ry, fill, o) => s('ellipse', { cx, cy, rx, ry, fill, opacity: o, filter: `url(#${id}b)` });
  return frame(
    s('defs', {},
      s('filter', { id: `${id}b`, x: '-30%', y: '-30%', width: '160%', height: '160%' }, s('feGaussianBlur', { stdDeviation: 4 })),
      s('filter', { id: `${id}p` },
        s('feTurbulence', { type: 'fractalNoise', baseFrequency: 0.9, numOctaves: 2, seed: 3 }),
        s('feColorMatrix', { values: '0 0 0 0 0.45  0 0 0 0 0.38  0 0 0 0 0.3  0 0 0 0.12 0' }))),
    s('rect', { width: W, height: H, fill: '#f7f0e3' }),
    blob(60, 20, 70, 22, '#8ec5e8', 0.7),
    blob(88, 28, 14, 13, '#f6b26b', 0.9),
    blob(40, 74, 70, 18, '#9bc59d', 0.75),
    blob(100, 80, 40, 14, '#6aa07a', 0.6),
    s('g', { filter: `url(#${id}b)`, opacity: 0.85 }, figure(44, 80, { fill: '#6c4f7c' })),
    figure(44, 80, { fill: '#6c4f7c', opacity: 0.55 }),
    s('rect', { width: W, height: H, filter: `url(#${id}p)` }));
}

function pixel() {
  const P = 6; // one pixel of the picture
  const cells = [];
  const px = (x, y, fill) => cells.push(s('rect', { x: x * P, y: y * P, width: P, height: P, fill }));
  for (let y = 0; y < 15; y++) for (let x = 0; x < 20; x++) {
    px(x, y, y >= 11 ? (y === 11 ? '#3fa34d' : (x + y) % 3 ? '#7a4b2a' : '#5c371d') : y < 4 ? '#4aa3ff' : y < 8 ? '#6cb8ff' : '#9fd0ff');
  }
  for (const [x, y] of [[14, 2], [15, 2], [16, 2], [14, 3], [15, 3], [16, 3], [14, 4], [15, 4], [16, 4]]) px(x, y, '#ffd23f');
  for (const [x, y] of [[13, 3], [17, 3], [15, 1], [15, 5]]) px(x, y, '#ffe680');
  // figure: head, body, legs
  for (const [x, y, c] of [[6, 6, '#f2c194'], [6, 7, '#e63946'], [5, 7, '#e63946'], [7, 7, '#e63946'], [6, 8, '#e63946'], [5, 9, '#1d3557'], [7, 9, '#1d3557'], [5, 10, '#1d3557'], [7, 10, '#1d3557']]) px(x, y, c);
  const grid = [];
  for (let x = 1; x < 20; x++) grid.push(s('line', { x1: x * P, y1: 0, x2: x * P, y2: H, stroke: '#000', 'stroke-opacity': 0.08, 'stroke-width': 0.5 }));
  for (let y = 1; y < 15; y++) grid.push(s('line', { x1: 0, y1: y * P, x2: W, y2: y * P, stroke: '#000', 'stroke-opacity': 0.08, 'stroke-width': 0.5 }));
  const svg = frame(...cells, ...grid);
  svg.setAttribute('shape-rendering', 'crispEdges');
  return svg;
}

function noir() {
  const id = `st${++seq}`;
  return frame(
    s('defs', {},
      s('pattern', { id: `${id}v`, width: 8, height: 8, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(-28)' },
        s('rect', { width: 8, height: 3.2, fill: '#fff' })),
      s('clipPath', { id: `${id}c` }, s('polygon', { points: '30,0 120,0 120,90 70,90' }))),
    s('rect', { width: W, height: H, fill: '#0a0a0a' }),
    s('rect', { width: W, height: H, fill: `url(#${id}v)`, opacity: 0.22, 'clip-path': `url(#${id}c)` }),
    s('circle', { cx: 92, cy: 20, r: 9, fill: '#f2f2f2' }),
    s('rect', { y: 66, width: W, height: 24, fill: '#1a1a1a' }),
    s('polygon', { points: '40,82 50,82 110,90 70,90', fill: '#000' }), // hard diagonal shadow
    figure(44, 82, { fill: '#000', stroke: '#f2f2f2', 'stroke-width': 1.2 }),
    s('line', { x1: 0, y1: 66, x2: W, y2: 66, stroke: '#f2f2f2', 'stroke-width': 1 }));
}

function custom() {
  return frame(
    s('rect', { width: W, height: H, fill: '#141414' }),
    s('rect', { x: 8, y: 8, width: W - 16, height: H - 16, fill: 'none', stroke: '#d4ff1e', 'stroke-width': 1.5, 'stroke-dasharray': '4 4' }),
    s('path', { d: 'M60 30 v30 M45 45 h30', stroke: '#d4ff1e', 'stroke-width': 3, 'stroke-linecap': 'square' }));
}

// Style name (DEFAULTS.styles) -> { draw(), text } ; CUSTOM for the free-text card.
export const STYLE_PREVIEWS = {
  Manga: { draw: manga, text: "Yaponcha uslub: katta ko'zlar, tezlik chiziqlari" },
  'Amerika komiksi': { draw: american, text: "Qalin konturlar, yorqin ranglar, nuqtali soya" },
  Multfilm: { draw: cartoon, text: "Yumaloq shakllar, yumshoq pastel ranglar" },
  Realistik: { draw: realistic, text: "Tabiiy ranglar, silliq yorug'lik va soya" },
  Akvarel: { draw: watercolor, text: "Yumshoq bo'yoq dog'lari, qog'oz teksturasi" },
  'Piksel art': { draw: pixel, text: "Retro o'yinlardagidek yirik piksellar" },
  'Qora-oq noir': { draw: noir, text: "Kuchli kontrast, qattiq soyalar, jalyuzi nuri" },
};
export const CUSTOM_PREVIEW = { draw: custom, text: "Uslubni o'zingiz yozing" };
