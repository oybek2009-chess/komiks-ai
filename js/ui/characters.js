import { uid } from '../core/project.js';
import { buildCharacterSheetPrompt } from '../ai/prompts.js';
import { loadSettings } from '../store/settings.js';
import { saveImage, imageURL } from '../store/db.js';
import { validateImageFile } from '../core/uihelpers.js';
import { makeChain } from './aiRun.js';
import { toast } from './dialogs.js';
import { el, field, projectScreen, errorMessage } from './common.js';

const SHEET_RECT = { x: 0, y: 0, w: 1024, h: 1024 };

export function render(container, ctx) {
  return projectScreen(container, ctx, 'Personajlar', (root, project, save) => {
    const grid = el('div', { className: 'grid' });

    async function setImage(c, blob, thumb) {
      c.refImageId = await saveImage(blob, c.refImageId ?? undefined);
      await save.now();
      await showThumb(c, thumb);
    }
    async function showThumb(c, thumb) {
      thumb.replaceChildren();
      if (!c.refImageId) { thumb.append(el('span', { className: 'muted', textContent: "Rasm yo'q" })); return; }
      const url = await imageURL(c.refImageId);
      if (url) thumb.append(el('img', { src: url, alt: c.name, style: 'max-width:100%;max-height:200px;border:2px solid var(--ink);border-radius:8px' }));
      else thumb.append(el('span', { className: 'muted', textContent: "Rasm yo'q" }));
    }

    function card(c) {
      const name = el('input', { type: 'text', value: c.name, placeholder: 'Ismi' });
      const desc = el('textarea', { rows: 4, value: c.description ?? '', placeholder: "Tashqi ko'rinishi, kiyimi, xarakteri..." });
      name.oninput = () => { c.name = name.value; save(); };
      desc.oninput = () => { c.description = desc.value; save(); };
      const thumb = el('div', { className: 'thumb' });
      showThumb(c, thumb);

      const file = el('input', { type: 'file', accept: 'image/*', hidden: true });
      const upload = el('button', { textContent: 'Rasm yuklash', onclick: () => file.click() });
      file.onchange = async () => {
        const f = file.files[0]; file.value = '';
        if (!f) return;
        const err = validateImageFile(f);
        if (err) { toast(err, 'error'); return; }
        try { await setImage(c, f, thumb); } catch { toast('Xatolik yuz berdi', 'error'); }
      };
      const gen = el('button', { className: 'primary', textContent: 'Rasm yaratish' });
      gen.onclick = async () => {
        gen.disabled = true; gen.textContent = 'Chizilmoqda...';
        try {
          const settings = loadSettings();
          const chain = makeChain(settings, { onSwitch: (from, to) => toast(`${from} ishlamadi, ${to} ishlatilmoqda`) });
          const { value } = await chain.run('image', (p) => p.generateImage(
            buildCharacterSheetPrompt(c, project.style), { settings, refs: [], rect: SHEET_RECT, seed: c.seed }));
          await setImage(c, value, thumb);
        } catch (e) { toast(errorMessage(e), 'error'); } finally { gen.disabled = false; gen.textContent = 'Rasm yaratish'; }
      };
      const del = el('button', { className: 'danger', textContent: "O'chirish", onclick: () => {
        project.characters = project.characters.filter((x) => x.id !== c.id);
        save.now(); draw();
      } });
      return el('article', { className: 'card' },
        field('Ismi', name), field('Tavsif', desc), thumb,
        el('p', { className: 'muted', textContent: `Seed: ${c.seed}` }),
        el('div', { className: 'row' }, upload, gen, del), file);
    }

    function draw() {
      grid.replaceChildren(...project.characters.map(card));
      if (!project.characters.length) grid.append(el('p', { className: 'muted', textContent: "Hali personaj yo'q." }));
    }
    const add = el('button', { className: 'primary', textContent: "Personaj qo'shish", onclick: () => {
      project.characters.push({ id: uid(), name: '', description: '', refImageId: null, seed: 1 + Math.floor(Math.random() * 999999) });
      save.now(); draw();
    } });
    root.append(add, grid);
    draw();
  });
}
