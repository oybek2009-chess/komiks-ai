import { loadSettings, saveSettings, normalizeOrder } from '../store/settings.js';
import { toast } from './dialogs.js';

const LABELS = { server: 'Komiks server', gemini: 'Gemini', openai: 'OpenAI', pollinations: 'Pollinations' };

function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...children);
  return e;
}

export function render(container) {
  const s = loadSettings();
  const form = el('form', { className: 'card settings' });
  form.addEventListener('submit', (e) => e.preventDefault());

  // --- keys
  const keyInputs = {};
  form.append(el('h2', { textContent: 'API kalitlari' }));
  for (const p of ['gemini', 'openai', 'pollinations']) {
    const input = el('input', { type: 'password', value: s.keys[p], autocomplete: 'off', spellcheck: false });
    keyInputs[p] = input;
    const toggle = el('button', { type: 'button', textContent: "Ko'rsatish" });
    toggle.onclick = () => {
      input.type = input.type === 'password' ? 'text' : 'password';
      toggle.textContent = input.type === 'password' ? "Ko'rsatish" : 'Yashirish';
    };
    const label = p === 'pollinations' ? `${LABELS[p]} token (ixtiyoriy)` : `${LABELS[p]} kaliti`;
    form.append(el('label', { className: 'field' }, el('span', { textContent: label }), el('div', { className: 'row' }, input, toggle)));
  }
  form.append(el('p', { className: 'muted', textContent: 'Kalitlar faqat shu brauzerda saqlanadi.' }));

  // --- proxy
  const proxyInput = el('input', { type: 'url', value: s.proxyUrl, placeholder: 'https://...workers.dev', autocomplete: 'off', spellcheck: false });
  form.append(
    el('h2', { textContent: 'Server' }),
    el('label', { className: 'field' }, el('span', { textContent: 'Server manzili (proxy)' }), proxyInput),
    el('p', { className: 'muted', textContent: "Bo'sh qoldirilsa standart server ishlatiladi" }));

  // --- order
  let order = normalizeOrder(s.order);
  const orderBox = el('ol', { className: 'order' });
  function drawOrder() {
    orderBox.replaceChildren();
    const movable = order.filter((p) => p !== 'pollinations');
    movable.forEach((p, i) => {
      const up = el('button', { type: 'button', textContent: '↑', disabled: i === 0, title: 'Yuqoriga' });
      const down = el('button', { type: 'button', textContent: '↓', disabled: i === movable.length - 1, title: 'Pastga' });
      const move = (d) => { const m = [...movable]; [m[i], m[i + d]] = [m[i + d], m[i]]; order = [...m, 'pollinations']; drawOrder(); };
      up.onclick = () => move(-1);
      down.onclick = () => move(1);
      orderBox.append(el('li', {}, el('span', { textContent: LABELS[p] }), up, down));
    });
    orderBox.append(el('li', { className: 'pinned' }, el('span', { textContent: `${LABELS.pollinations} (doim oxirida)` })));
  }
  drawOrder();
  form.append(el('h2', { textContent: 'Provayderlar tartibi' }), orderBox);

  // --- models
  const modelInputs = {};
  form.append(el('h2', { textContent: 'Modellar' }));
  for (const p of ['gemini', 'openai', 'pollinations']) {
    modelInputs[p] = {};
    const row = el('div', { className: 'row' });
    for (const k of Object.keys(s.models[p])) {
      const input = el('input', { type: 'text', value: s.models[p][k], spellcheck: false });
      modelInputs[p][k] = input;
      row.append(el('label', { className: 'field' }, el('span', { textContent: `${LABELS[p]} — ${k === 'text' ? 'matn' : 'rasm'}` }), input));
    }
    form.append(row);
  }

  // --- language, paid
  const lang = el('select', {});
  for (const [v, t] of [['uz', "O'zbekcha"], ['ru', 'Ruscha'], ['en', 'Inglizcha']]) lang.append(el('option', { value: v, textContent: t, selected: v === s.language }));
  const paid = el('input', { type: 'checkbox', checked: s.askBeforePaid });
  form.append(
    el('h2', { textContent: 'Umumiy' }),
    el('label', { className: 'field' }, el('span', { textContent: 'Til' }), lang),
    el('label', { className: 'check' }, paid, el('span', { textContent: "Pullik provayderga o'tishdan oldin so'rash" })));

  const save = el('button', { type: 'button', className: 'primary', textContent: 'Saqlash' });
  save.onclick = () => {
    const next = {
      keys: Object.fromEntries(Object.entries(keyInputs).map(([p, i]) => [p, i.value.trim()])),
      proxyUrl: proxyInput.value.trim(),
      order,
      models: Object.fromEntries(Object.entries(modelInputs).map(([p, m]) => [p, Object.fromEntries(Object.entries(m).map(([k, i]) => [k, i.value]))])),
      language: lang.value,
      askBeforePaid: paid.checked,
    };
    try { saveSettings(next); toast('Sozlamalar saqlandi', 'ok'); } catch { toast('Saqlab bo\'lmadi', 'error'); }
  };
  form.append(save);

  container.replaceChildren(el('h1', { textContent: 'Sozlamalar' }), form);
}
