import { DEFAULTS } from '../core/defaults.js';
import { buildScriptPrompt } from '../ai/prompts.js';
import { loadSettings } from '../store/settings.js';
import { clampPanelCount } from '../core/uihelpers.js';
import { makeChain } from './aiRun.js';
import { toast } from './dialogs.js';
import { el, field, projectScreen, errorMessage } from './common.js';

export function render(container, ctx) {
  return projectScreen(container, ctx, 'Ssenariy', (root, project, save) => {
    const idea = el('textarea', { rows: 3, value: project.idea ?? '', placeholder: "Komiks g'oyasini yozing..." });
    const script = el('textarea', { rows: 14, value: project.script ?? '', placeholder: 'Ssenariy matni...' });
    const count = el('input', { type: 'number', min: 1, max: 24, value: project.panelCountTarget ?? 8 });
    const template = el('select');
    for (const n of DEFAULTS.templates) template.append(el('option', { value: n, textContent: `${n} kadr`, selected: n === project.defaultTemplate }));
    const review = el('input', { type: 'checkbox', checked: !!project.reviewBeforeImages });
    const lang = el('select');
    for (const [v, t] of [['uz', "O'zbekcha"], ['en', 'English'], ['ru', 'Русский']]) lang.append(el('option', { value: v, textContent: t, selected: v === project.language }));
    const ai = el('button', { className: 'primary', textContent: 'AI bilan yozish' });

    idea.oninput = () => { project.idea = idea.value; save(); };
    script.oninput = () => { project.script = script.value; save(); };
    count.oninput = () => { if (count.value !== '') { project.panelCountTarget = clampPanelCount(count.value); save(); } };
    count.onchange = () => { project.panelCountTarget = clampPanelCount(count.value); count.value = project.panelCountTarget; save(); };
    template.onchange = () => { project.defaultTemplate = Number(template.value); save(); };
    review.onchange = () => { project.reviewBeforeImages = review.checked; save(); };
    lang.onchange = () => { project.language = lang.value; save(); };

    ai.onclick = async () => {
      if (!project.idea.trim()) { toast("Avval g'oyani yozing", 'error'); return; }
      ai.disabled = true; ai.textContent = 'Yozilmoqda...';
      try {
        const settings = loadSettings();
        const chain = makeChain(settings, { onSwitch: (from, to) => toast(`${from} ishlamadi, ${to} ishlatilmoqda`) });
        const { value } = await chain.run('text', (p) => p.generateText(
          buildScriptPrompt(project.idea, project.language, project.panelCountTarget), { settings }));
        script.value = value.trim();
        project.script = script.value;
        save.now();
      } catch (e) { toast(errorMessage(e), 'error'); } finally { ai.disabled = false; ai.textContent = 'AI bilan yozish'; }
    };

    const check = el('label', { className: 'check' }, review, el('span', { textContent: "Avval kadrlarni ko'rib chiqish" }));
    root.append(
      field("G'oya", idea), el('div', { className: 'row' }, ai),
      field('Ssenariy', script),
      el('div', { className: 'row' }, field('Kadrlar soni (1-24)', count), field('Sahifa shabloni', template), field('Til', lang)),
      check);
  });
}
