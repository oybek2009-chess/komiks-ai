import { buildScriptPrompt } from '../ai/prompts.js';
import { updateProject } from '../store/db.js';
import { clampPanelCount, setScript } from '../core/uihelpers.js';
import { runAi } from './aiRun.js';
import { toast } from './dialogs.js';
import { attachIdeaAssist } from './ideaAssist.js';
import { mountScriptField } from './scriptView.js';
import { cleanScript } from '../core/scriptdoc.js';
import { el, field, chipGroup, templateChips, projectScreen, requestAutoStart, projectChanged, subline } from './common.js';

export function render(container, ctx) {
  return projectScreen(container, ctx, 'Ssenariy', (root, project, save) => {
    const idea = el('textarea', { rows: 3, value: project.idea ?? '', placeholder: "Komiks g'oyasini yozing..." });
    const count = el('input', { type: 'number', min: 1, max: 24, value: project.panelCountTarget ?? 8 });
    count.setAttribute('aria-label', 'Kadrlar soni (1-24)');
    const template = chipGroup('Sahifa shabloni', templateChips(), project.defaultTemplate,
      (n) => { project.defaultTemplate = n; save(); updateSub(); });
    const review = el('input', { type: 'checkbox', checked: !!project.reviewBeforeImages });
    const lang = el('select');
    lang.setAttribute('aria-label', 'Til');
    for (const [v, t] of [['uz', "O'zbekcha"], ['en', 'English'], ['ru', 'Русский']]) lang.append(el('option', { value: v, textContent: t, selected: v === project.language }));
    const ai = el('button', { className: 'primary', textContent: 'AI bilan yozish' });
    const assist = attachIdeaAssist(idea, { getLanguage: () => project.language });
    const sub = subline();
    const updateSub = () => { sub.textContent = `> ${project.panelCountTarget ?? 8} kadr // ${project.defaultTemplate === 'dyn' ? 'DINAMIK' : project.defaultTemplate ?? '-'} shablon`; };
    updateSub();
    root.querySelector('h1').after(sub);

    idea.oninput = () => { project.idea = idea.value; save(); };
    const scriptField = mountScriptField(project, { onChange: () => { save(); updateNext(); } });
    count.oninput = () => { if (count.value !== '') { project.panelCountTarget = clampPanelCount(count.value); save(); updateSub(); } };
    count.onchange = () => { project.panelCountTarget = clampPanelCount(count.value); count.value = project.panelCountTarget; save(); };
    review.onchange = () => { project.reviewBeforeImages = review.checked; save(); updateNext(); };
    lang.onchange = () => { project.language = lang.value; save(); };

    ai.onclick = async () => {
      if (!project.idea.trim()) { toast("Avval g'oyani yozing", 'error'); return; }
      const text = await runAi(ai, 'Yozilmoqda...', async (settings, chain) => {
        const { value } = await chain.run('text', (p) => p.generateText(
          buildScriptPrompt(project.idea, project.language, project.panelCountTarget), { settings }));
        const out = cleanScript(value); // the AI's markdown in the clean format
        await updateProject(project.id, (p) => setScript(p, out));
        return out;
      });
      if (text !== undefined && !save.isDisposed()) { project.script = text; scriptField.showView(true); updateNext(); }
    };

    // Next step once a script exists: drawing happens on the Komiks screen
    // (with review mode on, generation stops after splitting into panels).
    const ctaText = el('span');
    const draw = el('button', { type: 'button', className: 'primary next-cta', onclick: async () => {
      await save.now();
      requestAutoStart(project.id);
      ctx.navigate('comic', project.id);
    } }, el('span', { className: 'next-num', textContent: '/ Keyingi qadam' }), ctaText);
    const next = el('div', { className: 'next-step' }, draw,
      el('button', { type: 'button', className: 'link-btn', textContent: "Avval personajlarni qo'shish", onclick: async () => {
        await save.now();
        ctx.navigate('characters', project.id);
      } }));
    let hadScript = null;
    function updateNext() {
      const has = !!project.script?.trim();
      next.hidden = !has;
      ctaText.textContent = project.reviewBeforeImages ? " — Kadrlarga bo'lish" : ' — Komiksni chizish';
      if (has !== hadScript) { hadScript = has; projectChanged(project); }
    }
    updateNext();

    const setting = (label, control) => el('div', { className: 'setting' }, el('span', { className: 'pill-label', textContent: label }), control);
    root.append(
      el('div', { className: 'idea-box' }, field("G'oya", idea), el('div', { className: 'idea-actions' }, assist.live, assist.button, ai)),
      el('div', { className: 'settings-row' },
        setting('Kadrlar soni (1-24)', el('div', { className: 'count-pill' }, count)),
        setting('Sahifa shabloni', template),
        setting('Til', el('div', { className: 'select-pill' }, lang)),
        el('label', { className: 'check' }, review, el('span', { textContent: "Avval kadrlarni ko'rib chiqish" }))),
      scriptField.root, next);
  }, 'script');
}
