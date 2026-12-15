import { loadSettings, saveSettings, normalizeOrder } from '../store/settings.js';
import { toast } from './dialogs.js';
import { el, screenTitle, subline } from './common.js';
import { icon, iconButton } from './icons.js';

const LABELS = { server: 'Komiks server', gemini: 'Gemini', openai: 'OpenAI', pollinations: 'Pollinations' };

let sectionNo = 0;
const section = (title, ...children) => {
  const h = el('h2', { textContent: title });
  h.dataset.num = String(++sectionNo).padStart(2, '0');
  return el('section', { className: 'card settings-card' }, h, ...children);
};

export function render(container) {
  const s = loadSettings();
  sectionNo = 0;
  const form = el('form', { className: 'settings' });
  form.addEventListener('submit', (e) => e.preventDefault());

  // --- keys
  const keyInputs = {};
  const keys = section('API kalitlari');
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
    keys.append(el('label', { className: 'field' }, el('span', { textContent: label }), el('div', { className: 'key-row' }, input, toggle)));
  }
  keys.append(el('p', { className: 'muted', textContent: 'Kalitlar faqat shu brauzerda saqlanadi.' }));

  // --- proxy
  const proxyInput = el('input', { type: 'url', value: s.proxyUrl, placeholder: 'https://...workers.dev', autocomplete: 'off', spellcheck: false });
  const server = section('Server',
    el('label', { className: 'field' }, el('span', { textContent: 'Server manzili (proxy)' }), proxyInput),
    el('p', { className: 'muted', textContent: "Bo'sh qoldirilsa standart server ishlatiladi" }));

  // --- order
  let order = normalizeOrder(s.order);
  const orderBox = el('ol', { className: 'order' });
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
      orderBox.append(el('li', {}, el('span', { className: 'grip', ariaHidden: 'true' }, '⋮⋮'),
        el('span', { className: 'num', textContent: String(i + 1) }), el('span', { className: 'name', textContent: LABELS[p] }), up, down));
    });
    orderBox.append(el('li', { className: 'pinned' }, el('span', { className: 'grip', ariaHidden: 'true' }),
      el('span', { className: 'num', textContent: String(movable.length + 1) }),
      el('span', { className: 'name', textContent: `${LABELS.pollinations} (doim oxirida)` })));
    // keep keyboard focus on the moved row's button (or its sibling when it became disabled)
    if (focusKey) {
      const b = orderBox.querySelector(`[data-key="${focusKey}"]`);
      (b && !b.disabled ? b : b?.parentElement.querySelector('button:not(:disabled)'))?.focus();
    }
  }
  drawOrder();
  const orderCard = section('Provayderlar tartibi', orderBox);

  // --- models
  const modelInputs = {};
  const models = section('Modellar');
  for (const p of ['gemini', 'openai', 'pollinations']) {
    modelInputs[p] = {};
    const row = el('div', { className: 'model-row' });
    for (const k of Object.keys(s.models[p])) {
      const input = el('input', { type: 'text', value: s.models[p][k], spellcheck: false });
      modelInputs[p][k] = input;
      row.append(el('label', { className: 'field' }, el('span', { textContent: `${LABELS[p]} — ${k === 'text' ? 'matn' : 'rasm'}` }), input));
    }
    models.append(row);
  }

  // --- language, paid
  const lang = el('select', {});
  for (const [v, t] of [['uz', "O'zbekcha"], ['ru', 'Ruscha'], ['en', 'Inglizcha']]) lang.append(el('option', { value: v, textContent: t, selected: v === s.language }));
  const paid = el('input', { type: 'checkbox', checked: s.askBeforePaid });
  const caps = el('input', { type: 'checkbox', checked: s.comicCaps });
  const general = section('Umumiy',
    el('label', { className: 'field' }, el('span', { textContent: 'Til' }), lang),
    el('label', { className: 'check' }, paid, el('span', { textContent: "Pullik provayderga o'tishdan oldin so'rash" })),
    el('label', { className: 'check' }, caps, el('span', { textContent: 'Komiks harflari (BOSH HARF)' })));

  const save = el('button', { type: 'button', className: 'primary', textContent: 'Saqlash' });
  save.onclick = () => {
    const next = {
      keys: Object.fromEntries(Object.entries(keyInputs).map(([p, i]) => [p, i.value.trim()])),
      proxyUrl: proxyInput.value.trim(),
      order,
      models: Object.fromEntries(Object.entries(modelInputs).map(([p, m]) => [p, Object.fromEntries(Object.entries(m).map(([k, i]) => [k, i.value]))])),
      language: lang.value,
      askBeforePaid: paid.checked,
      comicCaps: caps.checked,
    };
    try { saveSettings(next); toast('Sozlamalar saqlandi', 'ok'); } catch { toast('Saqlab bo\'lmadi', 'error'); }
  };
  form.append(keys, server, orderCard, models, general, el('div', { className: 'save-bar' }, save));

  const root = el('section', { className: 'screen screen-settings' }, screenTitle('Sozlamalar'),
    subline('> kalitlar faqat shu brauzerda // 4 provayder'), form);
  root.dataset.scn = '06';
  container.replaceChildren(root);
}
