// "HTML fayl sifatida ulashish": renders every page to an embedded JPEG (the export quality)
// and wraps them in the self-contained reader file of core/sharehtml.js.
import { exportFileName } from '../core/comicsettings.js';
import { pdfJpegQuality } from '../core/exportopts.js';
import { buildShareHtml } from '../core/sharehtml.js';
import { getImage } from '../store/db.js';
import { useComicLook } from './look.js';
import { renderPage } from './render.js';
import { exportPages, downloadBlob } from './export.js';

export async function shareHtmlFile(project) {
  const pages = exportPages(project);
  if (!pages.length) throw new Error("Sahifalar yo'q");
  const { look, caps, comic } = useComicLook(project);
  const quality = pdfJpegQuality(comic); // "JPEG sifati" (Eksport)
  const urls = [];
  for (let i = 0; i < pages.length; i++) {
    const canvas = await renderPage(pages[i], project, { getImage, scale: 1, upper: caps, look, pageNo: i + 1 });
    urls.push(canvas.toDataURL('image/jpeg', quality));
    canvas.width = canvas.height = 0; // free the pixels before the next page
  }
  const html = buildShareHtml({ title: project.name, pages: urls, lang: project.language });
  return { blob: new Blob([html], { type: 'text/html' }), name: exportFileName(comic.export.filename, { name: project.name }, 'html') };
}

export async function downloadShareHTML(project) {
  const f = await shareHtmlFile(project);
  downloadBlob(f.blob, f.name);
}
