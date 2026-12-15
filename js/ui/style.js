import { DEFAULTS } from '../core/defaults.js';
import { uid } from '../core/project.js';
import { normalizeStyle } from '../core/uihelpers.js';
import { el, field, projectScreen, subline } from './common.js';
import { icon, iconButton } from './icons.js';
import { STYLE_PREVIEWS, CUSTOM_PREVIEW } from './stylePreviews.js';

const LOCATION_EXAMPLES = [
  ['Maktab sinfi', "Yorug' maktab sinfi: yashil doska, yog'och partalar, derazadan quyosh nuri tushadi."],
  ['Tungi shahar', "Tungi shahar ko'chasi: chiroqlar, ho'l asfalt, uzoqda baland binolar."],
  ['Uy oshxonasi', "Kichkina uy oshxonasi: oq javonlar, stol ustida choynak va non, deraza oldida gul."],
];

export function render(container, ctx) {
  return projectScreen(container, ctx, 'Uslub', (root, project, save) => {
    const sub = subline();
    root.querySelector('h1').after(sub);
    const updateSub = () => { sub.textContent = `> ${project.locations.length} joy // uslub: ${project.style ?? '-'}`; };
    const free = el('input', { type: 'text', value: project.style ?? '', placeholder: "Masalan: 90-yillar anime, qalam chizgi..." });
    free.setAttribute('aria-label', "O'z uslubingiz");

    const grid = el('div', { className: 'style-grid', role: 'group' });
    grid.setAttribute('aria-label', 'Uslub');
    const card = (name, preview, label, onclick) => {
      const b = el('button', { type: 'button', className: 'style-card', onclick },
        el('span', { className: 'style-art' }, preview.draw(), el('span', { className: 'style-check', textContent: '✓' })),
        el('span', { className: 'style-name', textContent: label }),
        el('span', { className: 'style-desc', textContent: preview.text }));
      b.dataset.style = name;
      return b;
    };
    for (const s of DEFAULTS.styles) {
      grid.append(card(s, STYLE_PREVIEWS[s] ?? CUSTOM_PREVIEW, s, () => {
        project.style = s; free.value = s; mark(); save();
      }));
    }
    const customCard = card('', CUSTOM_PREVIEW, "O'z uslubingiz", () => { free.focus(); free.select(); });
    customCard.classList.add('style-custom');
    grid.append(customCard);
    function mark() {
      const preset = DEFAULTS.styles.includes(project.style);
      for (const b of grid.children) {
        const on = b === customCard ? !!project.style && !preset : b.dataset.style === project.style;
        b.setAttribute('aria-pressed', String(on));
      }
      updateSub();
    }
    free.oninput = () => {
      const st = normalizeStyle(free.value);
      if (st === null) return;
      project.style = st;
      mark();
      save();
    };

    const list = el('div', { className: 'masonry' });
    const addLocation = (name = '', description = '') => {
      project.locations.push({ id: uid(), name, description }); save(); drawLocations();
      const inputs = [...list.querySelectorAll('.loc-card input[type=text]')];
      inputs.at(-1)?.focus();
    };
    const add = el('button', { type: 'button', className: 'add-card', onclick: () => addLocation() },
      el('span', { className: 'plus' }, icon('plus', 24)), el('span', { textContent: "Joy qo'shish" }));
    function drawLocations() {
      list.replaceChildren(add);
      for (const loc of project.locations) {
        const name = el('input', { type: 'text', value: loc.name, placeholder: 'Joy nomi' });
        const desc = el('textarea', { rows: 3, value: loc.description ?? '', placeholder: 'Tavsif: devorlar, ranglar, buyumlar...' });
        name.oninput = () => { loc.name = name.value; save(); };
        desc.oninput = () => { loc.description = desc.value; save(); };
        const del = iconButton('trash', "O'chirish", { className: 'danger', onclick: () => {
          project.locations = project.locations.filter((l) => l.id !== loc.id); save(); drawLocations();
        } });
        list.append(el('article', { className: 'card loc-card' }, field('Nomi', name), field('Tavsif', desc),
          el('div', { className: 'row card-actions' }, el('span', { className: 'spacer' }), del)));
      }
      if (!project.locations.length) {
        list.append(el('div', { className: 'loc-empty' },
          el('p', { className: 'muted', textContent: "Joylar yo'q. Namuna bilan boshlang:" }),
          el('div', { className: 'chips' }, ...LOCATION_EXAMPLES.map(([n, d]) =>
            el('button', { type: 'button', className: 'chip loc-example', textContent: `+ ${n}`, onclick: () => addLocation(n, d) })))));
      }
      updateSub();
    }
    drawLocations();
    mark();

    const help = el('aside', { className: 'loc-help' },
      el('span', { className: 'loc-help-label', textContent: "NIMA UCHUN JOY QO'SHISH KERAK?" }),
      el('p', { textContent: "Joy — voqealar bo'ladigan muhit (masalan: maktab sinfi, tungi ko'cha, qishloq hovlisi). Uni bir marta tasvirlasangiz, AI barcha kadrlarda bir xil joyni chizadi — devorlar, ranglar, buyumlar har kadrda o'zgarib ketmaydi. Ixtiyoriy: joy qo'shmasangiz ham komiks chiziladi." }));

    root.append(grid, field("O'z uslubingiz", free), el('h2', { textContent: 'Joylar' }), help, list);
  }, 'style');
}
