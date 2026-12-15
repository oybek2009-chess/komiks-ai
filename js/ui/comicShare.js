// Komiks screen: "O'qish" (the reader), "HTML fayl sifatida ulashish" and "Ulashish" (Web Share
// of the PDF, the HTML file or the page images; only shown where files can be shared).
import { shareSupported, canShareFiles } from '../core/reader.js';
import { pageImageFile, pdfFile, exportPages } from '../export/export.js';
import { shareHtmlFile, downloadShareHTML } from '../export/sharefile.js';
import { chooseDialog, confirmDialog, toast } from './dialogs.js';
import { el } from './common.js';
import { icon } from './icons.js';
import { openReader, closeReader } from './reader.js';

const asFile = (f) => new File([f.blob], f.name, { type: f.blob.type });

async function filesFor(project, kind) {
  if (kind === 'pdf') return [asFile(await pdfFile(project))];
  if (kind === 'html') return [asFile(await shareHtmlFile(project))];
  const out = [];
  for (let i = 0; i < exportPages(project).length; i++) out.push(asFile(await pageImageFile(project, i)));
  return out;
}

// runExport(btn, fn): the screen's busy wrapper (locks the screen, shows errors).
export function shareControls(project, runExport) {
  const read = el('button', { type: 'button', className: 'read-btn' }, icon('book', 18), el('span', { textContent: "O'qish" }));
  read.onclick = () => openReader(project, 0);
  const html = el('button', { type: 'button', textContent: 'HTML fayl sifatida ulashish' });
  html.onclick = () => runExport(html, () => downloadShareHTML(project));
  const share = el('button', { type: 'button', textContent: 'Ulashish', hidden: !shareSupported(navigator) });
  share.onclick = async () => {
    const kind = await chooseDialog('Ulashish', 'Nimani yuborasiz?', [['pdf', 'PDF'], ['html', 'HTML fayl'], ['img', 'Sahifa rasmlari']], 'Tayyorlash');
    if (!kind) return;
    let files = null;
    await runExport(share, async () => { files = await filesFor(project, kind); });
    if (!files) return;
    if (!canShareFiles(navigator, files)) { toast("Bu faylni ulashib bo'lmaydi", 'error'); return; }
    // the share sheet needs a fresh tap, so the prepared files are sent from a second dialog
    if (!(await confirmDialog('Fayl tayyor', `${files.length} ta fayl yuborishga tayyor.`, 'Ulashish', { danger: false }))) return;
    try { await navigator.share({ files, title: project.name || 'Komiks' }); } catch (e) {
      if (e?.name !== 'AbortError') toast("Ulashib bo'lmadi", 'error');
    }
  };
  return {
    read, menu: [html, share],
    update(locked) {
      const none = !exportPages(project).length;
      read.disabled = none;
      html.disabled = share.disabled = locked || none;
    },
    dispose: closeReader,
  };
}
