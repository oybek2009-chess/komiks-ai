// Form controls of the Settings screen part "KOMIKS KO'RINISHI" (comicSettings.js). Text only: no innerHTML.
// Every row carries data-label (the settings search matches it) and may get a "?" hint.
import { el } from './common.js';

const labelled = (row, label) => { row.dataset.label = label; return row; };

// Small "?" after a control's label; the explanation is its title (tooltip) and accessible name.
export function hint(control, text) {
  const row = control.row ?? control;
  const at = row.querySelector('.cs-label, :scope > span') ?? row;
  const q = el('span', { className: 'hint', textContent: '?', title: text, tabIndex: 0 });
  q.setAttribute('aria-label', text);
  q.setAttribute('role', 'note');
  at.append(' ', q);
  row.dataset.hint = text;
  return control;
}

export function seg(label, options, get, set) {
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
  return { row: labelled(el('div', { className: 'cs-row' }, el('span', { className: 'cs-label', textContent: label }), group), label), sync };
}

export function slider(label, [min, max], unit, get, set, step = 1) {
  const range = el('input', { type: 'range', min, max, step, value: get() });
  const num = el('input', { type: 'number', min, max, step, value: get(), className: 'cs-num' });
  range.setAttribute('aria-label', label);
  num.setAttribute('aria-label', `${label} (${unit})`);
  const apply = (v) => { set(Number(v)); sync(); };
  range.oninput = () => apply(range.value);
  num.onchange = () => apply(num.value);
  const sync = () => { range.value = get(); num.value = get(); };
  return {
    row: labelled(el('div', { className: 'cs-row' }, el('span', { className: 'cs-label', textContent: label }),
      el('div', { className: 'cs-slider' }, range, num, el('span', { className: 'cs-unit', textContent: unit }))), label),
    sync,
  };
}

export function colour(label, get, set) {
  const pick = el('input', { type: 'color', value: get() });
  const hex = el('input', { type: 'text', value: get(), maxLength: 7, spellcheck: false, className: 'cs-hex' });
  pick.setAttribute('aria-label', label);
  hex.setAttribute('aria-label', `${label} (hex)`);
  pick.oninput = () => { set(pick.value); sync(); };
  hex.onchange = () => { if (/^#[0-9a-f]{6}$/i.test(hex.value.trim())) set(hex.value.trim().toLowerCase()); sync(); };
  const sync = () => { pick.value = get(); hex.value = get(); };
  return { row: labelled(el('div', { className: 'cs-row' }, el('span', { className: 'cs-label', textContent: label }), el('div', { className: 'cs-colour' }, pick, hex)), label), sync };
}

export function toggle(label, get, set) {
  const box = el('input', { type: 'checkbox', checked: get() });
  box.onchange = () => set(box.checked);
  return { row: labelled(el('label', { className: 'check' }, box, el('span', { textContent: label })), label), sync: () => { box.checked = get(); } };
}

// One-line free text (saved on change; the normalizer cleans it).
export function textField(label, get, set, { max = 200, placeholder = '' } = {}) {
  const input = el('input', { type: 'text', value: get(), maxLength: max, placeholder, spellcheck: false });
  input.setAttribute('aria-label', label);
  input.onchange = () => set(input.value);
  const sync = () => { if (document.activeElement !== input) input.value = get(); };
  return { row: labelled(el('label', { className: 'field cs-text' }, el('span', { textContent: label }), input), label), sync };
}

// Drop-down list (options: [[value, text]]); the value keeps its type (JSON in the option value).
export function choice(label, options, get, set) {
  const select = el('select', { className: 'cs-select' });
  select.setAttribute('aria-label', label);
  for (const [v, t] of options) select.append(el('option', { value: JSON.stringify(v), textContent: t }));
  select.onchange = () => set(JSON.parse(select.value));
  const sync = () => { select.value = JSON.stringify(get()); };
  sync();
  return { row: labelled(el('div', { className: 'cs-row' }, el('span', { className: 'cs-label', textContent: label }), select), label), sync };
}
