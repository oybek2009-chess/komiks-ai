export const PAGE = { width: 1600, height: 2263, margin: 48, gutter: 24 };

const OPENAI_SIZES = [
  { width: 1024, height: 1024, aspect: '1:1' },
  { width: 1536, height: 1024, aspect: '3:2' },
  { width: 1024, height: 1536, aspect: '2:3' },
];
const GEMINI_ASPECTS = ['1:1', '3:4', '4:3', '16:9', '9:16'];

function grid(cols, rows) {
  const { width, height, margin, gutter } = PAGE;
  const cw = Math.floor((width - 2 * margin - gutter * (cols - 1)) / cols);
  const ch = Math.floor((height - 2 * margin - gutter * (rows - 1)) / rows);
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push({ x: margin + c * (cw + gutter), y: margin + r * (ch + gutter), w: cw, h: ch });
    }
  }
  return out;
}

export function panelRects(template) {
  switch (template) {
    case 1: return grid(1, 1);
    case 2: return grid(1, 2);
    case 3: {
      const rows = grid(2, 2); // top row cells merged into one wide panel
      const [a, b, , ] = rows;
      const wide = { x: a.x, y: a.y, w: PAGE.width - 2 * PAGE.margin, h: a.h };
      return [wide, rows[2], rows[3]];
    }
    case 4: return grid(2, 2);
    case 6: return grid(2, 3);
    default: throw new Error(`Nomaʼlum shablon: ${template}`);
  }
}

function ratioOf(str) {
  const [a, b] = str.split(':').map(Number);
  return a / b;
}

function nearest(rect, candidates, ratio) {
  const target = Math.log(rect.w / rect.h);
  let best = candidates[0];
  let bestD = Infinity;
  for (const c of candidates) {
    const d = Math.abs(target - Math.log(ratio(c)));
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

function scaleLong(ratio, long = 1024) {
  return ratio >= 1
    ? { width: long, height: Math.round(long / ratio) }
    : { width: Math.round(long * ratio), height: long };
}

export function imageSizeFor(rect, provider) {
  if (provider === 'openai') {
    return { ...nearest(rect, OPENAI_SIZES, (s) => s.width / s.height) };
  }
  if (provider === 'gemini') {
    const aspect = nearest(rect, GEMINI_ASPECTS, ratioOf);
    return { ...scaleLong(ratioOf(aspect)), aspect };
  }
  const { width, height } = scaleLong(rect.w / rect.h);
  return { width, height, aspect: `${width}:${height}` };
}
