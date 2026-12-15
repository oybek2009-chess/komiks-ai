import {
  loadSettings, saveSettings, normalizeOrder, exportSettings, importSettings, resetSettings, PAGE_COUNT_LIMITS, topChanged, mergeSettings,
} from '../store/settings.js';
import { DEFAULTS } from '../core/defaults.js';
import { toast, confirmDialog } from './dialogs.js';
import { el, screenTitle, subline, applyMotionSetting, applyTheme } from './common.js';
import { icon, iconButton } from './icons.js';
import { puterSignIn, puterSignOut, puterStatus } from '../ai/providers/puter.js';
import { savePuterConsent } from './puterConsent.js';
import { mountComicSettings, COMIC_SECTION_INDEX } from './comicSettings.js';
import { foldable, sectionIndex, searchBox, changedDot } from './settingsNav.js';
import { hint } from './csControls.js';
import { downloadBlob } from '../export/export.js';

import { PROVIDER_LABELS as LABELS, PROVIDER_NOTES } from '../ai/routes.js';

const lab = (row, label) => { row.dataset.label = label; return row; };
const field = (label, control) => lab(el('label', { className: 'field' }, el('span', { textContent: label }), control), label);
const check = (label, box) => lab(el('label', { className: 'check' }, box, el('span', { textContent: label })), label);

let sectionNo = 0;
let dots = {}; // section id -> its "changed" dot
// A top-level card whose body folds away (open/closed remembered); id: jump-link target.
const section = (id, title, ...children) => {
  const h = el('h2', { textContent: title });
  h.dataset.num = String(++sectionNo).padStart(2, '0');
  dots[id] = changedDot();
  const d = foldable(id, [h, dots[id]], el('div', { className: 'fold-body' }, ...children), { className: 'fold', title, defaultOpen: true });
  return el('section', { className: 'card settings-card', id: `s-${id}` }, d);
};

export function render(container) {
  const s = loadSettings();
  sectionNo = 0;
  dots = {};
  const form = el('form', { className: 'settings' });
  form.addEventListener('submit', (e) => e.preventDefault());

  // --- keys
  const keyInputs = {};
  const keys = [];
  for (const p of ['gemini', 'openai', 'pollinations']) {
    const input = el('input', { type: 'password', value: s.keys[p], autocomplete: 'off', spellcheck: false });
    keyInputs[p] = input;
    const toggle = iconButton('eye', "Ko'rsatish");
    toggle.setAttribute('aria-pressed', 'false');
    toggle.onclick = () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      const label = show ? 'Yashirish' : "Ko'rsatish";
      toggle.setAttribute('aria-label', label);
      toggle.title = label;
      toggle.setAttribute('aria-pressed', String(show));
      toggle.replaceChildren(icon(show ? 'eyeOff' : 'eye'));
    };
    const label = p === 'pollinations' ? `${LABELS[p]} token (ixtiyoriy)` : `${LABELS[p]} kaliti`;
    keys.push(field(label, el('div', { className: 'key-row' }, input, toggle)));
  }
  const keysCard = section('keys', 'API kalitlari', ...keys,
    el('p', { className: 'muted', textContent: 'Kalitlar faqat shu brauzerda saqlanadi va sozlamalar eksportiga kirmaydi.' }));

  // --- proxy
  const proxyInput = el('input', { type: 'url', value: s.proxyUrl, placeholder: 'https://...workers.dev', autocomplete: 'off', spellcheck: false });
  const server = section('server', 'Server',
    hint(field('Server manzili (proxy)', proxyInput), "Bepul Komiks serveri (Cloudflare Worker) manzili"),
    el('p', { className: 'muted', textContent: "Bo'sh qoldirilsa standart server ishlatiladi" }));

  // --- order and on/off per provider (a provider switched off is skipped by the chain)
  let order = normalizeOrder(s.order);
  const off = new Set(s.disabledProviders);
  const orderBox = el('ol', { className: 'order' });
  const onOff = (p) => {
    const box = el('input', { type: 'checkbox', checked: !off.has(p), className: 'order-on' });
    box.setAttribute('aria-label', `${LABELS[p]}: yoqilgan`);
    box.title = "O'chirilsa, bu xizmat ishlatilmaydi";
    box.onchange = () => { if (box.checked) off.delete(p); else off.add(p); box.closest('li')?.classList.toggle('off', !box.checked); };
    return box;
  };
  function drawOrder(focusKey) {
    orderBox.replaceChildren();
    const movable = order.filter((p) => p !== 'pollinations');
    movable.forEach((p, i) => {
      const up = iconButton('up', `${LABELS[p]}: yuqoriga`, { disabled: i === 0 });
      const down = iconButton('down', `${LABELS[p]}: pastga`, { disabled: i === movable.length - 1 });
      const move = (d, key) => { const m = [...movable]; [m[i], m[i + d]] = [m[i + d], m[i]]; order = [...m, 'pollinations']; drawOrder(key); };
      up.onclick = () => move(-1, `${p}:up`);
      down.onclick = () => move(1, `${p}:down`);
      up.dataset.key = `${p}:up`;
      down.dataset.key = `${p}:down`;
      orderBox.append(lab(el('li', { className: off.has(p) ? 'off' : '' }, el('span', { className: 'grip', ariaHidden: 'true' }, '⋮⋮'),
        el('span', { className: 'num', textContent: String(i + 1) }), el('span', { className: 'name', textContent: LABELS[p] },
          ...(PROVIDER_NOTES[p] ? [el('small', { className: 'order-note', textContent: ` — ${PROVIDER_NOTES[p]}` })] : [])), onOff(p), up, down), `${LABELS[p]} provayder`));
    });
    orderBox.append(lab(el('li', { className: `pinned${off.has('pollinations') ? ' off' : ''}` }, el('span', { className: 'grip', ariaHidden: 'true' }),
      el('span', { className: 'num', textContent: String(movable.length + 1) }),
      el('span', { className: 'name', textContent: `${LABELS.pollinations} (doim oxirida)` }), onOff('pollinations')), 'Pollinations provayder'));
    // keep keyboard focus on the moved row's button (or its sibling when it became disabled)
    if (focusKey) {
      const b = orderBox.querySelector(`[data-key="${focusKey}"]`);
      (b && !b.disabled ? b : b?.parentElement.querySelector('button:not(:disabled)'))?.focus();
    }
  }
  drawOrder();
  const orderCard = section('order', 'Provayderlar tartibi', orderBox,
    el('p', { className: 'muted', textContent: "Keyin: Puter (faqat barcha bepul yo'llar limiti tugaganda, roziligingiz bilan), oxirida Pollinations. Belgisi olingan xizmat ishlatilmaydi." }));

  // --- Puter ("user pays"): its script loads only after the user connects
  const puterOn = el('input', { type: 'checkbox', checked: s.puter.enabled });
  const puterState = el('span', { className: 'puter-state' });
  const puterBtn = el('button', { type: 'button' });
  async function drawPuter() {
    const cur = loadSettings().puter;
    const connected = cur.consent && await puterStatus();
    puterState.textContent = connected ? 'ULANGAN' : 'ULANMAGAN';
    puterState.classList.toggle('on', connected);
    puterBtn.textContent = connected ? 'Chiqish' : 'Ulanish';
    puterBtn.onclick = async () => {
      puterBtn.disabled = true;
      try {
        if (connected) { await puterSignOut(); savePuterConsent(false); toast("Puter'dan chiqildi", 'ok'); }
        else { await puterSignIn(); savePuterConsent(true); toast("Puter ulandi", 'ok'); }
      } catch { toast("Puter'ga ulanib bo'lmadi", 'error'); }
      puterBtn.disabled = false;
      drawPuter();
    };
  }
  puterOn.onchange = () => {
    const cur = loadSettings();
    saveSettings({ ...cur, puter: { ...cur.puter, enabled: puterOn.checked } });
  };
  drawPuter();
  const puterCard = section('puter', 'Puter',
    lab(el('div', { className: 'row puter-row' }, el('span', { textContent: 'Holat:' }), puterState, puterBtn), 'Puter holat ulanish'),
    check('Bepul limit tugaganda Puter orqali davom etish', puterOn),
    el('p', { className: 'muted', textContent: "Rasmlar sizning bepul Puter hisobingizdan chiziladi. Puter skripti faqat ulanganingizdan keyin yuklanadi." }));

  // --- models
  const modelInputs = {};
  const models = section('models', 'Modellar');
  const modelsBody = models.querySelector('.fold-body');
  for (const p of ['gemini', 'openai', 'pollinations']) {
    modelInputs[p] = {};
    const row = el('div', { className: 'model-row' });
    for (const k of Object.keys(s.models[p])) {
      const input = el('input', { type: 'text', value: s.models[p][k], spellcheck: false });
      modelInputs[p][k] = input;
      row.append(field(`${LABELS[p]} — ${k === 'text' ? 'matn' : 'rasm'}`, input));
    }
    modelsBody.append(row);
  }

  // --- general: language, paid, defaults of new projects, behaviour, settings file
  const g = s.general;
  const lang = el('select', {});
  for (const [v, t] of [['uz', "O'zbekcha"], ['ru', 'Ruscha'], ['en', 'Inglizcha']]) lang.append(el('option', { value: v, textContent: t, selected: v === s.language }));
  const paid = el('input', { type: 'checkbox', checked: s.askBeforePaid });
  const style = el('select', {});
  for (const v of DEFAULTS.styles) style.append(el('option', { value: v, textContent: v, selected: v === g.defaultStyle }));
  const pages = el('input', { type: 'number', min: PAGE_COUNT_LIMITS[0], max: PAGE_COUNT_LIMITS[1], value: g.defaultPages, className: 'cs-num' });
  const confirmDel = el('input', { type: 'checkbox', checked: g.confirmDelete });
  const ideaTab = el('input', { type: 'checkbox', checked: g.ideaTab });
  const motion = el('input', { type: 'checkbox', checked: g.reduceMotion });
  const theme = el('select', {});
  for (const [v, t] of [['dark', "Qorong'i"], ['light', "Yorug'"], ['system', 'Tizim']]) theme.append(el('option', { value: v, textContent: t, selected: v === g.theme }));
  theme.onchange = () => { // saves itself at once, like the Puter switch
    const cur = loadSettings();
    saveSettings({ ...cur, general: { ...cur.general, theme: theme.value } });
    applyTheme(loadSettings().general.theme);
  };

  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  const exportBtn = el('button', { type: 'button', className: 'cs-reset', textContent: 'Sozlamalarni eksport (.json)' });
  exportBtn.title = "Saqlangan sozlamalar faylga yoziladi; API kalitlari hech qachon kirmaydi";
  exportBtn.onclick = () => downloadBlob(new Blob([exportSettings(loadSettings())], { type: 'application/json' }), 'komiks-ai-sozlamalar.json');
  const importBtn = el('button', { type: 'button', className: 'cs-reset', textContent: 'Import (.json)', onclick: () => fileInput.click() });
  importBtn.title = "Fayldagi sozlamalar tekshirib yuklanadi; API kalitlaringiz o'zgarmaydi";
  fileInput.onchange = async () => {
    const f = fileInput.files?.[0];
    fileInput.value = '';
    if (!f) return;
    try {
      saveSettings(importSettings(loadSettings(), await f.text()));
      applyMotionSetting(loadSettings().general.reduceMotion);
      applyTheme(loadSettings().general.theme);
      toast('Sozlamalar yuklandi', 'ok');
      render(container);
    } catch { toast('Fayl mos emas', 'error'); }
  };
  const resetBtn = el('button', { type: 'button', className: 'cs-reset danger-outline', textContent: 'Hammasini standartga qaytarish' });
  resetBtn.onclick = async () => {
    if (!(await confirmDialog('Hammasini standartga qaytarish?', "Barcha sozlamalar standart qiymatga qaytadi. API kalitlari saqlanib qoladi.", 'Qaytarish'))) return;
    saveSettings(resetSettings(loadSettings()));
    applyMotionSetting(false);
    applyTheme(loadSettings().general.theme);
    toast('Standart sozlamalar tiklandi', 'ok');
    render(container);
  };

  const general = section('general', 'Umumiy',
    field('Til', lang),
    hint(field('Mavzu', theme), "Qorong'i — asl ko'rinish; Yorug' — oq fon; Tizim — qurilma sozlamasiga qarab"),
    check("Pullik provayderga o'tishdan oldin so'rash", paid),
    hint(field('Yangi loyiha uslubi', style), "Yangi loyihalar shu uslub bilan ochiladi"),
    hint(field(`Yangi loyiha sahifalari (${PAGE_COUNT_LIMITS[0]}-${PAGE_COUNT_LIMITS[1]})`, pages), "Loyihalar ekranidagi sahifa sonining boshlang'ich qiymati"),
    check("Loyihani o'chirishdan oldin so'rash", confirmDel),
    hint(check("Tab bilan g'oya yozish", ideaTab), "G'oya maydonida Tab tugmasi AI g'oya yozadi"),
    hint(check('Harakatni kamaytirish (animatsiyalarsiz)', motion), "Barcha animatsiya va o'tishlar o'chiriladi"),
    lab(el('div', { className: 'cs-tools' }, exportBtn, importBtn, resetBtn, fileInput), 'Sozlamalarni eksport import standartga qaytarish'));

  // dots on sections and data-changed on rows that differ from the defaults (saved values)
  const D = mergeSettings({});
  function markTop() {
    const cur = loadSettings();
    const t = topChanged(cur);
    for (const id of ['server', 'order', 'models', 'general']) dots[id].hidden = !t[id];
    dots.puter.hidden = cur.puter.enabled === D.puter.enabled;
    const set = (ctl, on) => { const r = ctl.closest('[data-label]'); if (r) r.dataset.changed = String(on); };
    set(proxyInput, t.server);
    for (const li of orderBox.querySelectorAll('[data-label]')) li.dataset.changed = String(t.order);
    set(puterOn, cur.puter.enabled !== D.puter.enabled);
    for (const [p, m] of Object.entries(modelInputs)) for (const [k, i] of Object.entries(m)) set(i, cur.models[p][k] !== D.models[p][k]);
    set(lang, cur.language !== D.language);
    set(paid, cur.askBeforePaid !== D.askBeforePaid);
    const pairs = [[theme, 'theme'], [style, 'defaultStyle'], [pages, 'defaultPages'], [confirmDel, 'confirmDelete'], [ideaTab, 'ideaTab'], [motion, 'reduceMotion']];
    for (const [ctl, k] of pairs) set(ctl, cur.general[k] !== D.general[k]);
  }

  const save = el('button', { type: 'button', className: 'primary', textContent: 'Saqlash' });
  save.onclick = () => {
    const cur = loadSettings();
    const next = {
      ...cur, // Puter, the comic look and caps save themselves; keep what they stored
      keys: Object.fromEntries(Object.entries(keyInputs).map(([p, i]) => [p, i.value.trim()])),
      proxyUrl: proxyInput.value.trim(),
      order,
      disabledProviders: [...off],
      models: Object.fromEntries(Object.entries(modelInputs).map(([p, m]) => [p, Object.fromEntries(Object.entries(m).map(([k, i]) => [k, i.value]))])),
      language: lang.value,
      askBeforePaid: paid.checked,
      general: {
        defaultStyle: style.value, defaultPages: Number(pages.value), confirmDelete: confirmDel.checked,
        ideaTab: ideaTab.checked, reduceMotion: motion.checked, theme: theme.value,
      },
    };
    try {
      saveSettings(next);
      applyMotionSetting(loadSettings().general.reduceMotion);
      applyTheme(loadSettings().general.theme);
      pages.value = loadSettings().general.defaultPages;
      markTop();
      toast('Sozlamalar saqlandi', 'ok');
    } catch { toast('Saqlab bo\'lmadi', 'error'); }
  };

  const comic = mountComicSettings();
  form.append(keysCard, server, orderCard, puterCard, models, general, el('div', { className: 'save-bar' }, save), comic);
  const index = sectionIndex([
    { id: 'keys', label: 'Kalitlar' }, { id: 'server', label: 'Server' }, { id: 'order', label: 'Provayderlar' },
    { id: 'puter', label: 'Puter' }, { id: 'models', label: 'Modellar' }, { id: 'general', label: 'Umumiy' },
    ...COMIC_SECTION_INDEX.map((c) => ({ id: `c-${c.id}`, label: c.label })),
  ]);
  const head = el('div', { className: 'settings-head' }, searchBox(form), index);

  const root = el('section', { className: 'screen screen-settings' }, screenTitle('Sozlamalar'),
    subline(`> kalitlar faqat shu brauzerda // ${order.length} provayder`), head, form);
  root.dataset.scn = '06';
  container.replaceChildren(root);
  markTop();
  theme.addEventListener('change', markTop);
  puterOn.addEventListener('change', markTop);
}
