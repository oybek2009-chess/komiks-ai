import { PAGE, pageSlots, pageBackground, isDynamic, dynamicVariants, assignTemplate, DYNAMIC_COUNTS, interiorAnchor } from '../core/layout.js';
import { confirmPlan, runActions, templateOptions, runSteps, stageLabel, normalizeSfxList, letterStyle } from '../core/comicmath.js';
import { sfxAllowance } from '../core/pagedeco.js';
import { pageImageType } from '../core/exportopts.js';
import { BORDER, DEFAULT_LOOK, measureText } from '../export/render.js';
import { placeImage, createFraming } from './framing.js';
import { borderSvg, pageUnderlay, pageOverlay } from './pageDeco.js';
import { pageChapter } from '../core/chapters.js';
import { useComicLook } from '../export/look.js';
import { PAGE_PRESETS, LIMITS, normalizeProjectPage, layoutAllow } from '../core/comicsettings.js';
import { fitPageOverlays, slotLimits, fitBubbleBox, fitSfx } from '../core/panelfit.js';
import { generateComic } from '../core/generate.js';
import { PROVIDERS } from '../ai/providers/index.js';
import { getImage, saveImage, saveProject, imageURL, sweepOrphanImagesSoon } from '../store/db.js';
import { loadSettings } from '../store/settings.js';
import { confirmPaidFor, imageCheckerFor, switchToast } from './aiRun.js';
import { projectSettings } from '../core/projectopts.js';
import { openProjectSettings } from './projectSettings.js';
import { confirmPuter } from './puterConsent.js';
import { confirmDialog, toast } from './dialogs.js';
import { downloadPagePNG, downloadPanelPNG, downloadPDF, withBusy } from '../export/export.js';
import { panelPlace } from '../core/pdfsheets.js';
import { mountBubble, mountConnectors, mountSfx, openPanelEditor, closePanelEditors } from './bubbleEditor.js';
import { el, chipGroup, projectScreen, takeAutoStart, projectChanged, subline, trackWrite, reducedMotion } from './common.js';
import { reviewState } from '../core/uihelpers.js';
import { icon, iconButton, busyTarget } from './icons.js';
import { createEditor } from './comicEdit.js';
import { openPanelMenu, openChangeDialog, closePanelMenu } from './panelMenu.js';
import { shareControls } from './comicShare.js';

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
    const rendering = el('span', { className: 'rendering', textContent: '>RENDERING… 0%' });
    rendering.setAttribute('aria-hidden', 'true');
    const sub = subline();
    root.querySelector('h1').after(sub);
    const stop = el('button', { textContent: 'Bekor qilish', onclick: () => abort?.abort() });
    const progress = el('div', { className: 'progress', hidden: true }, el('div', { className: 'progress-info' }, rendering, stage, bar), stop);
    const big = el('button', { className: 'primary big', textContent: 'Generatsiya', onclick: () => run('all') });
    const pdf = el('button', { type: 'button', textContent: 'PDF yuklab olish' });
    pdf.onclick = () => runExport(pdf, () => downloadPDF(project));
    const ownSettings = el('button', { type: 'button', textContent: 'Loyiha sozlamalari' });
    ownSettings.onclick = async () => { setMenu(false); if (!locked() && await openProjectSettings(project, loadSettings())) { await save.now(); if (!disposed) { drawPageSet(); draw(); } } };

    const sharing = shareControls(project, runExport); // O'qish, HTML file, Ulashish
    // Overflow menu (disclosure) with the secondary actions.
    const menu = el('div', { className: 'menu', id: 'comic-more', hidden: true }, pdf, ...sharing.menu, ownSettings, actions);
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
      editor.dispose();
      closePanelMenu();
      sharing.dispose();
    };

    // Review mode (Avval kadrlarni ko'rib chiqish): panels are split but not drawn yet.
    let reviewing = false;
    const bannerText = el('p');
    const drawBtn = el('button', { type: 'button', className: 'primary', textContent: 'Rasmlarni chizish', onclick: () => run('missing') });
    const banner = el('div', { className: 'review-banner', hidden: true }, bannerText, drawBtn);
    const speaker = (id) => (id == null ? 'Hikoyachi' : (project.characters ?? []).find((c) => c.id === id)?.name || '(nomsiz)');
    function reviewText(panel, index) {
      return el('div', { className: 'review-text' },
        el('strong', { textContent: `Kadr ${index + 1}` }),
        el('p', { textContent: panel.description || '—' }),
        ...(panel.dialogue ?? []).map((d) => el('p', { className: 'line-text' },
          el('b', { textContent: `${speaker(d.characterId)}: ` }), d.text)));
    }

    // ⚙ Sahifa: this project's own page size, gutter and background (project.page)
    const pageBtn = el('button', { type: 'button', className: 'page-set-btn', textContent: '⚙ Sahifa' });
    pageBtn.setAttribute('aria-expanded', 'false');
    const pageSet = el('div', { className: 'page-set', hidden: true });
    function drawPageSet() {
      const cur = normalizeProjectPage(project.page) ?? {};
      const setPage = (patch) => {
        const next = normalizeProjectPage({ ...cur, ...patch }) ?? {};
        for (const [k, v] of Object.entries(patch)) if (v === undefined) delete next[k];
        if (Object.keys(next).length) project.page = next; else delete project.page;
        save(); drawPageSet(); draw();
      };
      const gutter = el('input', { type: 'range', min: LIMITS.gutter[0], max: LIMITS.gutter[1], value: cur.gutter ?? useComicLook(project).comic.page.gutter });
      gutter.setAttribute('aria-label', 'Kadrlar orasi (px)');
      gutter.onchange = () => setPage({ gutter: Number(gutter.value) });
      pageSet.replaceChildren(
        el('div', { className: 'cs-row' }, el('span', { className: 'cs-label', textContent: "O'lcham" }),
          chipGroup("Sahifa o'lchami", [['', 'Umumiy'], ...Object.entries(PAGE_PRESETS).map(([k, p]) => [k, p.label])], cur.preset ?? '', (v) => setPage({ preset: v || undefined }), { small: true, disabled: locked() })),
        el('div', { className: 'cs-row' }, el('span', { className: 'cs-label', textContent: 'Kadrlar orasi' }), gutter),
        el('div', { className: 'cs-row' }, el('span', { className: 'cs-label', textContent: 'Fon' }),
          chipGroup('Sahifa foni', [['', 'Umumiy'], ['white', 'Oq'], ['cream', 'Krem'], ['black', 'Qora']], cur.bg ?? '', (v) => setPage({ bg: v || undefined }), { small: true, disabled: locked() })),
        el('button', { type: 'button', className: 'cs-reset', textContent: '↺ Standart', disabled: locked(), onclick: () => { delete project.page; save(); drawPageSet(); draw(); } }));
    }
    pageBtn.onclick = () => {
      pageSet.hidden = !pageSet.hidden;
      pageBtn.setAttribute('aria-expanded', String(!pageSet.hidden));
      if (!pageSet.hidden) drawPageSet();
    };

    // Undo/redo, page tools and panel moves (comicEdit.js); every edit goes through editor.commit()
    const editor = createEditor({ project, save, isLocked: locked, redraw: () => draw() });
    editor.buttons.setAttribute('aria-label', 'Tahrir tarixi');

    root.append(status, banner, el('div', { className: 'page-set-wrap' }, editor.buttons, pageBtn, pageSet), el('div', { className: 'stage-bg' }, pagesBox),
      el('div', { className: 'actionbar' }, big, progress, sharing.read, wrap));

    const pct = (v, total) => `${(v / total) * 100}%`;

    let look = DEFAULT_LOOK; // "Komiks ko'rinishi": set by draw() for this project
    let bg = DEFAULT_LOOK.bg; // the page colour being drawn (borders of the double style use it)
    const framing = createFraming(() => editor.commit());
    let imgLabel = 'PNG';

    function panelEl(page, panel, slot, index, caps, limits, allow = Infinity) {
      const rect = slot.box;
      const poly = !slot.rect;
      const sfx = normalizeSfxList(panel.sfx);
      const styled = look.borderStyle !== 'solid'; // double / rough borders are drawn as SVG on rect panels too
      const p = el('div', { className: `panel${poly ? ' poly' : ''}${slot.frameless ? ' frameless' : ''}${slot.inset ? ' inset' : ''}${sfx.length ? ' has-sfx' : ''}${styled ? ' sborder' : ''}` });
      Object.assign(p.style, {
        left: `${(rect.x / PAGE.width) * 100}%`, top: `${(rect.y / PAGE.height) * 100}%`,
        width: `${(rect.w / PAGE.width) * 100}%`, height: `${(rect.h / PAGE.height) * 100}%`,
      });
      let host = p;
      if (poly) {
        p.style.zIndex = String(slot.z + 1);
        host = el('div', { className: 'pclip' });
        host.style.clipPath = `polygon(${slot.pts.map(([x, y]) => `${pct(x - rect.x, rect.w)} ${pct(y - rect.y, rect.h)}`).join(', ')})`;
        p.append(host);
      } else if (styled) {
        host = el('div', { className: 'pclip' }); // the picture stays clipped, the border may overhang
        p.append(host);
      }
      let img = null;
      if (panel.imageId) {
        img = el('img', { alt: panel.description ?? '', draggable: false });
        img.addEventListener('load', () => placeImage(img, panel, rect));
        host.append(img);
        imageURL(panel.imageId).then((u) => { if (u && !disposed) img.src = u; });
      } else {
        host.append(reviewing && panel.status !== 'error'
          ? reviewText(panel, index)
          : el('div', { className: `empty${panel.status === 'error' ? ' error' : ''}`, textContent: panel.status === 'error' ? (panel.error || 'Xatolik') : `Kadr ${index + 1}` }));
      }
      if ((poly || styled) && !slot.frameless && look.border > 0) p.append(borderSvg(slot, look, index, bg));
      const badge = panel.provider ? el('span', { className: 'badge', textContent: panel.provider }) : null;
      if (badge && !poly) p.append(badge);
      // while reviewing, the dialogue is listed as text in the frame instead of drawn as bubbles
      if (!reviewing) {
        // legacy rect panels clip their bubbles like the export does; SFX may still stick out
        const talk = poly ? p : el('div', { className: 'ptalk' });
        if (!poly) p.append(talk);
        const style = letterStyle(look);
        const redraw = mountConnectors(talk, panel, rect, style);
        const constrain = (d) => fitBubbleBox(d, rect, limits.region, measureText, { upper: caps, style });
        const R = limits.region; // bubbles snap to the edges of the panel's lettering area
        const snap = { xs: [(R.x - rect.x) / rect.w, (R.x + R.w - rect.x) / rect.w], ys: [(R.y - rect.y) / rect.h, (R.y + R.h - rect.y) / rect.h] };
        for (const d of panel.dialogue ?? []) mountBubble(talk, d, rect, { isLocked: locked, onChange: () => editor.commit(), onMove: redraw, upper: caps, style, constrain, snap });
        if (sfx.length && look.sfx) {
          panel.sfx = sfx;
          for (const s of sfx.slice(0, allow)) mountSfx(p, s, rect, { isLocked: locked, onChange: () => editor.commit(), constrain: (v) => fitSfx(v, rect, limits.sfxRegion), look, snap: { xs: [0, 1], ys: [0, 1] } });
        }
      }
      const pbar = el('div', { className: 'pbar' },
        iconButton('redraw', 'Qayta chizish', { className: 'light', disabled: locked(), onclick: () => run('images', [panel.id]) }),
        iconButton('edit', 'Tahrir', { className: 'light', disabled: locked(), onclick: () => openPanelEditor(project, panel, () => { editor.commit(); draw(); }) }),
        ...(img ? [iconButton('frame', 'Rasmni joylash', { className: 'light', disabled: locked(), onclick: () => framing.open(p, host, img, panel, rect) })] : []),
        panelMenuButton(panel));
      if (poly) {
        // the bounding box overlaps neighbours: anchor the tools at a point inside the polygon
        const [ax, ay] = interiorAnchor(slot.pts);
        const corner = el('div', { className: 'pcorner' }, pbar, ...(badge ? [badge] : []));
        Object.assign(corner.style, { right: pct(rect.x + rect.w - ax, rect.w), top: pct(ay - rect.y, rect.h) });
        p.append(corner);
      } else p.append(pbar);
      return p;
    }

    // DINAMIK chip: picks a fitting dynamic layout; pressed again it shuffles to another variant.
    function nextDynamic(page, pages) {
      const variants = dynamicVariants(page.panels.length, layoutAllow(loadSettings().comic)); // KADR: frameless / inset allowed?
      if (isDynamic(page.template)) {
        const i = variants.findIndex((v) => v.id === page.template);
        return variants[(i + 1) % variants.length].id;
      }
      const idx = pages.indexOf(page);
      const prev = pages[idx - 1]?.template;
      return assignTemplate(page.panels, variants, idx + 1, isDynamic(prev) ? prev : null);
    }

    function pageEl(page, n, index, caps) {
      const slots = pageSlots(page.template);
      const sheet = el('div', { className: 'page' });
      bg = pageBackground(page, look.bg);
      sheet.style.background = bg;
      sheet.style.aspectRatio = `${PAGE.width} / ${PAGE.height}`;
      sheet.style.setProperty('--pborder-k', String(look.border / BORDER));
      sheet.style.setProperty('--pborder-c', look.borderColor);
      sheet.style.setProperty('--sfx-k', String(look.sfxScale));
      sheet.style.setProperty('--prad-k', String(look.panelRadius / PAGE.width)); // rect panel corners, as a share of the page width
      // touch: a first tap on a panel shows its tools (hover does this on desktop)
      sheet.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch') return;
        const hit = e.target.closest('.panel');
        for (const p of pagesBox.querySelectorAll('.panel.tools')) if (p !== hit) p.classList.remove('tools');
        hit?.classList.add('tools');
      });
      // lettering fitted to each panel's polygon exactly as render.js draws it (panelfit.js)
      const fitted = fitPageOverlays(page.panels.slice(0, slots.length), slots, measureText, { upper: caps, style: letterStyle(look) });
      sheet.append(...pageUnderlay(slots.filter((s, i) => i < page.panels.length), look, bg));
      const allow = sfxAllowance(page.panels.map((p) => normalizeSfxList(p.sfx).length), look.sfxMax); // SFX per page limit
      page.panels.forEach((panel, i) => {
        if (!slots[i]) return;
        if (!reviewing) Object.assign(panel, fitted[i]);
        sheet.append(panelEl(page, panel, slots[i], i, caps, slotLimits(slots, i), allow[i]));
      });
      const over = pageOverlay(n, look, bg, pageChapter(page));
      if (over) sheet.append(over);
      const dyn = DYNAMIC_COUNTS.includes(page.panels.length);
      const current = isDynamic(page.template) ? 'dyn' : page.template;
      const options = templateOptions(page.panels.length, page.template).map((t) => [t, String(t)]);
      if (dyn) options.push(['dyn', 'DINAMIK']);
      const templates = chipGroup(`${n}-sahifa shabloni`, options, current,
        (t) => { page.template = t === 'dyn' ? nextDynamic(page, project.pages) : t; editor.commit(); draw(); }, { small: true, disabled: locked() });
      const png = el('button', { type: 'button', className: 'icon-pill', disabled: locked() }, icon('download', 18), el('span', { textContent: imgLabel }));
      png.setAttribute('aria-label', `${imgLabel} yuklab olish`);
      png.title = `${imgLabel} yuklab olish`;
      png.onclick = () => runExport(busyTarget(png), () => downloadPagePNG(project, n - 1));
      return el('div', { className: 'page-wrap' },
        el('div', { className: 'page-head' }, el('strong', { textContent: `${n}-sahifa` }), templates, png, editor.pageTools(index)), sheet);
    }

    // "Kadr amallari": move the panel to another page or place, or redraw it with your own words.
    function panelMenuButton(panel) {
      const btn = iconButton('more', 'Kadr amallari', { className: 'light', disabled: locked() });
      btn.setAttribute('aria-haspopup', 'menu');
      btn.onclick = () => {
        const m = editor.panelMoves(panel.id);
        openPanelMenu(btn, [
          { label: 'Oldingi sahifaga', disabled: !m.prevPage, run: () => editor.setPages(m.prevPage) },
          { label: 'Keyingi sahifaga', disabled: !m.nextPage, run: () => editor.setPages(m.nextPage) },
          { label: 'Tartibda oldinga', disabled: !m.earlier, run: () => editor.setPages(m.earlier) },
          { label: 'Tartibda keyinga', disabled: !m.later, run: () => editor.setPages(m.later) },
          { label: "O'zgartirib qayta chizish", run: () => openChangeDialog((text) => run('images', [panel.id], { [panel.id]: text })) },
          { label: 'Shu kadrni PNG yuklab olish', disabled: !panelPlace(project, panel.id), run: () => { const at = panelPlace(project, panel.id); if (at) runExport(busyTarget(btn), () => downloadPanelPNG(project, at.page, at.panel)); } },
        ]);
      };
      return btn;
    }

    // A page left without panels (added, or emptied by moves): kept in place, never exported.
    function emptyPageEl(index) {
      return el('div', { className: 'page-wrap page-empty' },
        el('div', { className: 'page-head' }, el('strong', { textContent: "Bo'sh sahifa" }), editor.pageTools(index)),
        el('p', { className: 'page-empty-note', textContent: "Kadr amallari menyusidagi \"Oldingi sahifaga\" / \"Keyingi sahifaga\" bilan bu yerga kadr o'tkazing." }));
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
      framing.close();
      const pages = project.pages.filter((pg) => pg.panels.length);
      reviewing = reviewState(project) === 'review';
      sub.textContent = `> ${pages.length} sahifa // ${pages.reduce((k, pg) => k + pg.panels.length, 0)} kadr`;
      banner.hidden = !reviewing;
      const n = pages.reduce((k, pg) => k + pg.panels.length, 0);
      bannerText.textContent = `/ Ko'rib chiqish — ${n} ta kadr tayyor. Matn va tavsiflarni tekshiring, kerak bo'lsa tahrirlang, so'ng rasmlarni chizing.`;
      drawBtn.disabled = locked();
      const applied = useComicLook(project); // page size, margins, gutter, angles, colours
      look = applied.look;
      imgLabel = pageImageType(applied.comic).ext === 'jpg' ? 'JPG' : 'PNG'; // Eksport: page image format
      const caps = applied.caps;
      // n counts the pages with panels (their number and the export's page index); an empty page
      // added in the editor is shown in its place but never exported
      let n2 = 0;
      pagesBox.replaceChildren(...(pages.length
        ? project.pages.map((pg, i) => (pg.panels.length ? pageEl(pg, ++n2, i, caps) : emptyPageEl(i)))
        : [emptyState()]));
      const list = runActions(project);
      actions.replaceChildren(...list.map((a) =>
        el('button', { type: 'button', textContent: a.label, disabled: locked(), onclick: () => { setMenu(false); run(a.mode); } })));
      big.disabled = locked();
      pdf.disabled = locked() || !pages.length;
      sharing.update(locked());
      editor.baseline();
    }

    let steps = [];
    function focusFirstPage() {
      const first = pagesBox.querySelector('.page-wrap');
      if (!first) return;
      first.tabIndex = -1;
      first.focus({ preventScroll: true });
      first.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
    }

    function onProgress(p) {
      if (disposed) return;
      bar.max = Math.max(1, p.total);
      bar.value = p.done;
      rendering.textContent = `>RENDERING… ${Math.round((p.done / Math.max(1, p.total)) * 100)}%`;
      stage.textContent = stageLabel(p, steps);
      // script/split messages are just stage names; later messages are errors worth showing
      status.textContent = p.stage === 'script' || p.stage === 'split' ? '' : p.message ?? '';
      draw();
    }

    // changes (optional): panel id -> the user's words for that redraw (O'zgartirib qayta chizish)
    async function run(mode, panelIds, changes) {
      if (locked()) return;
      const settings = projectSettings(loadSettings(), project); // "Loyiha sozlamalari"
      if (!panelIds) {
        const plan = confirmPlan(project, settings, PROVIDERS, mode);
        if (!(await confirmDialog(TITLES[mode], plan.message, 'Boshlash', { danger: false }))) return;
        if (disposed || locked()) return;
      }
      await save.now();
      if (disposed || locked()) return;
      abort = new AbortController();
      steps = runSteps(project, panelIds ? 'images' : mode);
      const fullRun = steps[0] === 'script';
      progress.hidden = false;
      big.hidden = true;
      setMenu(false);
      status.textContent = '';
      stage.textContent = '';
      bar.value = 0;
      rendering.textContent = '>RENDERING… 0%';
      draw();
      try {
        // tracked: an abort on navigation still saves once, and the next screen must load after it
        const { failed } = await trackWrite(generateComic(project, {
          settings, providers: PROVIDERS, saveImage, loadImage: getImage, saveProject,
          confirmPaid: confirmPaidFor(settings), confirmConsent: confirmPuter, onProgress, signal: abort.signal, mode, panelIds, changes, checkImage: imageCheckerFor(settings), onSwitch: switchToast,
        }));
        if (disposed) return;
        if (failed) toast(`${failed} ta rasm chizilmadi`, 'error');
        else if (!project.pages.some((pg) => pg.panels.some((p) => p.status === 'done'))) toast("Kadrlar tayyor. Rasmlarni chizishingiz mumkin", 'ok');
        else if (fullRun) { toast('Komiks tayyor!', 'ok'); focusFirstPage(); }
        else toast('Tayyor', 'ok');
      } catch (e) {
        if (disposed) return;
        if (e?.name === 'AbortError') toast("To'xtatildi. Tayyor kadrlar saqlandi");
        else { status.textContent = e?.message || 'Xatolik yuz berdi'; toast(status.textContent, 'error'); }
      } finally {
        abort = null;
        sweepOrphanImagesSoon(); // redrawn panels leave their old images behind
        if (!disposed) { progress.hidden = true; big.hidden = false; draw(); editor.reset(); projectChanged(project); }
      }
    }

    draw();
    if (takeAutoStart(project.id)) run('all'); // one-shot from the Script screen's "next step"
  }, 'comic');
  if (!cleanup) return undefined;
  return () => { disposed = true; abort?.abort(); closePanelEditors(); teardown(); cleanup(); };
}
