import { DEFAULTS } from '../core/defaults.js';
import { uid } from '../core/project.js';
import { normalizeStyle } from '../core/uihelpers.js';
import { el, field, projectScreen } from './common.js';

export function render(container, ctx) {
  return projectScreen(container, ctx, 'Uslub', (root, project, save) => {
    const select = el('select');
    const styles = DEFAULTS.styles.includes(project.style) ? DEFAULTS.styles : [...DEFAULTS.styles, project.style];
    for (const s of styles) select.append(el('option', { value: s, textContent: s, selected: s === project.style }));
    const free = el('input', { type: 'text', value: project.style ?? '', placeholder: 'Yoki o\'z uslubingizni yozing' });
    select.onchange = () => { project.style = select.value; free.value = select.value; save(); };
    free.oninput = () => {
      const st = normalizeStyle(free.value);
      if (st === null) return;
      project.style = st;
      if (DEFAULTS.styles.includes(st)) select.value = st;
      save();
    };

    const list = el('div', { className: 'grid' });
    function drawLocations() {
      list.replaceChildren();
      for (const loc of project.locations) {
        const name = el('input', { type: 'text', value: loc.name, placeholder: 'Joy nomi' });
        const desc = el('textarea', { rows: 3, value: loc.description ?? '', placeholder: 'Tavsif' });
        name.oninput = () => { loc.name = name.value; save(); };
        desc.oninput = () => { loc.description = desc.value; save(); };
        const del = el('button', { className: 'danger', textContent: "O'chirish", onclick: () => {
          project.locations = project.locations.filter((l) => l.id !== loc.id); save(); drawLocations();
        } });
        list.append(el('article', { className: 'card' }, field('Nomi', name), field('Tavsif', desc), del));
      }
      if (!project.locations.length) list.append(el('p', { className: 'muted', textContent: "Joylar yo'q." }));
    }
    drawLocations();
    const add = el('button', { className: 'primary', textContent: "Joy qo'shish", onclick: () => {
      project.locations.push({ id: uid(), name: '', description: '' }); save(); drawLocations();
    } });
    root.append(field('Uslub', select), field('Erkin matn', free), el('h2', { textContent: 'Joylar' }), add, list);
  });
}
