import { PAGE, pageSlots, pageBackground, isDynamic, dynamicVariants, assignTemplate, DYNAMIC_COUNTS, interiorAnchor } from '../core/layout.js';
import { confirmPlan, runActions, templateOptions, runSteps, stageLabel, normalizeSfxList, INK, frameRect, autoFrame } from '../core/comicmath.js';
import { normalizeFrame } from '../core/project.js';
import { BORDER, INSET_OUTLINE, INSET_RING, DEFAULT_LOOK, measureText } from '../export/render.js';
import { useComicLook } from '../export/look.js';
import { PAGE_PRESETS, LIMITS, normalizeProjectPage } from '../core/comicsettings.js';
import { fitPageOverlays, slotLimits, fitBubbleBox, fitSfx } from '../core/panelfit.js';
import { generateComic } from '../core/generate.js';
import { PROVIDERS } from '../ai/providers/index.js';
import { getImage, saveImage, saveProject, imageURL, sweepOrphanImagesSoon } from '../store/db.js';
import { loadSettings } from '../store/settings.js';
import { confirmPaidFor } from './aiRun.js';
import { confirmPuter } from './puterConsent.js';
import { confirmDialog, toast } from './dialogs.js';
import { downloadPagePNG, downloadPDF, withBusy } from '../export/export.js';
import { mountBubble, mountConnectors, mountSfx, openPanelEditor, closePanelEditors } from './bubbleEditor.js';
import { el, chipGroup, projectScreen, takeAutoStart, projectChanged, subline, trackWrite } from './common.js';
import { reviewState } from '../core/uihelpers.js';
import { icon, iconButton, busyTarget } from './icons.js';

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

    root.append(status, banner, el('div', { className: 'page-set-wrap' }, pageBtn, pageSet), el('div', { className: 'stage-bg' }, pagesBox),
      el('div', { className: 'actionbar' }, big, progress, wrap));

    const NS = 'http://www.w3.org/2000/svg';
    const svgEl = (tag, attrs) => {
      const e = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      return e;
    };
    const pct = (v, total) => `${(v / total) * 100}%`;

    let look = DEFAULT_LOOK; // "Komiks ko'rinishi": set by draw() for this project

    // Panel border drawn like render.js: a polygon stroke, or the inset's white ring over a dark outline.
    function borderSvg(slot) {
      const r = slot.box;
      const svg = svgEl('svg', { viewBox: `0 0 ${r.w} ${r.h}`, preserveAspectRatio: 'none', class: 'pborder' });
      svg.setAttribute('aria-hidden', 'true');
      const points = slot.pts.map(([x, y]) => `${x - r.x},${y - r.y}`).join(' ');
      const line = (stroke, width) => svgEl('polygon', { points, fill: 'none', stroke, 'stroke-width': width, 'stroke-linejoin': 'miter' });
      const k = look.border / BORDER;
      if (slot.inset) svg.append(line(look.borderColor, INSET_OUTLINE * k), line('#ffffff', INSET_RING * k));
      else svg.append(line(look.borderColor, look.border));
      return svg;
    }

    // The <img> is laid out from the same source rect render.js draws (frameRect), as percentages
    // of the panel box, so the screen and the PNG/PDF crop identically.
    function placeImage(img, panel, rect, frame = panel.frame) {
      const iw = img.naturalWidth, ih = img.naturalHeight;
      if (!iw || !ih) return null;
      const r = frameRect(iw, ih, rect.w, rect.h, frame, panel.shot);
      Object.assign(img.style, {
        objectFit: 'fill', maxWidth: 'none', right: 'auto', bottom: 'auto',
        width: `${(iw / r.sw) * 100}%`, height: `${(ih / r.sh) * 100}%`,
        left: `${(-r.sx / r.sw) * 100}%`, top: `${(-r.sy / r.sh) * 100}%`,
      });
      return r;
    }

    // "Rasmni joylash": drag the picture to pan, slider to zoom (1..3), "Avtomatik" to reset.
    // Saved as panel.frame = { x, y, zoom }; export reads the same frame.
    let closeFraming = null;
    function openFraming(p, host, img, panel, rect) {
      closeFraming?.();
      const iw = img.naturalWidth, ih = img.naturalHeight;
      if (!iw || !ih) return;
      let f = { ...(panel.frame ?? autoFrame(iw, ih, rect.w, rect.h, panel.shot)) };
      const apply = () => placeImage(img, panel, rect, f);
      const commit = () => { panel.frame = normalizeFrame(f); save(); };
      const surface = el('div', { className: 'pframe-drag' });
      surface.setAttribute('aria-hidden', 'true');
      let drag = null;
      surface.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        surface.setPointerCapture(e.pointerId);
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, f: { ...f } };
      });
      surface.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const r = frameRect(iw, ih, rect.w, rect.h, drag.f, panel.shot);
        const box = surface.getBoundingClientRect();
        // the picture follows the pointer: the crop window moves the other way
        const roomX = iw - r.sw, roomY = ih - r.sh;
        const dx = ((e.clientX - drag.x) * r.sw) / Math.max(1, box.width);
        const dy = ((e.clientY - drag.y) * r.sh) / Math.max(1, box.height);
        f = {
          ...f,
          x: roomX > 0 ? Math.min(1, Math.max(0, drag.f.x - dx / roomX)) : f.x,
          y: roomY > 0 ? Math.min(1, Math.max(0, drag.f.y - dy / roomY)) : f.y,
        };
        apply();
      });
      const end = (e) => { if (drag && e.pointerId === drag.id) { drag = null; commit(); } };
      surface.addEventListener('pointerup', end);
      surface.addEventListener('pointercancel', end);
      const zoom = el('input', { type: 'range', min: 1, max: 3, step: 0.05, value: f.zoom });
      zoom.setAttribute('aria-label', 'Kattalashtirish');
      zoom.oninput = () => { f = { ...f, zoom: Number(zoom.value) }; apply(); };
      zoom.onchange = commit;
      const auto = el('button', { type: 'button', textContent: 'Avtomatik', onclick: () => {
        delete panel.frame;
        f = autoFrame(iw, ih, rect.w, rect.h, panel.shot);
        zoom.value = String(f.zoom);
        placeImage(img, panel, rect);
        save();
      } });
      const done = el('button', { type: 'button', className: 'primary', textContent: 'Tayyor', onclick: () => closeFraming?.() });
      const bar = el('div', { className: 'pframe-bar', role: 'group' }, el('span', { textContent: 'Zoom' }), zoom, auto, done);
      bar.setAttribute('aria-label', 'Rasmni joylash');
      bar.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeFraming?.(); });
      host.append(surface);
      p.append(bar);
      p.classList.add('framing');
      zoom.focus({ preventScroll: true });
      closeFraming = () => {
        closeFraming = null;
        surface.remove();
        bar.remove();
        p.classList.remove('framing');
      };
    }

    function panelEl(page, panel, slot, index, caps, limits) {
      const rect = slot.box;
      const poly = !slot.rect;
      const sfx = normalizeSfxList(panel.sfx);
      const p = el('div', { className: `panel${poly ? ' poly' : ''}${slot.frameless ? ' frameless' : ''}${slot.inset ? ' inset' : ''}${sfx.length ? ' has-sfx' : ''}` });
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
      if (poly && !slot.frameless && look.border > 0) p.append(borderSvg(slot));
      const badge = panel.provider ? el('span', { className: 'badge', textContent: panel.provider }) : null;
      if (badge && !poly) p.append(badge);
      // while reviewing, the dialogue is listed as text in the frame instead of drawn as bubbles
      if (!reviewing) {
        // legacy rect panels clip their bubbles like the export does; SFX may still stick out
        const talk = poly ? p : el('div', { className: 'ptalk' });
        if (!poly) p.append(talk);
        const redraw = mountConnectors(talk, panel, rect, look.bubble);
        const constrain = (d) => fitBubbleBox(d, rect, limits.region, measureText, { upper: caps, style: look.bubble });
        for (const d of panel.dialogue ?? []) mountBubble(talk, d, rect, { isLocked: locked, onChange: () => save(), onMove: redraw, upper: caps, style: look.bubble, constrain });
        if (sfx.length && look.sfx) {
          panel.sfx = sfx;
          for (const s of sfx) mountSfx(p, s, rect, { isLocked: locked, onChange: () => save(), constrain: (v) => fitSfx(v, rect, limits.sfxRegion), look });
        }
      }
      const pbar = el('div', { className: 'pbar' },
        iconButton('redraw', 'Qayta chizish', { className: 'light', disabled: locked(), onclick: () => run('images', [panel.id]) }),
        iconButton('edit', 'Tahrir', { className: 'light', disabled: locked(), onclick: () => openPanelEditor(project, panel, () => { draw(); save(); }) }),
        ...(img ? [iconButton('frame', 'Rasmni joylash', { className: 'light', disabled: locked(), onclick: () => openFraming(p, host, img, panel, rect) })] : []));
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
      const variants = dynamicVariants(page.panels.length);
      if (isDynamic(page.template)) {
        const i = variants.findIndex((v) => v.id === page.template);
        return variants[(i + 1) % variants.length].id;
      }
      const idx = pages.indexOf(page);
      const prev = pages[idx - 1]?.template;
      return assignTemplate(page.panels, variants, idx + 1, isDynamic(prev) ? prev : null);
    }

    function pageEl(page, n, pages, caps) {
      const slots = pageSlots(page.template);
      const sheet = el('div', { className: 'page' });
      sheet.style.background = pageBackground(page, look.bg);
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
      const fitted = fitPageOverlays(page.panels.slice(0, slots.length), slots, measureText, { upper: caps, style: look.bubble });
      page.panels.forEach((panel, i) => {
        if (!slots[i]) return;
        if (!reviewing) Object.assign(panel, fitted[i]);
        sheet.append(panelEl(page, panel, slots[i], i, caps, slotLimits(slots, i)));
      });
      const dyn = DYNAMIC_COUNTS.includes(page.panels.length);
      const current = isDynamic(page.template) ? 'dyn' : page.template;
      const options = templateOptions(page.panels.length, page.template).map((t) => [t, String(t)]);
      if (dyn) options.push(['dyn', 'DINAMIK']);
      const templates = chipGroup(`${n}-sahifa shabloni`, options, current,
        (t) => { page.template = t === 'dyn' ? nextDynamic(page, pages) : t; draw(); save(); }, { small: true, disabled: locked() });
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
      closeFraming?.();
      const pages = project.pages.filter((pg) => pg.panels.length);
      reviewing = reviewState(project) === 'review';
      sub.textContent = `> ${pages.length} sahifa // ${pages.reduce((k, pg) => k + pg.panels.length, 0)} kadr`;
      banner.hidden = !reviewing;
      const n = pages.reduce((k, pg) => k + pg.panels.length, 0);
      bannerText.textContent = `/ Ko'rib chiqish — ${n} ta kadr tayyor. Matn va tavsiflarni tekshiring, kerak bo'lsa tahrirlang, so'ng rasmlarni chizing.`;
      drawBtn.disabled = locked();
      const applied = useComicLook(project); // page size, margins, gutter, angles, colours
      look = applied.look;
      const caps = applied.caps;
      pagesBox.replaceChildren(...(pages.length
        ? pages.map((pg, i) => pageEl(pg, i + 1, pages, caps))
        : [emptyState()]));
      const list = runActions(project);
      actions.replaceChildren(...list.map((a) =>
        el('button', { type: 'button', textContent: a.label, disabled: locked(), onclick: () => { setMenu(false); run(a.mode); } })));
      big.disabled = locked();
      pdf.disabled = locked() || !pages.length;
    }

    let steps = [];
    function focusFirstPage() {
      const first = pagesBox.querySelector('.page-wrap');
      if (!first) return;
      first.tabIndex = -1;
      first.focus({ preventScroll: true });
      first.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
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
          confirmPaid: confirmPaidFor(settings), confirmConsent: confirmPuter, onProgress, signal: abort.signal, mode, panelIds,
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
        if (!disposed) { progress.hidden = true; big.hidden = false; draw(); projectChanged(project); }
      }
    }

    draw();
    if (takeAutoStart(project.id)) run('all'); // one-shot from the Script screen's "next step"
  }, 'comic');
  if (!cleanup) return undefined;
  return () => { disposed = true; abort?.abort(); closePanelEditors(); teardown(); cleanup(); };
}
