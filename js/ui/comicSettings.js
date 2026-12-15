// Settings screen part "KOMIKS KO'RINISHI": page, panels, lettering, SFX, export and generation
// options with a live mini-page preview drawn by render.js. Autosaves settings.comic (API keys
// are never part of it, nor of its .json export). Text only: no innerHTML.
import { loadSettings, saveSettings } from '../store/settings.js';
import {
  COMIC_DEFAULTS, PAGE_PRESETS, LIMITS, normalizeComicSettings, pageConfig, comicLook,
} from '../core/comicsettings.js';
import { PAGE, setPageConfig, pageSlots, dynamicVariants } from '../core/layout.js';
import { drawPage, measureText } from '../export/render.js';
import { downloadBlob } from '../export/export.js';
import { toast } from './dialogs.js';
import { el } from './common.js';

const clone = (v) => JSON.parse(JSON.stringify(v));

function seg(label, options, get, set) {
  const group = el('div', { className: 'seg small', role: 'group' });
  group.setAttribute('aria-label', label);
  const buttons = options.map(([value, text]) => {
    const b = el('button', { type: 'button', className: 'chip', textContent: text });
    b.onclick = () => { set(value); sync(); };
    b.dataset.v = JSON.stringify(value);
    return b;
  });
  const sync = () => { for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.v === JSON.stringify(get()))); };
  group.append(...buttons);
  sync();
  return { row: el('div', { className: 'cs-row' }, el('span', { className: 'cs-label', textContent: label }), group), sync };
}

function slider(label, [min, max], unit, get, set) {
  const range = el('input', { type: 'range', min, max, step: 1, value: get() });
  const num = el('input', { type: 'number', min, max, step: 1, value: get(), className: 'cs-num' });
  range.setAttribute('aria-label', label);
  num.setAttribute('aria-label', `${label} (${unit})`);
  const apply = (v) => { set(Number(v)); sync(); };
  range.oninput = () => apply(range.value);
  num.onchange = () => apply(num.value);
  const sync = () => { range.value = get(); num.value = get(); };
  return {
    row: el('div', { className: 'cs-row' }, el('span', { className: 'cs-label', textContent: label }),
      el('div', { className: 'cs-slider' }, range, num, el('span', { className: 'cs-unit', textContent: unit }))),
    sync,
  };
}

function colour(label, get, set) {
  const pick = el('input', { type: 'color', value: get() });
  const hex = el('input', { type: 'text', value: get(), maxLength: 7, spellcheck: false, className: 'cs-hex' });
  pick.setAttribute('aria-label', label);
  hex.setAttribute('aria-label', `${label} (hex)`);
  pick.oninput = () => { set(pick.value); sync(); };
  hex.onchange = () => { if (/^#[0-9a-f]{6}$/i.test(hex.value.trim())) set(hex.value.trim().toLowerCase()); sync(); };
  const sync = () => { pick.value = get(); hex.value = get(); };
  return { row: el('div', { className: 'cs-row' }, el('span', { className: 'cs-label', textContent: label }), el('div', { className: 'cs-colour' }, pick, hex)), sync };
}

function toggle(label, get, set) {
  const box = el('input', { type: 'checkbox', checked: get() });
  box.onchange = () => set(box.checked);
  return { row: el('label', { className: 'check' }, box, el('span', { textContent: label })), sync: () => { box.checked = get(); } };
}

// Sample panels for the preview: tinted blocks with a bubble, a caption and an SFX.
function previewPage(template) {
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
function sampleBitmaps() {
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

// mountComicSettings() -> <section> (autosaves on every change).
export function mountComicSettings() {
  let comic = clone(loadSettings().comic);
  let caps = loadSettings().comicCaps;
  const syncers = [];
  const bitmaps = sampleBitmaps();

  const saved = el('span', { className: 'cs-saved', textContent: 'SAQLANDI ✓', ariaLive: 'polite' });
  saved.setAttribute('aria-live', 'polite');
  let savedTimer = 0, saveTimer = 0, drawTimer = 0;
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        const s = loadSettings();
        saveSettings({ ...s, comic, comicCaps: caps });
        saved.classList.add('on');
        clearTimeout(savedTimer);
        savedTimer = setTimeout(() => saved.classList.remove('on'), 1400);
      } catch { toast("Saqlab bo'lmadi", 'error'); }
    }, 250);
  }

  const canvas = el('canvas', { className: 'cs-canvas', width: 240, height: 340 });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', "Sahifa ko'rinishi namunasi");
  function drawPreview() {
    const keep = { ...PAGE };
    try {
      setPageConfig(pageConfig(comic));
      const t = comic.panel.template === 'dyn' ? (dynamicVariants(4)[0]?.id ?? 4) : comic.panel.template;
      const W = 240, H = Math.round((W * PAGE.height) / PAGE.width);
      canvas.width = W * 2; canvas.height = H * 2; // crisp on high-density screens
      canvas.style.aspectRatio = `${PAGE.width} / ${PAGE.height}`;
      const ctx = canvas.getContext('2d');
      ctx.setTransform((W * 2) / PAGE.width, 0, 0, (H * 2) / PAGE.height, 0, 0);
      drawPage(ctx, previewPage(t), { bitmaps, measure: measureText, upper: caps, look: comicLook(comic) });
    } finally {
      setPageConfig({ ...keep, angle: pageConfig(loadSettings().comic).angle });
    }
  }
  const schedule = () => { clearTimeout(drawTimer); drawTimer = setTimeout(drawPreview, 120); };
  const changed = () => { comic = normalizeComicSettings(comic); for (const s of syncers) s(); persist(); schedule(); };
  const bind = (control) => { syncers.push(control.sync); return control.row; };
  const at = (group, key) => [() => comic[group][key], (v) => { comic[group][key] = v; changed(); }];

  let no = 0;
  function section(title, group, ...rows) {
    const reset = el('button', { type: 'button', className: 'cs-reset', textContent: '↺ Standart' });
    reset.setAttribute('aria-label', `${title}: standart qiymatlar`);
    reset.onclick = () => {
      if (group === 'bubble') caps = false;
      else comic[group] = clone(COMIC_DEFAULTS[group]);
      changed();
    };
    const d = el('details', { className: 'cs-section', open: no === 0 },
      el('summary', {}, el('span', { className: 'cs-num-h', textContent: `/${String(++no).padStart(2, '0')}` }), ` ${title}`),
      el('div', { className: 'cs-body' }, ...rows, el('div', { className: 'cs-foot' }, reset)));
    return d;
  }

  const capsToggle = toggle('Komiks harflari (BOSH HARF)', () => caps, (v) => { caps = v; changed(); });
  const sections = [
    section('SAHIFA', 'page',
      bind(seg("O'lcham", Object.entries(PAGE_PRESETS).map(([k, p]) => [k, p.label]), ...at('page', 'preset'))),
      bind(slider('Chekka', LIMITS.margin, 'px', ...at('page', 'margin'))),
      bind(slider('Kadrlar orasi', LIMITS.gutter, 'px', ...at('page', 'gutter'))),
      bind(seg('Fon', [['white', 'Oq'], ['cream', 'Krem'], ['black', 'Qora'], ['custom', 'Boshqa']], ...at('page', 'bg'))),
      bind(colour('Boshqa fon rangi', ...at('page', 'bgCustom')))),
    section('KADR', 'panel',
      bind(slider('Chegara qalinligi', LIMITS.border, 'px', ...at('panel', 'border'))),
      bind(colour('Chegara rangi', ...at('panel', 'borderColor'))),
      bind(seg('Qiyalik', [['flat', 'Tekis 0°'], ['mid', "O'rtacha"], ['sharp', 'Keskin ×1.5']], ...at('panel', 'angle'))),
      bind(seg('Standart shablon', [['dyn', 'DINAMIK'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [6, '6']], ...at('panel', 'template'))),
      bind(slider('Sahifadagi kadrlar (DINAMIK)', LIMITS.perPage, 'ta', ...at('panel', 'perPage')))),
    section('PUFAKCHA', 'bubble', bind(capsToggle)),
    section('SFX', 'sfx',
      bind(toggle('Ovoz effektlarini chizish', ...at('sfx', 'enabled'))),
      bind(seg("O'lchami", [['S', 'S'], ['M', 'M'], ['L', 'L']], ...at('sfx', 'size')))),
    section('EKSPORT', 'export',
      bind(seg('PNG masshtabi', [[1, '1×'], [2, '2×'], [3, '3×']], ...at('export', 'pngScale'))),
      (() => {
        const input = el('input', { type: 'text', value: comic.export.filename, spellcheck: false });
        input.setAttribute('aria-label', 'Fayl nomi shabloni');
        input.onchange = () => { comic.export.filename = input.value; changed(); };
        syncers.push(() => { if (document.activeElement !== input) input.value = comic.export.filename; });
        return el('label', { className: 'field' }, el('span', { textContent: 'Fayl nomi: {nom} {sana} {sahifa}' }), input,
          el('span', { className: 'muted', textContent: "PDF sahifasi tanlangan o'lchamga mos keladi." }));
      })()),
    section('GENERATSIYA', 'gen',
      bind(seg('Rasm sifati', [['fast', 'Tez'], ['balanced', 'Muvozanat'], ['best', 'Sifatli']], ...at('gen', 'quality')))),
  ];

  const resetAll = el('button', { type: 'button', className: 'cs-reset', textContent: 'Hammasini tiklash' });
  resetAll.onclick = () => { comic = clone(COMIC_DEFAULTS); caps = false; changed(); };
  const exportBtn = el('button', { type: 'button', className: 'cs-reset', textContent: 'Eksport .json' });
  exportBtn.onclick = () => downloadBlob(new Blob([JSON.stringify({ format: 'komiks-ai-comic-settings', comic, comicCaps: caps }, null, 2)], { type: 'application/json' }), 'komiks-sozlamalar.json');
  const file = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  const importBtn = el('button', { type: 'button', className: 'cs-reset', textContent: 'Import .json', onclick: () => file.click() });
  file.onchange = async () => {
    const f = file.files?.[0];
    file.value = '';
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || data.format !== 'komiks-ai-comic-settings') throw new Error('format');
      comic = normalizeComicSettings(data.comic); // only the comic block; keys are never read from a file
      caps = typeof data.comicCaps === 'boolean' ? data.comicCaps : caps;
      changed();
      toast('Sozlamalar yuklandi', 'ok');
    } catch { toast("Fayl mos emas", 'error'); }
  };

  const root = el('section', { className: 'card settings-card comic-settings' },
    el('div', { className: 'cs-head' }, el('h2', { textContent: "Komiks ko'rinishi" }), saved),
    el('div', { className: 'cs-layout' },
      el('div', { className: 'cs-sections' }, ...sections,
        el('div', { className: 'cs-tools' }, resetAll, exportBtn, importBtn, file)),
      el('div', { className: 'cs-preview' }, canvas, el('span', { className: 'cs-preview-label', textContent: 'NAMUNA' }))));
  root.querySelector('h2').dataset.num = 'K';
  drawPreview();
  return root;
}
