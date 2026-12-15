// Settings screen part "KOMIKS KO'RINISHI": page, panels, lettering, captions, SFX, export,
// generation and story options with a live mini-page preview drawn by render.js. Autosaves
// settings.comic (API keys are never part of it, nor of its .json export). Text only: no innerHTML.
import { loadSettings, saveSettings } from '../store/settings.js';
import { COMIC_DEFAULTS, normalizeComicSettings, pageConfig, comicLook, layoutAllow } from '../core/comicsettings.js';
import { PAGE, setPageConfig, dynamicVariants } from '../core/layout.js';
import { drawPage, measureText } from '../export/render.js';
import { downloadBlob } from '../export/export.js';
import { toast } from './dialogs.js';
import { el } from './common.js';
import { comicSections } from './csSections.js';
import { foldable, changedDot } from './settingsNav.js';
import { sectionChanged, rowChanged } from '../core/changed.js';
import { previewPage, previewTemplate, sampleBitmaps } from './csPreview.js';

const clone = (v) => JSON.parse(JSON.stringify(v));

// Section ids and titles (the settings index links to them).
export const COMIC_SECTION_INDEX = [
  ['sahifa', 'Sahifa'], ['kadr', 'Kadr'], ['pufak', 'Pufak'], ['izoh', 'Izoh'], ['sfx', 'SFX'],
  ['eksport', 'Eksport'], ['yaratish', 'Yaratish'], ['ssenariy', "Ssenariy va g'oya"], ['oqish', "O'qish"],
].map(([id, label]) => ({ id, label }));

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
      const t = previewTemplate(comic, dynamicVariants(4, layoutAllow(comic))[0]?.id ?? 4);
      const W = 240, H = Math.round((W * PAGE.height) / PAGE.width);
      canvas.width = W * 2; canvas.height = H * 2; // crisp on high-density screens
      canvas.style.aspectRatio = `${PAGE.width} / ${PAGE.height}`;
      const ctx = canvas.getContext('2d');
      ctx.setTransform((W * 2) / PAGE.width, 0, 0, (H * 2) / PAGE.height, 0, 0);
      drawPage(ctx, previewPage(t), { bitmaps, measure: measureText, upper: caps, look: comicLook(comic), pageNo: 1, guides: true });
    } finally {
      setPageConfig({ ...keep, angle: pageConfig(loadSettings().comic).angle });
    }
  }
  const schedule = () => { clearTimeout(drawTimer); drawTimer = setTimeout(drawPreview, 120); };
  // "changed from the default": a dot per section, data-changed per row (Faqat o'zgartirilganlar)
  const marked = [], dots = [];
  const mark = () => {
    for (const row of marked) row.dataset.changed = String(row.dataset.path === 'caps' ? caps : rowChanged(comic, row.dataset.path));
    for (const { dot, s } of dots) dot.hidden = !(sectionChanged(comic, s.groups) || (s.caps && caps));
  };
  const changed = () => { comic = normalizeComicSettings(comic); for (const s of syncers) s(); mark(); persist(); schedule(); };
  let lastPath = null; // the row being built reads its value through at(): that is its path
  const bind = (control) => {
    syncers.push(control.sync);
    if (lastPath) { control.row.dataset.path = lastPath; marked.push(control.row); }
    lastPath = null;
    return control.row;
  };
  const at = (group, key) => { lastPath = `${group}.${key}`; return [() => comic[group][key], (v) => { comic[group][key] = v; changed(); }]; };

  const capsAt = () => { lastPath = 'caps'; return caps; }; // read while its row is built
  const sections = comicSections({ at, bind, gen: () => comic.gen, caps: capsAt, setCaps: (v) => { caps = v; changed(); } }).map((s, i) => {
    const reset = el('button', { type: 'button', className: 'cs-reset', textContent: '↺ Standart' });
    reset.setAttribute('aria-label', `${s.title}: standart qiymatlar`);
    reset.onclick = () => {
      for (const g of s.groups) comic[g] = clone(COMIC_DEFAULTS[g]);
      if (s.caps) caps = false;
      changed();
    };
    const dot = changedDot();
    dots.push({ dot, s });
    const d = foldable(`c-${s.id}`, [el('span', { className: 'cs-num-h', textContent: `/${String(i + 1).padStart(2, '0')}` }), ` ${s.title}`, dot],
      el('div', { className: 'cs-body' }, ...s.rows, el('div', { className: 'cs-foot' }, reset)), { title: s.title, defaultOpen: i === 0 });
    d.id = `s-c-${s.id}`;
    return d;
  });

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
  mark();
  drawPreview();
  return root;
}
