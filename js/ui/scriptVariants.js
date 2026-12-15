// "3 ta variant" on the Script screen: three scripts written in parallel (variants.js), shown
// side by side; "Tanlash" puts the chosen one into the script. Text only, no innerHTML.
import { scriptVariants, VARIANT_COUNT } from '../core/variants.js';
import { projectStory } from '../ai/storyprompt.js';
import { runAi } from './aiRun.js';
import { toast } from './dialogs.js';
import { el } from './common.js';

// project: the screen's project; onPick(text) stores the chosen script. -> { button, box }
export function mountVariants(project, { onPick }) {
  const button = el('button', { type: 'button', textContent: '3 ta variant' });
  button.title = "AI bir vaqtda 3 xil ssenariy yozadi, keraklisini tanlaysiz";
  const box = el('section', { className: 'variants', hidden: true });
  box.setAttribute('aria-label', 'Ssenariy variantlari');

  function show(list) {
    const close = el('button', { type: 'button', className: 'link-btn', textContent: 'Yopish', onclick: () => { box.hidden = true; box.replaceChildren(); } });
    const cols = list.map((text, i) => {
      const head = el('div', { className: 'variant-head' }, el('strong', { textContent: `${i + 1}-variant` }));
      if (!text) return el('article', { className: 'variant failed' }, head, el('p', { className: 'muted', textContent: "Bu variant yozilmadi" }));
      const pick = el('button', { type: 'button', className: 'primary', textContent: 'Tanlash', onclick: () => {
        onPick(text);
        box.hidden = true;
        box.replaceChildren();
        toast(`${i + 1}-variant tanlandi`, 'ok');
      } });
      pick.setAttribute('aria-label', `${i + 1}-variantni tanlash`);
      head.append(pick);
      return el('article', { className: 'variant' }, head, el('pre', { className: 'variant-text', textContent: text }));
    });
    box.replaceChildren(el('div', { className: 'variants-head' }, el('h2', { textContent: 'Variantlar' }), close),
      el('div', { className: 'variants-grid' }, ...cols));
    box.hidden = false;
    box.scrollIntoView?.({ block: 'nearest' });
  }

  button.onclick = async () => {
    if (!project.idea?.trim()) { toast("Avval g'oyani yozing", 'error'); return; }
    const list = await runAi(button, `Yozilmoqda (${VARIANT_COUNT})...`, (settings, chain) =>
      scriptVariants(project, { settings, chain, story: projectStory(settings.comic.story, project) }), project);
    if (list) show(list);
  };
  return { button, box };
}
