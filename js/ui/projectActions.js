// Project-card actions of the Projects screen: "Davomini yaratish" (sequel) and
// "Tarjima qilish" (a translated copy). Both make a new project and leave the old one as it is.
import { getProject, saveProject } from '../store/db.js';
import { loadSettings } from '../store/settings.js';
import { makeSequel, buildSummaryPrompt, cleanSummary } from '../core/sequel.js';
import { translateProject, TRANSLATE_LANGS } from '../core/translate.js';
import { pageSlots } from '../core/layout.js';
import { fitPageOverlays } from '../core/panelfit.js';
import { letterStyle } from '../core/lettering.js';
import { useComicLook } from '../export/look.js';
import { measureText } from '../export/render.js';
import { makeChain } from './aiRun.js';
import { toast, chooseDialog } from './dialogs.js';

const switchToast = (from, to) => toast(`${from} ishlamadi, ${to} ishlatilmoqda`);
const errText = (e, fallback) => (e && e.name === 'ProviderError' && e.message ? e.message : fallback);

// The button shows it is busy while the action runs.
async function busy(btn, fn) {
  btn.disabled = true;
  btn.classList.add('is-busy');
  try { return await fn(); } finally { btn.disabled = false; btn.classList.remove('is-busy'); }
}

// New project linked to the old one; its prompts get a <= 5 sentence summary of the old script
// (one text call). Without a script, or when the call fails, the sequel starts without one.
export function createSequel(id, btn, ctx) {
  return busy(btn, async () => {
    const src = await getProject(id);
    if (!src) { toast('Loyiha topilmadi', 'error'); return; }
    let summary = '';
    if (src.script?.trim()) {
      toast('Oldingi qism qisqacha yozilmoqda...');
      try {
        const settings = loadSettings();
        const chain = makeChain(settings, { onSwitch: switchToast });
        const { value } = await chain.run('text', (p) => p.generateText(buildSummaryPrompt(src.script, src.language), { settings }));
        summary = cleanSummary(value);
      } catch (e) {
        toast(errText(e, "Qisqacha mazmun yozilmadi, davomi usiz yaratildi"), 'error');
      }
    }
    const sequel = makeSequel(src, { summary });
    await saveProject(sequel);
    toast(`"${sequel.name}" yaratildi`, 'ok');
    ctx.navigate('script', sequel.id);
  });
}

// Bubbles grown to fit the new text, exactly as the comic screen fits them on drawing.
function refitAll(project) {
  const { look, caps } = useComicLook(project);
  for (const page of project.pages ?? []) {
    const slots = pageSlots(page.template);
    const fitted = fitPageOverlays(page.panels.slice(0, slots.length), slots, measureText, { upper: caps, style: letterStyle(look) });
    fitted.forEach((f, i) => Object.assign(page.panels[i], f));
  }
}

// Asks for the language, then saves a translated copy (same pictures, nothing redrawn).
export async function translateCopy(id, btn, refresh) {
  const src = await getProject(id);
  if (!src) { toast('Loyiha topilmadi', 'error'); return; }
  const options = TRANSLATE_LANGS.filter(([v]) => v !== src.language);
  const to = await chooseDialog('Tarjima qilish', 'Qaysi tilga?', options, 'Tarjima qilish');
  if (!to) return;
  await busy(btn, async () => {
    const settings = loadSettings();
    const chain = makeChain(settings, { onSwitch: switchToast });
    let lastError = null;
    const run = async (prompt) => {
      try { return (await chain.run('text', (p) => p.generateText(prompt, { settings, json: true }))).value; } catch (e) { lastError = e; throw e; }
    };
    const { project, translated, kept } = await translateProject(src, { to, run, refit: refitAll });
    if (!translated && kept) { toast(errText(lastError, 'Tarjima qilinmadi'), 'error'); return; }
    await saveProject(project);
    toast(kept ? `"${project.name}" yaratildi: ${kept} ta qator asl holicha qoldi` : `"${project.name}" yaratildi`, kept ? 'info' : 'ok');
    await refresh();
  });
}
