// "Loyiha sozlamalari": a dialog that overrides the global settings for one project only
// (core/projectopts.js). Each choice starts with "Umumiy sozlamadan" (inherit). Text only.
import { DEFAULTS } from '../core/defaults.js';
import { PAGE_PRESETS } from '../core/comicsettings.js';
import { INHERIT, projectDialogState, applyProjectDialog } from '../core/projectopts.js';
import { TRANSLATE_LANGS } from '../core/translate.js';
import { TONE_LABELS, AUDIENCE_LABELS } from '../core/templates.js';
import { PAGE_COUNT_LIMITS } from '../store/settings.js';
import { el } from './common.js';
import { hint } from './csControls.js';

const range = ([lo, hi]) => Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, `${lo + i} sahifa`]);
const label = (list, v) => list.find(([k]) => k === v)?.[1] ?? String(v);

// The rows: [key, label, options, hint, global value shown next to "Umumiy sozlamadan"].
function rows(settings) {
  const c = settings.comic;
  const langs = TRANSLATE_LANGS;
  const routes = [['auto', 'Avtomatik'], ['quality', 'Faqat sifatli'], ['fast', 'Tezkor'], ['nopaid', 'Hech qachon pullik emas']];
  const presets = Object.entries(PAGE_PRESETS).map(([k, p]) => [k, p.label]);
  const bgs = [['white', 'Oq'], ['cream', 'Krem'], ['black', 'Qora']];
  const dialogue = [['low', 'Kam'], ['mid', "O'rta"], ['high', "Ko'p"]];
  return [
    ['style', 'Uslub', DEFAULTS.styles.map((v) => [v, v]), 'Shu loyiha rasmlari uslubi', settings.general.defaultStyle],
    ['pages', 'Sahifalar soni', range(PAGE_COUNT_LIMITS), 'AI ssenariy va kadrlarni shu sahifa soniga moslaydi', `${settings.general.defaultPages} sahifa`],
    ['language', 'Til', langs, 'Ssenariy, pufakchalar va ovozli o\'qish tili', label(langs, settings.language)],
    ['tone', 'Hikoya ohangi', TONE_LABELS, "G'oya va ssenariy ohangi (shablon tanlagan ohangdan ham ustun)", label(TONE_LABELS, c.story.tone)],
    ['audience', 'Auditoriya', AUDIENCE_LABELS, 'Kim uchun yoziladi', label(AUDIENCE_LABELS, c.story.audience)],
    ['dialogue', 'Dialog miqdori', dialogue, 'Ssenariy va kadrlarda gaplar qanchalik ko\'p', label(dialogue, c.story.dialogue)],
    ['imageRoute', "Rasm yo'li", routes, 'Shu loyiha rasmlari qaysi xizmatlar orqali chiziladi', label(routes, c.gen.imageRoute)],
    ['preset', "Sahifa o'lchami", presets, 'Shu loyiha sahifalari o\'lchami (PDF ham)', label(presets, c.page.preset)],
    ['bg', 'Sahifa foni', bgs, 'Shu loyiha sahifalari foni', label([...bgs, ['custom', 'Boshqa']], c.page.bg)],
  ];
}

// Opens the dialog; resolves true after the project was changed (the caller saves it).
export function openProjectSettings(project, settings) {
  return new Promise((resolve) => {
    const state = projectDialogState(project, settings);
    const selects = {};
    const fields = rows(settings).map(([key, text, options, help, global]) => {
      const sel = el('select');
      sel.append(el('option', { value: INHERIT, textContent: `Umumiy sozlamadan (${global})` }));
      for (const [v, t] of options) sel.append(el('option', { value: String(v), textContent: t }));
      // the project's own value that is not in the list (e.g. a custom style) stays selectable and is kept
      if (!options.some(([v]) => String(v) === String(state[key])) && state[key] !== INHERIT) {
        sel.append(el('option', { value: String(state[key]), textContent: `${state[key]} (joriy)` }));
      }
      sel.value = String(state[key]);
      selects[key] = sel;
      const row = el('label', { className: 'field' }, el('span', { textContent: text }), sel);
      return hint(row, help);
    });
    const overlay = el('div', { className: 'overlay' });
    const title = el('h2', { textContent: 'Loyiha sozlamalari', id: `dlg-${Date.now().toString(36)}` });
    const cancel = el('button', { type: 'button', textContent: 'Bekor qilish' });
    const ok = el('button', { type: 'button', className: 'primary', textContent: 'Saqlash' });
    const box = el('div', { className: 'dialog wide project-settings', role: 'dialog' }, title,
      el('p', { className: 'muted', textContent: `"${project.name}" uchun: tanlangan qiymat faqat shu loyihada umumiy sozlamadan ustun turadi.` }),
      el('div', { className: 'ps-grid' }, ...fields), el('div', { className: 'actions' }, cancel, ok));
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', title.id);
    overlay.append(box);
    const focusables = () => [...box.querySelectorAll('select, button, [tabindex="0"]')];
    const done = (v) => { document.removeEventListener('keydown', onKey); overlay.remove(); resolve(v); };
    const onKey = (e) => {
      if (e.key === 'Escape') done(false);
      else if (e.key === 'Tab') { // keep focus inside the dialog
        const list = focusables();
        const i = list.indexOf(document.activeElement);
        e.preventDefault();
        list[(i + (e.shiftKey ? list.length - 1 : 1)) % list.length].focus();
      }
    };
    cancel.onclick = () => done(false);
    ok.onclick = () => {
      const choices = Object.fromEntries(Object.entries(selects).map(([k, s]) => [k, s.value]));
      applyProjectDialog(project, choices, settings);
      done(true);
    };
    overlay.addEventListener('click', (e) => { if (e.target === overlay) done(false); });
    document.addEventListener('keydown', onKey);
    document.body.append(overlay);
    selects.style.focus();
  });
}
