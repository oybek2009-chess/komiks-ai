// Settings screen part "KOMIKS KO'RINISHI": page, panels, lettering, SFX, export and generation
// options with a live mini-page preview drawn by render.js. Autosaves settings.comic (API keys
// are never part of it, nor of its .json export). Text only: no innerHTML.
import { loadSettings, saveSettings } from '../store/settings.js';
import {
  COMIC_DEFAULTS, PAGE_PRESETS, LIMITS, normalizeComicSettings, pageConfig, comicLook,
} from '../core/comicsettings.js';
import { PAGE, setPageConfig, dynamicVariants } from '../core/layout.js';
import { drawPage, measureText } from '../export/render.js';
import { downloadBlob } from '../export/export.js';
import { toast } from './dialogs.js';
import { el } from './common.js';

import { seg, slider, colour, toggle } from './csControls.js';
import { previewPage, previewTemplate, sampleBitmaps } from './csPreview.js';

const clone = (v) => JSON.parse(JSON.stringify(v));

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
      const t = previewTemplate(comic, dynamicVariants(4)[0]?.id ?? 4);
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
      comic[group] = clone(COMIC_DEFAULTS[group]);
      if (group === 'bubble') caps = false;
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
      bind(slider('Sahifadagi kadrlar (DINAMIK)', LIMITS.perPage, 'ta', ...at('panel', 'perPage'))),
      bind(slider('Burchak yumaloqligi (to\'rtburchak kadr)', LIMITS.panelRadius, 'px', ...at('panel', 'radius')))),
    section('PUFAKCHA', 'bubble',
      bind(capsToggle),
      bind(seg('Shrift', [['comic', 'Komiks'], ['sans', 'Sans'], ['serif', 'Serif'], ['hand', "Qo'lyozma"]], ...at('bubble', 'font'))),
      bind(seg('Harf kattaligi', [['S', 'S'], ['M', 'M'], ['L', 'L']], ...at('bubble', 'fontScale'))),
      bind(colour('Pufak foni', ...at('bubble', 'fill'))),
      bind(colour('Matn va chiziq rangi', ...at('bubble', 'ink'))),
      bind(slider('Pufak burchaklari', LIMITS.bubbleRadius, '%', ...at('bubble', 'radius')))),
    section('IZOH', 'caption',
      bind(colour('Izoh foni', ...at('caption', 'fill'))),
      bind(colour('Izoh matni rangi', ...at('caption', 'ink'))),
      bind(seg('Joylashuvi', [['top', 'Tepada'], ['bottom', 'Pastda']], ...at('caption', 'position')))),
    section('SFX', 'sfx',
      bind(toggle('Ovoz effektlarini chizish', ...at('sfx', 'enabled'))),
      bind(seg("O'lchami", [['S', 'S'], ['M', 'M'], ['L', 'L']], ...at('sfx', 'size'))),
      bind(toggle('Qiyshaytirib chizish (burilgan)', ...at('sfx', 'rotate'))),
      bind(seg('Ranglar', [['classic', 'Klassik'], ['mono', 'Oq-qora'], ['fire', 'Olov'], ['cool', 'Sovuq']], ...at('sfx', 'palette')))),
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
      bind(seg('Rasm sifati', [['fast', 'Tez'], ['balanced', 'Muvozanat'], ['best', 'Sifatli']], ...at('gen', 'quality'))),
      bind(toggle("Yangi loyihada avval kadrlarni ko'rib chiqish", ...at('gen', 'review'))),
      bind(seg('Xato bo\'lsa qayta urinish', [[0, '0'], [1, '1'], [2, '2'], [3, '3']], ...at('gen', 'retries')))),
  ];

  const resetAll = el('button', { type: 'button', className: 'cs-reset', textContent: 'Standartga qaytarish' });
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
