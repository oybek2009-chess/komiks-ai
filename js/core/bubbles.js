function breakWord(word, width, fontPx, measure) {
  const parts = [];
  let cur = '';
  for (const ch of word) {
    if (cur && measure(cur + ch, fontPx) > width) {
      parts.push(cur);
      cur = ch;
    } else {
      cur += ch;
    }
  }
  if (cur) parts.push(cur);
  return parts;
}

function wrap(text, width, fontPx, measure) {
  const lines = [];
  let cur = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const tryLine = cur ? `${cur} ${word}` : word;
    if (measure(tryLine, fontPx) <= width) { cur = tryLine; continue; }
    if (cur) { lines.push(cur); cur = ''; }
    if (measure(word, fontPx) <= width) { cur = word; continue; }
    const parts = breakWord(word, width, fontPx, measure);
    cur = parts.pop();
    lines.push(...parts);
  }
  if (cur) lines.push(cur);
  return lines;
}

export function fitText(text, box, measure, { max = 32, min = 10, lineHeight = 1.2 } = {}) {
  let lines = [];
  for (let fontPx = max; fontPx >= min; fontPx--) {
    lines = wrap(text, box.w, fontPx, measure);
    if (lines.length * fontPx * lineHeight <= box.h) return { fontPx, lines, overflow: false };
  }
  return { fontPx: min, lines, overflow: true };
}
