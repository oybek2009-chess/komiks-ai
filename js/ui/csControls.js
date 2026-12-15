// Form controls of the Settings screen part "KOMIKS KO'RINISHI" (comicSettings.js). Text only: no innerHTML.
import { el } from './common.js';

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
  return { row: el('div', { className: 'cs-row' }, el('span', { className: 'cs-label', textContent: label }), group), sync };
}

export function slider(label, [min, max], unit, get, set) {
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

export function colour(label, get, set) {
  const pick = el('input', { type: 'color', value: get() });
  const hex = el('input', { type: 'text', value: get(), maxLength: 7, spellcheck: false, className: 'cs-hex' });
  pick.setAttribute('aria-label', label);
  hex.setAttribute('aria-label', `${label} (hex)`);
  pick.oninput = () => { set(pick.value); sync(); };
  hex.onchange = () => { if (/^#[0-9a-f]{6}$/i.test(hex.value.trim())) set(hex.value.trim().toLowerCase()); sync(); };
  const sync = () => { pick.value = get(); hex.value = get(); };
  return { row: el('div', { className: 'cs-row' }, el('span', { className: 'cs-label', textContent: label }), el('div', { className: 'cs-colour' }, pick, hex)), sync };
}

export function toggle(label, get, set) {
  const box = el('input', { type: 'checkbox', checked: get() });
  box.onchange = () => set(box.checked);
  return { row: el('label', { className: 'check' }, box, el('span', { textContent: label })), sync: () => { box.checked = get(); } };
}
