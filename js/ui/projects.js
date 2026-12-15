import { listProjects, getProject, saveProject, deleteProject, saveImage, imageURL } from '../store/db.js';
import { createProject, parseProjectFile, uid, BAD_FILE_MESSAGE } from '../core/project.js';
import { coverImageId, projectInitial } from '../core/uihelpers.js';
import { downloadProjectJSON, withBusy } from '../export/export.js';
import { confirmDialog, toast } from './dialogs.js';
import { el, screenTitle, subline } from './common.js';
import { statusCard } from './statusCard.js';
import { iconButton, busyTarget } from './icons.js';

function dataUrlToBlob(url) {
  const comma = url.indexOf(',');
  const mime = url.slice(5, url.indexOf(';'));
  const bin = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

async function importFile(file) {
  const { project, images } = parseProjectFile(await file.text());
  const entries = [];
  for (const [id, url] of images) entries.push([id, dataUrlToBlob(url)]); // decode all first; throws on bad base64
  for (const [id, blob] of entries) await saveImage(blob, id);
  await saveProject(project);
  return project;
}

// Placeholder covers (scanline initial, styled in CSS) with a varied height per project (stable by id).
const RATIOS = ['3 / 4', '4 / 5', '1 / 1', '2 / 3'];
const hash = (s) => Array.from(String(s)).reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7);

function placeholder(p) {
  const h = hash(p.id);
  const ph = el('div', { className: 'pin-placeholder' }, el('span', { textContent: projectInitial(p.name) }));
  ph.style.aspectRatio = RATIOS[(h >>> 3) % RATIOS.length];
  return ph;
}

// Swaps the placeholder for the first panel image, if the project has one.
async function loadCover(p, media) {
  const id = coverImageId(await getProject(p.id));
  const url = id ? await imageURL(id) : null;
  if (!url || !media.isConnected) return;
  const img = el('img', { className: 'pin-cover', alt: '', draggable: false });
  img.onload = () => media.querySelector('.pin-placeholder')?.replaceWith(img);
  img.src = url;
}

export async function render(container, ctx) {
  const root = el('section', { className: 'screen screen-projects' });
  root.dataset.scn = '01';
  const status = statusCard();
  const sub = subline();
  container.replaceChildren(root);

  function card(p, i) {
    const open = () => ctx.navigate('script', p.id);
    const exp = iconButton('download', 'Eksport .json', { className: 'light' });
    exp.onclick = () => withBusy(busyTarget(exp), toast, async () => {
      const full = await getProject(p.id);
      if (!full) throw new Error('Loyiha topilmadi');
      const missing = await downloadProjectJSON(full);
      if (missing) toast(`${missing} ta rasm topilmadi, faylga kiritilmadi`, 'error');
    });
    const media = el('div', { className: 'pin-media' }, placeholder(p));
    media.addEventListener('click', (e) => { if (!e.target.closest('button')) open(); });
    const actions = el('div', { className: 'pin-actions' },
      el('button', { className: 'primary pin-open', textContent: 'Ochish', onclick: open }),
      el('div', { className: 'pin-tools' },
        iconButton('copy', 'Nusxa', { className: 'light', onclick: () => duplicate(p.id) }),
        exp,
        iconButton('trash', "O'chirish", { className: 'light danger', onclick: () => remove(p) })));
    loadCover(p, media).catch(() => {});
    return el('article', { className: 'pin' }, media, actions,
      el('div', { className: 'pin-body' },
        el('span', { className: 'pin-index', textContent: `/${String(i + 1).padStart(2, '0')}`, ariaHidden: 'true' }),
        el('h3', { textContent: p.name }),
        el('p', { className: 'muted', textContent: `${p.pageCount} sahifa / ${p.panelCount} panel / ${new Date(p.updatedAt).toLocaleString('uz')}` })));
  }

  async function refresh() {
    const list = await listProjects();
    status.setCount(list.length);
    sub.textContent = `> ${list.length} loyiha // mahalliy xotira`;
    const box = list.length
      ? el('div', { className: 'masonry' }, ...list.map((p, i) => card(p, i)))
      : el('div', { className: 'empty-state' },
        el('h2', { textContent: 'Birinchi komiksingizni yarating' }),
        el('p', { textContent: "Hali loyiha yo'q. Yangisini yarating yoki import qiling." }),
        el('button', { className: 'primary', textContent: 'Yangi komiks yaratish', onclick: create }));
    root.querySelector('.list')?.replaceWith(box);
    box.classList.add('list');
  }

  async function create() {
    const name = nameInput.value.trim() || 'Yangi komiks';
    const project = createProject(name);
    await saveProject(project);
    ctx.navigate('script', project.id);
  }

  async function duplicate(id) {
    const src = await getProject(id);
    if (!src) return;
    const copy = structuredClone(src);
    copy.id = uid();
    copy.name = `${src.name} (nusxa)`;
    copy.createdAt = Date.now();
    await saveProject(copy); // images are shared by id, blobs are not copied
    toast('Nusxa yaratildi', 'ok');
    await refresh();
  }

  async function remove(p) {
    const ok = await confirmDialog("Loyihani o'chirish", `"${p.name}" va uning rasmlari o'chiriladi. Davom etasizmi?`, "O'chirish");
    if (!ok) return;
    await deleteProject(p.id);
    toast("Loyiha o'chirildi", 'ok');
    await refresh();
  }

  async function onImport() {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const project = await importFile(file);
      toast(`"${project.name}" import qilindi`, 'ok');
      await refresh();
    } catch (e) {
      toast(e?.message === BAD_FILE_MESSAGE ? e.message : BAD_FILE_MESSAGE, 'error');
    }
  }

  const nameInput = el('input', { type: 'text', placeholder: 'Loyiha nomi', maxLength: 80 });
  nameInput.setAttribute('aria-label', 'Loyiha nomi');
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
  const fileInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  fileInput.addEventListener('change', onImport);

  root.append(
    el('div', { className: 'hero' },
      el('div', { className: 'hero-main' },
        screenTitle('Loyihalar'),
        sub,
        el('div', { className: 'hero-form' },
          nameInput,
          el('button', { className: 'primary', textContent: 'Yaratish', onclick: create }),
          el('button', { textContent: 'Import .json', onclick: () => fileInput.click() }),
          fileInput)),
      status.el),
    el('div', { className: 'list' }));
  await refresh();
}
