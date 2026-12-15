import { PAGE, pageSlots } from '../core/layout.js';
import { pdfSheets, panelCrop, panelFileName } from '../core/pdfsheets.js';
import { exportFileName, pdfFormat, normalizeProjectPage } from '../core/comicsettings.js';
import { useComicLook } from './look.js';
import { serializeProject } from '../core/project.js';
import { projectImageIds } from '../store/imagerefs.js';
import { getImage } from '../store/db.js';
import { renderPage, measureText } from './render.js';
import { pageImageType, pdfJpegQuality, pdfPlacement } from '../core/exportopts.js';
import { coverImageId } from '../core/uihelpers.js';
import { pageBackground } from '../core/layout.js';
import { drawCover } from './cover.js';
import { bytesToDataUrl } from './imagedata.js';
import { jsonName } from './names.js';

// Exact version with Subresource Integrity: a changed CDN file is refused by the browser.
const JSPDF_URL = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js';
const JSPDF_SRI = 'sha384-en/ztfPSRkGfME4KIm05joYXynqzUgbsG5nMrj/xEFAHXkeZfO3yMK8QQ+mP7p1/';
export const PDF_LOAD_ERROR = "PDF kutubxonasini yuklab bo'lmadi";

// Pages that appear on the Komiks screen (same filter as comic.js).
export const exportPages = (project) => project.pages.filter((pg) => pg.panels.length);

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const toBlob = (canvas, type, q) => new Promise((res, rej) =>
  canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), type, q));

// One page image as { blob, name } (downloaded, or shared with Web Share).
export async function pageImageFile(project, pageIndex) {
  const page = exportPages(project)[pageIndex];
  if (!page) throw new Error('Sahifa topilmadi');
  const { look, caps, comic } = useComicLook(project);
  const canvas = await renderPage(page, project, { getImage, scale: comic.export.pngScale, upper: caps, look, pageNo: pageIndex + 1 });
  const img = pageImageType(comic); // PNG, or JPEG with its quality
  return { blob: await toBlob(canvas, img.type, img.quality), name: exportFileName(comic.export.filename, { name: project.name, page: pageIndex + 1 }, img.ext) };
}

// One panel of a page as a PNG { blob, name }: the page drawn at the export scale, cropped to the
// panel's box (its bubbles and SFX included).
export async function panelImageFile(project, pageIndex, panelIndex) {
  const page = exportPages(project)[pageIndex];
  const slot = page && pageSlots(page.template)[panelIndex];
  if (!slot || panelIndex >= page.panels.length) throw new Error('Sahifa topilmadi');
  const { look, caps, comic } = useComicLook(project);
  const scale = comic.export.pngScale;
  const full = await renderPage(page, project, { getImage, scale, upper: caps, look, pageNo: pageIndex + 1 });
  const c = panelCrop(slot.box, scale, PAGE.width, PAGE.height);
  const canvas = document.createElement('canvas');
  canvas.width = c.sw;
  canvas.height = c.sh;
  canvas.getContext('2d').drawImage(full, c.sx, c.sy, c.sw, c.sh, 0, 0, c.sw, c.sh);
  full.width = full.height = 0;
  return { blob: await toBlob(canvas, 'image/png'), name: panelFileName(comic.export.filename, project.name, pageIndex + 1, panelIndex + 1, 'png') };
}

export async function downloadPanelPNG(project, pageIndex, panelIndex) {
  const f = await panelImageFile(project, pageIndex, panelIndex);
  downloadBlob(f.blob, f.name);
}

export async function downloadPagePNG(project, pageIndex) {
  const f = await pageImageFile(project, pageIndex);
  downloadBlob(f.blob, f.name);
}

let jsPdfPromise = null;
export function loadJsPdf() {
  if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (!jsPdfPromise) {
    jsPdfPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      const timer = setTimeout(() => { s.remove(); reject(new Error(PDF_LOAD_ERROR)); }, 20000);
      const fail = () => { clearTimeout(timer); s.remove(); reject(new Error(PDF_LOAD_ERROR)); };
      s.integrity = JSPDF_SRI;
      s.crossOrigin = 'anonymous';
      s.src = JSPDF_URL;
      s.onload = () => { clearTimeout(timer); if (window.jspdf?.jsPDF) resolve(window.jspdf.jsPDF); else fail(); };
      s.onerror = fail;
      document.head.append(s);
    }).catch(() => { jsPdfPromise = null; throw new Error(PDF_LOAD_ERROR); });
  }
  return jsPdfPromise;
}

// The whole comic as a PDF { blob, name }.
export async function pdfFile(project) {
  const pages = exportPages(project);
  if (!pages.length) throw new Error("Sahifalar yo'q");
  const JsPDF = await loadJsPdf();
  const { look, caps, comic } = useComicLook(project);
  // the PDF page matches the comic page preset (A4 portrait by default)
  const { format, orientation } = pdfFormat(normalizeProjectPage(project.page)?.preset ?? comic.page.preset);
  const quality = pdfJpegQuality(comic);
  const render = (i) => renderPage(pages[i], project, { getImage, scale: 1, upper: caps, look, pageNo: i + 1 });
  // print bleed / two-page spreads (Eksport); without them the original single-page layout below
  const count = pages.length + (comic.export.cover ? 1 : 0);
  const sheets = pdfSheets({ pdf: { format, orientation }, bleed: comic.export.bleed, spread: comic.export.spread, margin: comic.export.pdfMargin, aspect: PAGE.height / PAGE.width, items: count });
  if (sheets) {
    const doc = new JsPDF({ unit: 'mm', format: sheets.format, orientation: sheets.orientation });
    for (let k = 0; k < sheets.sheets.length; k++) {
      if (k) doc.addPage(sheets.format, sheets.orientation);
      doc.setFillColor(look.bg); // the page background reaches into the bleed
      for (const f of sheets.sheets[k].fill) doc.rect(f.x, f.y, f.w, f.h, 'F');
      for (const s of sheets.sheets[k].slots) {
        const canvas = comic.export.cover && s.item === 0 ? await renderCover(project, look) : await render(s.item - (comic.export.cover ? 1 : 0));
        doc.addImage(canvas.toDataURL('image/jpeg', quality), 'JPEG', s.x, s.y, s.w, s.h);
      }
    }
    return { blob: doc.output('blob'), name: exportFileName(comic.export.filename, { name: project.name }, 'pdf') };
  }
  const doc = new JsPDF({ unit: 'mm', format, orientation });
  // keep the comic page aspect; margin 0 = full width from the top (the original placement)
  const at = pdfPlacement(doc.internal.pageSize.getWidth(), doc.internal.pageSize.getHeight(), comic.export.pdfMargin, PAGE.height / PAGE.width);
  let first = true;
  const add = (canvas) => {
    if (!first) doc.addPage(format, orientation);
    first = false;
    doc.addImage(canvas.toDataURL('image/jpeg', quality), 'JPEG', at.x, at.y, at.w, at.h);
  };
  if (comic.export.cover) add(await renderCover(project, look));
  for (let i = 0; i < pages.length; i++) {
    add(await renderPage(pages[i], project, { getImage, scale: 1, upper: caps, look, pageNo: i + 1 }));
  }
  return { blob: doc.output('blob'), name: exportFileName(comic.export.filename, { name: project.name }, 'pdf') };
}

export async function downloadPDF(project) {
  const f = await pdfFile(project);
  downloadBlob(f.blob, f.name);
}

// Cover page canvas: the project title and its first panel picture.
async function renderCover(project, look) {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE.width;
  canvas.height = PAGE.height;
  let bitmap = null;
  try {
    const id = coverImageId(project);
    const blob = id ? await getImage(id) : null;
    bitmap = blob ? await createImageBitmap(blob) : null;
  } catch { bitmap = null; }
  drawCover(canvas.getContext('2d'), { title: project.name, bitmap, bg: pageBackground(null, look.bg), measure: measureText });
  bitmap?.close?.();
  return canvas;
}

async function blobToDataURL(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  return bytesToDataUrl(bytes, blob.type);
}

// Returns the number of referenced images that were missing from the store.
export async function downloadProjectJSON(project) {
  const images = new Map();
  let missing = 0;
  for (const id of projectImageIds(project)) {
    const blob = await getImage(id);
    if (blob) images.set(id, await blobToDataURL(blob)); else missing++;
  }
  const json = serializeProject(project, images);
  downloadBlob(new Blob([json], { type: 'application/json' }), jsonName(project.name));
  return missing;
}

const OWN_MESSAGES = new Set([PDF_LOAD_ERROR, "Sahifalar yo'q", 'Sahifa topilmadi', 'Loyiha topilmadi']);

// Wraps an export action on a button: busy label, disabled, Uzbek error toast.
// isDisabled() says whether the button should be disabled once finished.
export async function withBusy(btn, toast, fn, isDisabled = () => false) {
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Tayyorlanmoqda...';
  try { await fn(); } catch (e) {
    console.error(e);
    toast(OWN_MESSAGES.has(e?.message) ? e.message : "Eksport qilib bo'lmadi", 'error');
  } finally { btn.textContent = label; btn.disabled = isDisabled(); }
}
