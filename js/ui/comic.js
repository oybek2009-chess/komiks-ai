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
import { el, projectScreen } from './common.js';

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
    const actions = el('div', { className: 'row' });
    const status = el('p', { className: 'muted' });
    const bar = el('progress', { max: 1, value: 0 });
    const stage = el('span', { className: 'muted' });
    const stop = el('button', { textContent: 'Bekor qilish', onclick: () => abort?.abort() });
    const progress = el('div', { className: 'row progress', hidden: true }, bar, stage, stop);
    const big = el('button', { className: 'primary big', textContent: 'GENERATSIYA', onclick: () => run('all') });
    const pdf = el('button', { textContent: 'PDF yuklab olish' });
    pdf.onclick = () => runExport(pdf, () => downloadPDF(project));
    root.append(el('div', { className: 'row' }, big, pdf), progress, status, actions, pagesBox);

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
        p.append(el('div', { className: 'empty', textContent: panel.status === 'error' ? (panel.error || 'Xatolik') : `Kadr ${index + 1}` }));
      }
      if (panel.provider) p.append(el('span', { className: 'badge', textContent: panel.provider }));
      for (const d of panel.dialogue ?? []) mountBubble(p, d, rect, { isLocked: locked, onChange: () => save() });
      p.append(el('div', { className: 'pbar' },
        el('button', { textContent: 'Qayta chizish', disabled: locked(), onclick: () => run('images', [panel.id]) }),
        el('button', { textContent: 'Tahrir', disabled: locked(), onclick: () => openPanelEditor(project, panel, () => { draw(); save(); }) })));
      return p;
    }

    function pageEl(page, n) {
      const rects = panelRects(page.template);
      const sheet = el('div', { className: 'page' });
      page.panels.forEach((panel, i) => { if (rects[i]) sheet.append(panelEl(page, panel, rects[i], i)); });
      const sel = el('select', { disabled: locked() });
      for (const t of templateOptions(page.panels.length, page.template)) {
        sel.append(el('option', { value: t, textContent: `${t} kadr`, selected: t === page.template }));
      }
      sel.onchange = () => { page.template = Number(sel.value); draw(); save(); };
      const png = el('button', { textContent: 'PNG yuklab olish', disabled: locked() });
      png.onclick = () => runExport(png, () => downloadPagePNG(project, n - 1));
      return el('div', { className: 'page-wrap' },
        el('div', { className: 'row' }, el('strong', { textContent: `${n}-sahifa` }), sel, png), sheet);
    }

    function draw() {
      const pages = project.pages.filter((pg) => pg.panels.length);
      pagesBox.replaceChildren(...(pages.length
        ? pages.map((pg, i) => pageEl(pg, i + 1))
        : [el('p', { className: 'muted', textContent: "Hali kadrlar yo'q. GENERATSIYA tugmasini bosing." })]));
      actions.replaceChildren(...runActions(project).map((a) =>
        el('button', { textContent: a.label, disabled: locked(), onclick: () => run(a.mode) })));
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
        if (!disposed) { progress.hidden = true; draw(); }
      }
    }

    draw();
  });
  if (!cleanup) return undefined;
  return () => { disposed = true; abort?.abort(); cleanup(); };
}
