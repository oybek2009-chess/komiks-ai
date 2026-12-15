// Live preview page of "KOMIKS KO'RINISHI": tinted panels with a caption, a speech bubble and an SFX.
import { pageSlots } from '../core/layout.js';

// Sample panels for the preview: tinted blocks with a bubble, a caption and an SFX.
export function previewPage(template) {
  const n = pageSlots(template).length;
  const panels = Array.from({ length: n }, (_, i) => ({
    id: `p${i}`, imageId: `img${i % 4}`,
    dialogue: i === 0 ? [{ kind: 'caption', text: 'Bir kuni kechqurun...', x: 0.05, y: 0.05, w: 0.5, h: 0.14 }]
      : i === 1 ? [{ kind: 'speech', text: 'Salom! Kim bor?', x: 0.08, y: 0.08, w: 0.5, h: 0.24 }] : [],
    sfx: i === n - 1 ? [{ text: 'BAM!', x: 0.5, y: 0.55, w: 0.4, h: 0.3, rot: -8 }] : [],
  }));
  return { template, panels };
}

const TINTS = [['#5b7083', '#e8c39e'], ['#2b3a55', '#8ec5e8'], ['#6c4f7c', '#f6b26b'], ['#2f3a2a', '#9bc59d']];
export function sampleBitmaps() {
  const map = new Map();
  TINTS.forEach(([a, b], i) => {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, a); grad.addColorStop(1, b);
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    map.set(`img${i}`, c);
  });
  return map;
}


// Template the preview uses: the chosen one; with a panel corner radius it must have a
// rectangular panel (dynamic layouts are polygons), so the radius is visible.
export function previewTemplate(comic, dynamicFirst) {
  const t = comic.panel.template === 'dyn' ? dynamicFirst : comic.panel.template;
  return comic.panel.radius > 0 && !pageSlots(t).some((s) => s.rect) ? 4 : t;
}
