import { DEFAULTS } from '../core/defaults.js';
import { uid } from '../core/project.js';
import { normalizeStyle } from '../core/uihelpers.js';
import { el, field, projectScreen, subline } from './common.js';
import { icon, iconButton } from './icons.js';

export function render(container, ctx) {
  return projectScreen(container, ctx, 'Uslub', (root, project, save) => {
    const sub = subline();
    root.querySelector('h1').after(sub);
    const updateSub = () => { sub.textContent = `> ${project.locations.length} joy // uslub: ${project.style ?? '-'}`; };
    const free = el('input', { type: 'text', value: project.style ?? '', placeholder: 'Yoki o\'z uslubingizni yozing' });
    const chips = el('div', { className: 'chips style-chips', role: 'group' });
    chips.setAttribute('aria-label', 'Uslub');
    const mark = () => { for (const b of chips.children) b.setAttribute('aria-pressed', String(b.textContent === project.style)); updateSub(); };
    for (const s of DEFAULTS.styles) {
      chips.append(el('button', { type: 'button', className: 'chip style-chip', textContent: s, onclick: () => {
        project.style = s; free.value = s; mark(); save();
      } }));
    }
    mark();
    free.oninput = () => {
      const st = normalizeStyle(free.value);
      if (st === null) return;
      project.style = st;
      mark();
      save();
    };

    const list = el('div', { className: 'masonry' });
    const add = el('button', { type: 'button', className: 'add-card', onclick: () => {
      project.locations.push({ id: uid(), name: '', description: '' }); save(); drawLocations();
      [...list.querySelectorAll('.loc-card input[type=text]')].at(-1)?.focus();
    } }, el('span', { className: 'plus' }, icon('plus', 24)), el('span', { textContent: "Joy qo'shish" }));
    function drawLocations() {
      list.replaceChildren(add);
      for (const loc of project.locations) {
        const name = el('input', { type: 'text', value: loc.name, placeholder: 'Joy nomi' });
        const desc = el('textarea', { rows: 3, value: loc.description ?? '', placeholder: 'Tavsif' });
        name.oninput = () => { loc.name = name.value; save(); };
        desc.oninput = () => { loc.description = desc.value; save(); };
        const del = iconButton('trash', "O'chirish", { className: 'danger', onclick: () => {
          project.locations = project.locations.filter((l) => l.id !== loc.id); save(); drawLocations();
        } });
        list.append(el('article', { className: 'card loc-card' }, field('Nomi', name), field('Tavsif', desc),
          el('div', { className: 'row card-actions' }, el('span', { className: 'spacer' }), del)));
      }
      if (!project.locations.length) list.append(el('p', { className: 'muted', textContent: "Joylar yo'q." }));
      updateSub();
    }
    drawLocations();
    root.append(chips, field('Erkin matn', free), el('h2', { textContent: 'Joylar' }), list);
  }, 'style');
}
