import { listProjects, getProject, saveProject, deleteProject, saveImage } from '../store/db.js';
import { createProject, parseProjectFile, uid, BAD_FILE_MESSAGE } from '../core/project.js';
import { downloadProjectJSON, withBusy } from '../export/export.js';
import { confirmDialog, toast } from './dialogs.js';

function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...children);
  return e;
}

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

export async function render(container, ctx) {
  const root = el('section');
  container.replaceChildren(root);

  async function refresh() {
    const list = await listProjects();
    const grid = el('div', { className: 'grid' });
    if (!list.length) grid.append(el('p', { className: 'muted', textContent: "Hali loyiha yo'q. Yangisini yarating yoki import qiling." }));
    for (const p of list) {
      const card = el('article', { className: 'card' },
        el('h3', { textContent: p.name }),
        el('p', { className: 'muted', textContent: `${p.pageCount} sahifa · ${p.panelCount} panel · ${new Date(p.updatedAt).toLocaleString('uz')}` }));
      const row = el('div', { className: 'row' });
      const exp = el('button', { textContent: 'Eksport .json' });
      exp.onclick = () => withBusy(exp, toast, async () => {
        const full = await getProject(p.id);
        if (!full) throw new Error('Loyiha topilmadi');
        const missing = await downloadProjectJSON(full);
        if (missing) toast(`${missing} ta rasm topilmadi, faylga kiritilmadi`, 'error');
      });
      row.append(
        el('button', { className: 'primary', textContent: 'Ochish', onclick: () => ctx.navigate('script', p.id) }),
        el('button', { textContent: 'Nusxa', onclick: () => duplicate(p.id) }),
        exp,
        el('button', { className: 'danger', textContent: "O'chirish", onclick: () => remove(p) }));
      card.append(row);
      grid.append(card);
    }
    root.querySelector('.list')?.replaceWith(grid);
    grid.classList.add('list');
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
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
  const fileInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  fileInput.addEventListener('change', onImport);

  root.append(
    el('h1', { textContent: 'Loyihalar' }),
    el('div', { className: 'row bar' },
      nameInput,
      el('button', { className: 'primary', textContent: 'Yaratish', onclick: create }),
      el('button', { textContent: 'Import .json', onclick: () => fileInput.click() }),
      fileInput),
    el('div', { className: 'list' }));
  await refresh();
}
