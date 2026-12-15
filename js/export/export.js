import { PAGE } from '../core/layout.js';
import { exportFileName, pdfFormat, normalizeProjectPage } from '../core/comicsettings.js';
import { useComicLook } from './look.js';
import { serializeProject } from '../core/project.js';
import { projectImageIds } from '../store/imagerefs.js';
import { getImage } from '../store/db.js';
import { renderPage } from './render.js';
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

export async function downloadPagePNG(project, pageIndex) {
  const page = exportPages(project)[pageIndex];
  if (!page) throw new Error('Sahifa topilmadi');
  const { look, caps, comic } = useComicLook(project);
  const canvas = await renderPage(page, project, { getImage, scale: comic.export.pngScale, upper: caps, look });
  downloadBlob(await toBlob(canvas, 'image/png'), exportFileName(comic.export.filename, { name: project.name, page: pageIndex + 1 }, 'png'));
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

export async function downloadPDF(project) {
  const pages = exportPages(project);
  if (!pages.length) throw new Error("Sahifalar yo'q");
  const JsPDF = await loadJsPdf();
  const { look, caps, comic } = useComicLook(project);
  // the PDF page matches the comic page preset (A4 portrait by default)
  const { format, orientation } = pdfFormat(normalizeProjectPage(project.page)?.preset ?? comic.page.preset);
  const doc = new JsPDF({ unit: 'mm', format, orientation });
  const w = doc.internal.pageSize.getWidth();
  const h = (w * PAGE.height) / PAGE.width; // keep comic page aspect
  for (let i = 0; i < pages.length; i++) {
    const canvas = await renderPage(pages[i], project, { getImage, scale: 1, upper: caps, look });
    if (i) doc.addPage(format, orientation);
    doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, h);
  }
  doc.save(exportFileName(comic.export.filename, { name: project.name }, 'pdf'));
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
