import { PAGE } from '../core/layout.js';
import { serializeProject } from '../core/project.js';
import { projectImageIds } from '../store/imagerefs.js';
import { getImage } from '../store/db.js';
import { renderPage } from './render.js';
import { pngName, pdfName, jsonName } from './names.js';

const JSPDF_URL = 'https://cdn.jsdelivr.net/npm/jspdf@2/dist/jspdf.umd.min.js';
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
  const canvas = await renderPage(page, project, { getImage, scale: 1 });
  downloadBlob(await toBlob(canvas, 'image/png'), pngName(project.name, pageIndex));
}

let jsPdfPromise = null;
export function loadJsPdf() {
  if (window.jspdf?.jsPDF) return Promise.resolve(window.jspdf.jsPDF);
  if (!jsPdfPromise) {
    jsPdfPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = JSPDF_URL;
      s.onload = () => (window.jspdf?.jsPDF ? resolve(window.jspdf.jsPDF) : reject(new Error(PDF_LOAD_ERROR)));
      s.onerror = () => reject(new Error(PDF_LOAD_ERROR));
      document.head.append(s);
    }).catch((e) => { jsPdfPromise = null; throw new Error(PDF_LOAD_ERROR); });
  }
  return jsPdfPromise;
}

export async function downloadPDF(project) {
  const pages = exportPages(project);
  if (!pages.length) throw new Error("Sahifalar yo'q");
  const JsPDF = await loadJsPdf();
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const w = doc.internal.pageSize.getWidth();
  const h = (w * PAGE.height) / PAGE.width; // keep comic page aspect
  for (let i = 0; i < pages.length; i++) {
    const canvas = await renderPage(pages[i], project, { getImage, scale: 1 });
    if (i) doc.addPage();
    doc.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, w, h);
  }
  doc.save(pdfName(project.name));
}

const blobToDataURL = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

export async function downloadProjectJSON(project) {
  const images = new Map();
  for (const id of projectImageIds(project)) {
    const blob = await getImage(id);
    if (blob) images.set(id, await blobToDataURL(blob));
  }
  const json = serializeProject(project, images);
  downloadBlob(new Blob([json], { type: 'application/json' }), jsonName(project.name));
}

// Wraps an export action on a button: busy label, disabled, Uzbek error toast.
export async function withBusy(btn, toast, fn) {
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Tayyorlanmoqda...';
  try { await fn(); } catch (e) {
    toast(e?.message === PDF_LOAD_ERROR || e?.message === "Sahifalar yo'q" ? e.message : "Eksport qilib bo'lmadi", 'error');
  } finally { btn.textContent = label; btn.disabled = false; }
}
