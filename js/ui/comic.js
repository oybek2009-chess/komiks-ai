import { PAGE, panelRects } from '../core/layout.js';
import { confirmPlan, runActions, templateOptions } from '../core/comicmath.js';
import { generateComic } from '../core/generate.js';
import { PROVIDERS } from '../ai/providers/index.js';
import { getImage, saveImage, saveProject, imageURL } from '../store/db.js';
import { loadSettings } from '../store/settings.js';
import { confirmPaidFor } from './aiRun.js';
import { confirmDialog, toast } from './dialogs.js';
import { downloadPagePNG, downloadPDF, withBusy } from '../export/export.js';
import { mountBubble, openPanelEditor } from './bubbleEditor.js';
import { el, chipGroup, projectScreen, takeAutoStart, projectChanged } from './common.js';
import { icon, iconButton, busyTarget } from './icons.js';

const STAGES = {
  script: 'Ssenariy yozilmoqda',
  split: "Kadrlarga bo'linmoqda",
  characters: 'Personajlar chizilmoqda',
  images: 'Rasmlar chizilmoqda',
};
const TITLES = {
  all: 'Butun komiksni yaratish?',
  images: 'Rasmlarni chizish?',
  missing: 'Qolgan rasmlarni chizish?',
  allOneProvider: 'Hammasini bitta xizmatda qayta chizish?',
};

export async function render(container, ctx) {
  let abort = null;
  let disposed = false;
  let teardown = () => {};
  const cleanup = await projectScreen(container, ctx, 'Komiks', (root, project, save) => {
    let exporting = false;
    const locked = () => abort !== null || exporting;
    const runExport = async (btn, fn) => {
      if (locked()) return;
      exporting = true;
      big.disabled = true;
      await withBusy(btn, toast, fn);
      exporting = false;
      if (!disposed) draw();
    };
    const pagesBox = el('div', { className: 'pages' });
    const actions = el('div', { className: 'menu-items' });
    const status = el('p', { className: 'status', role: 'status' });
    const bar = el('progress', { max: 1, value: 0 });
    bar.setAttribute('aria-label', 'Jarayon');
    const stage = el('span', { className: 'stage' });
    const stop = el('button', { textContent: 'Bekor qilish', onclick: () => abort?.abort() });
    const progress = el('div', { className: 'progress', hidden: true }, el('div', { className: 'progress-info' }, stage, bar), stop);
    const big = el('button', { className: 'primary big', textContent: 'Generatsiya', onclick: () => run('all') });
    const pdf = el('button', { type: 'button', textContent: 'PDF yuklab olish' });
    pdf.onclick = () => runExport(pdf, () => downloadPDF(project));

    // Overflow menu (disclosure) with the secondary actions.
    const menu = el('div', { className: 'menu', id: 'comic-more', hidden: true }, pdf, actions);
    const more = iconButton('more', 'Boshqa amallar');
    more.setAttribute('aria-expanded', 'false');
    more.setAttribute('aria-controls', 'comic-more');
    const setMenu = (open) => { menu.hidden = !open; more.setAttribute('aria-expanded', String(open)); };
    more.onclick = () => setMenu(menu.hidden);
    const wrap = el('div', { className: 'menu-wrap' }, menu, more);
    const onDocDown = (e) => { if (!menu.hidden && !wrap.contains(e.target)) setMenu(false); };
    const onKey = (e) => { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); more.focus(); } };
    document.addEventListener('pointerdown', onDocDown);
    document.addEventListener('keydown', onKey);
    document.body.classList.add('has-actionbar');
    teardown = () => {
      document.removeEventListener('pointerdown', onDocDown);
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('has-actionbar');
    };

    root.append(status, el('div', { className: 'stage-bg' }, pagesBox),
      el('div', { className: 'actionbar' }, big, progress, wrap));

    function panelEl(page, panel, rect, index) {
      const p = el('div', { className: 'panel' });
      Object.assign(p.style, {
        left: `${(rect.x / PAGE.width) * 100}%`, top: `${(rect.y / PAGE.height) * 100}%`,
        width: `${(rect.w / PAGE.width) * 100}%`, height: `${(rect.h / PAGE.height) * 100}%`,
      });
      if (panel.imageId) {
        const img = el('img', { alt: panel.description ?? '', draggable: false });
        p.append(img);
        imageURL(panel.imageId).then((u) => { if (u && !disposed) img.src = u; });
      } else {
        p.append(el('div', { className: `empty${panel.status === 'error' ? ' error' : ''}`, textContent: panel.status === 'error' ? (panel.error || 'Xatolik') : `Kadr ${index + 1}` }));
      }
      if (panel.provider) p.append(el('span', { className: 'badge', textContent: panel.provider }));
      for (const d of panel.dialogue ?? []) mountBubble(p, d, rect, { isLocked: locked, onChange: () => save() });
      p.append(el('div', { className: 'pbar' },
        iconButton('redraw', 'Qayta chizish', { className: 'light', disabled: locked(), onclick: () => run('images', [panel.id]) }),
        iconButton('edit', 'Tahrir', { className: 'light', disabled: locked(), onclick: () => openPanelEditor(project, panel, () => { draw(); save(); }) })));
      return p;
    }

    function pageEl(page, n) {
      const rects = panelRects(page.template);
      const sheet = el('div', { className: 'page' });
      page.panels.forEach((panel, i) => { if (rects[i]) sheet.append(panelEl(page, panel, rects[i], i)); });
      const templates = chipGroup(`${n}-sahifa shabloni`,
        templateOptions(page.panels.length, page.template).map((t) => [t, String(t)]), page.template,
        (t) => { page.template = t; draw(); save(); }, { small: true, disabled: locked() });
      const png = el('button', { type: 'button', className: 'icon-pill', disabled: locked() }, icon('download', 18), el('span', { textContent: 'PNG' }));
      png.setAttribute('aria-label', 'PNG yuklab olish');
      png.title = 'PNG yuklab olish';
      png.onclick = () => runExport(busyTarget(png), () => downloadPagePNG(project, n - 1));
      return el('div', { className: 'page-wrap' },
        el('div', { className: 'page-head' }, el('strong', { textContent: `${n}-sahifa` }), templates, png), sheet);
    }

    // No panels yet: point at the next step (draw from the script, or write one first).
    function emptyState() {
      if (project.script?.trim()) {
        return el('div', { className: 'empty-state' },
          el('h2', { textContent: 'Ssenariy tayyor' }),
          el('p', { textContent: 'Rasmlarni chizish uchun Generatsiya tugmasini bosing' }),
          el('button', { className: 'primary big', textContent: 'Generatsiya', disabled: locked(), onclick: () => run('all') }));
      }
      return el('div', { className: 'empty-state' },
        el('h2', { textContent: 'Avval ssenariy yozing' }),
        el('p', { textContent: "Ssenariy yoki g'oya bo'lsa, komiksni chizish mumkin." }),
        el('button', { className: 'primary', textContent: 'Ssenariyga o\'tish', onclick: () => ctx.navigate('script', project.id) }));
    }

    function draw() {
      const pages = project.pages.filter((pg) => pg.panels.length);
      pagesBox.replaceChildren(...(pages.length
        ? pages.map((pg, i) => pageEl(pg, i + 1))
        : [emptyState()]));
      const list = runActions(project);
      actions.replaceChildren(...list.map((a) =>
        el('button', { type: 'button', textContent: a.label, disabled: locked(), onclick: () => { setMenu(false); run(a.mode); } })));
      big.disabled = locked();
      pdf.disabled = locked() || !pages.length;
    }

    function onProgress(p) {
      if (disposed) return;
      bar.max = Math.max(1, p.total);
      bar.value = p.done;
      stage.textContent = `${STAGES[p.stage] ?? p.stage}${p.total > 1 ? ` ${p.done}/${p.total}` : ''}${p.provider ? ` (${p.provider})` : ''}`;
      status.textContent = p.message ?? '';
      draw();
    }

    async function run(mode, panelIds) {
      if (locked()) return;
      const settings = loadSettings();
      if (!panelIds) {
        const plan = confirmPlan(project, settings, PROVIDERS, mode);
        if (!(await confirmDialog(TITLES[mode], plan.message, 'Boshlash', { danger: false }))) return;
        if (disposed || locked()) return;
      }
      await save.now();
      if (disposed || locked()) return;
      abort = new AbortController();
      progress.hidden = false;
      big.hidden = true;
      setMenu(false);
      status.textContent = '';
      stage.textContent = '';
      bar.value = 0;
      draw();
      try {
        const { failed } = await generateComic(project, {
          settings, providers: PROVIDERS, saveImage, loadImage: getImage, saveProject,
          confirmPaid: confirmPaidFor(settings), onProgress, signal: abort.signal, mode, panelIds,
        });
        if (disposed) return;
        if (failed) toast(`${failed} ta rasm chizilmadi`, 'error');
        else if (!project.pages.some((pg) => pg.panels.some((p) => p.status === 'done'))) toast("Kadrlar tayyor. Rasmlarni chizishingiz mumkin", 'ok');
        else toast('Tayyor', 'ok');
      } catch (e) {
        if (disposed) return;
        if (e?.name === 'AbortError') toast("To'xtatildi. Tayyor kadrlar saqlandi");
        else { status.textContent = e?.message || 'Xatolik yuz berdi'; toast(status.textContent, 'error'); }
      } finally {
        abort = null;
        if (!disposed) { progress.hidden = true; big.hidden = false; draw(); projectChanged(project); }
      }
    }

    draw();
    if (takeAutoStart(project.id)) run('all'); // one-shot from the Script screen's "next step"
  }, 'comic');
  if (!cleanup) return undefined;
  return () => { disposed = true; abort?.abort(); teardown(); cleanup(); };
}
