import { listProjects, getProject, saveProject, deleteProject, saveImportedImages, imageURL } from '../store/db.js';
import { remapImageIds } from '../store/imagerefs.js';
import { createProject, parseProjectFile, uid, BAD_FILE_MESSAGE, ensurePageCount } from '../core/project.js';
import { coverImageId, projectInitial, nameFromIdea, clampPageCount, PAGE_LIMITS } from '../core/uihelpers.js';
import { DEFAULTS } from '../core/defaults.js';
import { loadSettings } from '../store/settings.js';
import { downloadProjectJSON, withBusy } from '../export/export.js';
import { confirmDialog, toast } from './dialogs.js';
import { el, field, chipGroup, screenTitle, subline, requestAutoStart, templateChips } from './common.js';
import { statusCard } from './statusCard.js';
import { iconButton, busyTarget } from './icons.js';
import { attachIdeaAssist } from './ideaAssist.js';
import { micButton } from './voice.js';
import { createSequel, translateCopy } from './projectActions.js';
import { openProjectSettings } from './projectSettings.js';
import { TEMPLATES, TONE_LABELS, AUDIENCE_LABELS } from '../core/templates.js';

function dataUrlToBlob(url) {
  const comma = url.indexOf(',');
  const mime = url.slice(5, url.indexOf(';'));
  const bin = atob(url.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

async function importFile(file) {
  const parsed = parseProjectFile(await file.text());
  // fresh ids: an import never shares (or overwrites) blobs with existing projects
  const { project, images } = remapImageIds(parsed.project, parsed.images, uid);
  const entries = [];
  for (const [id, url] of images) entries.push([id, dataUrlToBlob(url)]); // decode all first; throws on bad base64
  await saveImportedImages(entries);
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
        iconButton('sliders', 'Loyiha sozlamalari', { className: 'light', onclick: () => projectSettings(p.id) }),
        iconButton('sequel', 'Davomini yaratish', { className: 'light', onclick: (e) => createSequel(p.id, e.currentTarget, ctx) }),
        iconButton('globe', 'Tarjima qilish', { className: 'light', onclick: (e) => translateCopy(p.id, e.currentTarget, refresh) }),
        exp,
        iconButton('trash', "O'chirish", { className: 'light danger', onclick: () => remove(p) })));
    loadCover(p, media).catch(() => {});
    return el('article', { className: 'pin' }, media, actions,
      el('div', { className: 'pin-body' },
        el('span', { className: 'pin-index', textContent: `/${String(i + 1).padStart(2, '0')}`, ariaHidden: 'true' }),
        el('h3', { textContent: p.name }),
        el('p', { className: 'muted', textContent: `${p.pageCount} sahifa / ${p.panelCount} panel / ${new Date(p.updatedAt).toLocaleString('uz')}` })));
  }

  // "Loyiha sozlamalari": overrides of the global settings for this project only
  async function projectSettings(id) {
    const full = await getProject(id);
    if (!full) { toast('Loyiha topilmadi', 'error'); return; }
    if (!(await openProjectSettings(full, loadSettings()))) return;
    await saveProject(full);
    toast('Loyiha sozlamalari saqlandi', 'ok');
    await refresh();
  }

  async function refresh() {
    const list = await listProjects();
    status.setCount(list.length);
    sub.textContent = `> ${list.length} loyiha // mahalliy xotira`;
    const box = list.length
      ? el('div', { className: 'masonry' }, ...list.map((p, i) => card(p, i)))
      : el('div', { className: 'empty-state' },
        el('h2', { textContent: 'Birinchi komiksingizni yarating' }),
        el('p', { textContent: "Hali loyiha yo'q. Yuqorida g'oyani yozing va Komiks yaratish tugmasini bosing yoki import qiling." }),
        el('button', { className: 'primary', textContent: "G'oya yozish", onclick: () => idea.focus() }));
    root.querySelector('.list')?.replaceWith(box);
    box.classList.add('list');
  }

  // One step: project from the idea -> Komiks screen, which confirms once and runs
  // script -> panels -> character sheets -> images (generateComic writes the script first).
  async function createFull() {
    const text = idea.value.trim();
    if (!text) { toast("Avval g'oyani yozing", 'error'); idea.focus(); return; }
    const story = loadSettings().comic.story;
    const project = createProject(nameFromIdea(text), { review: loadSettings().comic.gen.review, style: styleSel.value });
    // a tone/audience other than the settings' (e.g. from a template) stays with this project
    if (tone.value !== story.tone || audience.value !== story.audience) project.story = { tone: tone.value, audience: audience.value };
    project.idea = text;
    project.pageCountTarget = clampPageCount(count.value);
    ensurePageCount(project, loadSettings().comic.panel.perPage); // panels = pages x panels per page
    project.defaultTemplate = template;
    if (template !== 'dyn') project.pages[0].template = template;
    project.language = lang.value;
    await saveProject(project);
    requestAutoStart(project.id);
    ctx.navigate('comic', project.id);
  }

  // Advanced path: an empty project, script written by hand on the Script screen.
  async function createBlank() {
    const s = loadSettings(); // Umumiy: default style and page count of new projects
    const project = createProject('Yangi komiks', { review: s.comic.gen.review, style: s.general.defaultStyle, pages: s.general.defaultPages, perPage: s.comic.panel.perPage });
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
    await saveProject(copy); // images are shared by id (never overwritten), blobs are not copied
    toast('Nusxa yaratildi', 'ok');
    await refresh();
  }

  async function remove(p) {
    const ok = !loadSettings().general.confirmDelete // Umumiy: "Loyihani o'chirishdan oldin so'rash"
      || await confirmDialog("Loyihani o'chirish", `"${p.name}" va uning rasmlari o'chiriladi. Davom etasizmi?`, "O'chirish");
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

  const idea = el('textarea', { rows: 4, placeholder: "Masalan: 1000-darajali qahramon qayta tug'ilib, 1-sinfga boradi" });
  idea.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) createFull(); });
  const assist = attachIdeaAssist(idea, { getLanguage: () => lang.value, getStory: () => ({ ...loadSettings().comic.story, tone: tone.value, audience: audience.value }) });
  const mic = micButton(() => idea, { getLanguage: () => lang.value });
  const count = el('input', { type: 'number', min: PAGE_LIMITS[0], max: PAGE_LIMITS[1], value: loadSettings().general.defaultPages });
  count.setAttribute('aria-label', `Sahifalar soni (${PAGE_LIMITS[0]}-${PAGE_LIMITS[1]})`);
  const countHint = el('span', { className: 'count-hint' });
  const updateHint = () => {
    const pages = clampPageCount(count.value);
    countHint.textContent = `> ${pages} sahifa // ${pages * loadSettings().comic.panel.perPage} kadr`;
  };
  count.oninput = () => { if (count.value !== '') updateHint(); };
  count.onchange = () => { count.value = clampPageCount(count.value); updateHint(); };
  updateHint();
  let template = loadSettings().comic.panel.template; // "Komiks ko'rinishi" default template
  const templates = chipGroup('Sahifa shabloni', templateChips(), template, (n) => { template = n; }, { small: true });
  const lang = el('select');
  lang.setAttribute('aria-label', 'Til');
  for (const [v, t] of [['uz', "O'zbekcha"], ['en', 'English'], ['ru', 'Русский']]) lang.append(el('option', { value: v, textContent: t, selected: v === DEFAULTS.language }));
  const select = (label, options, value) => {
    const s = el('select');
    s.setAttribute('aria-label', label);
    for (const [v, t] of options) s.append(el('option', { value: v, textContent: t, selected: v === value }));
    return s;
  };
  const styleSel = select('Uslub', DEFAULTS.styles.map((v) => [v, v]), loadSettings().general.defaultStyle);
  const tone = select('Ohang', TONE_LABELS, loadSettings().comic.story.tone);
  const audience = select('Auditoriya', AUDIENCE_LABELS, loadSettings().comic.story.audience);
  // "Shablonlar": a starter fills the idea, style, pages, tone and audience
  const starters = el('div', { className: 'starters', role: 'group' }, ...TEMPLATES.map((t) => el('button', {
    type: 'button', className: 'chip', textContent: t.name, onclick: () => {
      idea.value = t.idea;
      idea.dispatchEvent(new Event('input', { bubbles: true }));
      styleSel.value = t.style;
      count.value = t.pages;
      updateHint();
      tone.value = t.tone;
      audience.value = t.audience;
      idea.focus();
    },
  })));
  starters.setAttribute('aria-label', 'Shablonlar');
  const opt = (label, control) => el('div', { className: 'setting' }, el('span', { className: 'pill-label', textContent: label }), control);
  const steps = [
    ["G'oya yozing", "Bir-ikki gap yetarli: kim, qayerda, nima bo'ladi."],
    ['Komiks yaratish tugmasini bosing', "AI ssenariy yozadi, kadrlarga bo'ladi, personajlar va rasmlarni chizadi."],
    ['Tayyor — tahrirlang, PNG/PDF yuklang', "Matn va rasmlarni o'zgartiring, sahifalarni yuklab oling."],
  ];
  const how = el('section', { className: 'how' },
    el('h2', { className: 'visually-hidden', textContent: 'Qanday ishlaydi?' }),
    el('ol', { className: 'how-steps' }, ...steps.map(([t, hint], i) => el('li', {},
      el('span', { className: 'how-num', textContent: `/${i + 1}`, ariaHidden: 'true' }),
      el('strong', { textContent: t }), el('span', { className: 'how-hint', textContent: hint })))),
    el('p', { className: 'how-note' }, el('b', { textContent: 'Qanday ishlaydi? ' }),
      "Pufakchalardagi matnni Komiks sahifasida kadr ustidagi Tahrir tugmasini bosib tahrirlash mumkin; pufakchalarni sudrab joyini o'zgartiring."));
  const fileInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
  fileInput.addEventListener('change', onImport);

  root.append(
    el('div', { className: 'hero' },
      el('div', { className: 'hero-main' },
        screenTitle('Yangi komiks', '01'),
        sub,
        el('div', { className: 'idea-hero' },
          field("G'oya", idea),
          el('div', { className: 'starters-row' }, el('span', { className: 'pill-label', textContent: 'Shablonlar' }), starters),
          el('div', { className: 'idea-tools' }, mic, assist.button, assist.live),
          el('div', { className: 'settings-row' },
            opt('Sahifalar', el('div', { className: 'count-pill' }, count)),
            countHint,
            opt('Shablon', templates),
            opt('Til', el('div', { className: 'select-pill' }, lang)),
            opt('Uslub', el('div', { className: 'select-pill' }, styleSel)),
            opt('Ohang', el('div', { className: 'select-pill' }, tone)),
            opt('Auditoriya', el('div', { className: 'select-pill' }, audience))),
          el('button', { className: 'primary big make-btn', textContent: 'Komiks yaratish', onclick: createFull })),
        el('div', { className: 'hero-links' },
          el('button', { textContent: 'Import .json', onclick: () => fileInput.click() }),
          el('button', { type: 'button', className: 'link-btn', textContent: "Bo'sh loyiha (ssenariyni o'zim yozaman)", onclick: createBlank }),
          fileInput)),
      status.el),
    how,
    el('h2', { className: 'list-title', textContent: 'Loyihalar' }),
    el('div', { className: 'list' }));
  await refresh();
}
