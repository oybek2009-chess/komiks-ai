import { uid } from '../core/project.js';
import { buildCharacterSheetPrompt, buildVisualDescriptionPrompt, parseVisualDescription, needsVisual } from '../ai/prompts.js';
import { saveImage, imageURL, updateProject, sweepOrphanImagesSoon } from '../store/db.js';
import { validateImageFile, setCharacterImage, ensureSeeds, upsertCharacter } from '../core/uihelpers.js';
import { runAi } from './aiRun.js';
import { toast } from './dialogs.js';
import { el, field, projectScreen, subline } from './common.js';
import { icon, iconButton } from './icons.js';
import { characterExtras } from './charExtras.js';

const SHEET_RECT = { x: 0, y: 0, w: 1024, h: 1024 };
const isAbort = (e) => e?.name === 'AbortError';

export function render(container, ctx) {
  return projectScreen(container, ctx, 'Personajlar', (root, project, save) => {
    const grid = el('div', { className: 'masonry' });
    const sub = subline();
    root.querySelector('h1').after(sub);
    let unsubs = [];

    async function setImage(c, blob, thumb) {
      const imageId = await saveImage(blob); // new id: copies/imports may share the old one
      // Persist only this field against the stored project (character may be gone / project edited elsewhere).
      await updateProject(project.id, (p) => setCharacterImage(p, c.id, imageId));
      sweepOrphanImagesSoon(); // the replaced portrait is no longer referenced
      if (save.isDisposed()) return;
      c.refImageId = imageId;
      save(); // a whole-project autosave already in flight must not leave the old image id last
      await showThumb(c, thumb);
    }
    const noImage = () => el('div', { className: 'portrait-empty' }, el('span', { textContent: "Rasm yo'q" }));
    async function showThumb(c, thumb) {
      thumb.replaceChildren();
      if (!c.refImageId) { thumb.append(noImage()); return; }
      const url = await imageURL(c.refImageId);
      if (url) thumb.append(el('img', { src: url, alt: c.name }));
      else thumb.append(noImage());
    }

    // English visual description for the image model, cached on the character (see prompts.js).
    async function ensureVisual(c, settings, chain) {
      if (!needsVisual(c)) return;
      const source = c.description;
      try {
        const { value } = await chain.run('text', (p) => p.generateText(buildVisualDescriptionPrompt(c), { settings }));
        const visual = parseVisualDescription(value);
        if (!visual) return;
        await updateProject(project.id, (p) => {
          const x = (p.characters ?? []).find((y) => y.id === c.id);
          if (!x) return false;
          x.visual = visual; x.visualSource = source;
          return true;
        });
        if (save.isDisposed()) return;
        c.visual = visual; c.visualSource = source;
        save();
      } catch (e) {
        if (isAbort(e)) throw e; // otherwise draw from the raw description
      }
    }

    function card(c) {
      const name = el('input', { type: 'text', value: c.name, placeholder: 'Ismi' });
      const desc = el('textarea', { rows: 4, value: c.description ?? '', placeholder: "Tashqi ko'rinishi, kiyimi, xarakteri..." });
      const marker = el('span', { className: 'unsaved', textContent: '• saqlanmagan', hidden: true });
      let editedAt = -1;
      const edited = () => { editedAt = performance.now(); marker.hidden = false; save(); };
      const clean = (since) => { if (editedAt < since) marker.hidden = true; };
      unsubs.push(save.onPersisted(clean));
      name.oninput = () => { c.name = name.value; edited(); };
      desc.oninput = () => { c.description = desc.value; edited(); };
      const thumb = el('div', { className: 'portrait' });
      showThumb(c, thumb);

      const file = el('input', { type: 'file', accept: 'image/*', hidden: true });
      const upload = el('button', { textContent: 'Yuklash', onclick: () => file.click() });
      file.onchange = async () => {
        const f = file.files[0]; file.value = '';
        if (!f) return;
        const err = validateImageFile(f);
        if (err) { toast(err, 'error'); return; }
        try { await setImage(c, f, thumb); } catch { toast('Xatolik yuz berdi', 'error'); }
      };
      const gen = el('button', { className: 'primary', textContent: 'Rasm yaratish' });
      gen.onclick = async () => {
        await runAi(gen, 'Chizilmoqda...', async (settings, chain) => {
          await ensureVisual(c, settings, chain);
          const { value } = await chain.run('image', (p) => p.generateImage(
            buildCharacterSheetPrompt(c, project.style), { settings, refs: [], rect: SHEET_RECT, seed: c.seed }));
          await setImage(c, value, thumb);
        }, project);
      };
      const keep = el('button', { type: 'button', className: 'primary save-btn', textContent: 'Saqlash' });
      let resetTimer = null;
      keep.onclick = async () => {
        const since = performance.now();
        try {
          const stored = await updateProject(project.id, (p) => upsertCharacter(p, c));
          if (!stored) throw new Error('missing');
          if (save.isDisposed()) return;
          clean(since);
          toast('Personaj saqlandi', 'ok');
          keep.textContent = 'Saqlandi ✓';
          keep.classList.add('is-saved');
          clearTimeout(resetTimer);
          resetTimer = setTimeout(() => { keep.textContent = 'Saqlash'; keep.classList.remove('is-saved'); }, 1600);
        } catch { toast('Saqlab bo\'lmadi', 'error'); }
      };
      const del = iconButton('trash', "O'chirish", { className: 'danger', onclick: () => {
        project.characters = project.characters.filter((x) => x.id !== c.id);
        save.now(); draw();
      } });
      return el('article', { className: 'card char-card' },
        thumb, field('Ismi', name), field('Tavsif', desc), characterExtras(c, () => project.language, edited),
        el('p', { className: 'muted seed' }, `Seed: ${c.seed}`,
          ...(c.auto ? [el('span', { className: 'auto-tag', textContent: 'auto', title: 'Ssenariydan avtomatik yaratilgan' })] : []), marker),
        el('div', { className: 'row card-actions' }, gen, keep, upload, el('span', { className: 'spacer' }), del), file);
    }

    const add = el('button', { type: 'button', className: 'add-card', onclick: async () => {
      project.characters.push({ id: uid(), name: '', description: '', refImageId: null, seed: 1 + Math.floor(Math.random() * 999999) });
      draw();
      [...grid.querySelectorAll('.char-card input[type=text]')].at(-1)?.focus();
      await save.now();
    } }, el('span', { className: 'plus' }, icon('plus', 24)), el('span', { textContent: "Personaj qo'shish" }));

    function draw() {
      for (const off of unsubs) off();
      unsubs = [];
      grid.replaceChildren(add, ...project.characters.map(card));
      sub.textContent = `> ${project.characters.length} personaj // seed bilan barqaror`;
      if (!project.characters.length) grid.append(el('p', { className: 'muted', textContent: "Hali personaj yo'q." }));
    }
    root.append(grid);
    if (ensureSeeds(project.characters)) save.now();
    draw();
  }, 'characters');
}
