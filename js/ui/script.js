import { buildScriptPrompt } from '../ai/prompts.js';
import { textTemperature } from '../core/genopts.js';
import { updateProject } from '../store/db.js';
import { clampPageCount, setScript, PAGE_LIMITS } from '../core/uihelpers.js';
import { ensurePageCount } from '../core/project.js';
import { loadSettings } from '../store/settings.js';
import { runAi } from './aiRun.js';
import { toast } from './dialogs.js';
import { attachIdeaAssist } from './ideaAssist.js';
import { mountScriptField } from './scriptView.js';
import { cleanScript } from '../core/scriptdoc.js';
import { projectStory } from '../ai/storyprompt.js';
import { TRANSLATE_LANGS } from '../core/translate.js';
import { mountVariants } from './scriptVariants.js';
import { micButton } from './voice.js';
import { el, field, chipGroup, templateChips, projectScreen, requestAutoStart, projectChanged, subline } from './common.js';

export function render(container, ctx) {
  return projectScreen(container, ctx, 'Ssenariy', (root, project, save) => {
    const idea = el('textarea', { rows: 3, value: project.idea ?? '', placeholder: "Komiks g'oyasini yozing..." });
    // the user sets PAGES; panelCountTarget (used by the prompts) = pages x panels per page
    const perPage = () => loadSettings().comic.panel.perPage;
    const count = el('input', { type: 'number', min: PAGE_LIMITS[0], max: PAGE_LIMITS[1], value: project.pageCountTarget ?? PAGE_LIMITS[0] });
    count.setAttribute('aria-label', `Sahifalar soni (${PAGE_LIMITS[0]}-${PAGE_LIMITS[1]})`);
    const setPages = (v) => { project.pageCountTarget = clampPageCount(v); ensurePageCount(project, perPage()); };
    const template = chipGroup('Sahifa shabloni', templateChips(), project.defaultTemplate,
      (n) => { project.defaultTemplate = n; save(); updateSub(); });
    const review = el('input', { type: 'checkbox', checked: !!project.reviewBeforeImages });
    const lang = el('select');
    lang.setAttribute('aria-label', 'Til');
    const langs = [['uz', "O'zbekcha"], ['en', 'English'], ['ru', 'Русский']];
    const other = TRANSLATE_LANGS.find(([v]) => v === project.language && !langs.some(([w]) => w === v)); // a translated copy
    if (other) langs.push(other);
    for (const [v, t] of langs) lang.append(el('option', { value: v, textContent: t, selected: v === project.language }));
    const ai = el('button', { className: 'primary', textContent: 'AI bilan yozish' });
    const assist = attachIdeaAssist(idea, { getLanguage: () => project.language, getStory: () => projectStory(loadSettings().comic.story, project) });
    const ideaMic = micButton(() => idea, { getLanguage: () => project.language });
    const sub = subline();
    const updateSub = () => { sub.textContent = `> ${project.pageCountTarget} sahifa // ${project.panelCountTarget} kadr // ${project.defaultTemplate === 'dyn' ? 'DINAMIK' : project.defaultTemplate ?? '-'} shablon`; };
    updateSub();
    root.querySelector('h1').after(sub);

    idea.oninput = () => { project.idea = idea.value; save(); };
    const scriptField = mountScriptField(project, { onChange: () => { save(); updateNext(); } });
    // voice into the raw text (MATN) at its cursor
    scriptField.addTool(micButton(() => scriptField.textarea, { getLanguage: () => project.language, before: () => scriptField.showText() }));
    const variants = mountVariants(project, { onPick: (text) => {
      project.script = text;
      save();
      scriptField.showView(true);
      updateNext();
    } });
    count.oninput = () => { if (count.value !== '') { setPages(count.value); save(); updateSub(); } };
    count.onchange = () => { setPages(count.value); count.value = project.pageCountTarget; save(); updateSub(); };
    review.onchange = () => { project.reviewBeforeImages = review.checked; save(); updateNext(); };
    lang.onchange = () => { project.language = lang.value; save(); };

    ai.onclick = async () => {
      if (!project.idea.trim()) { toast("Avval g'oyani yozing", 'error'); return; }
      const text = await runAi(ai, 'Yozilmoqda...', async (settings, chain) => {
        const { value } = await chain.run('text', (p) => p.generateText(
          buildScriptPrompt(project.idea, project.language, project.panelCountTarget, project.pageCountTarget, projectStory(settings.comic.story, project)),
          { settings, temperature: textTemperature(settings.comic) }));
        const out = cleanScript(value); // the AI's markdown in the clean format
        await updateProject(project.id, (p) => setScript(p, out));
        return out;
      }, project);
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
      el('div', { className: 'idea-box' }, field("G'oya", idea), el('div', { className: 'idea-actions' }, assist.live, ideaMic, assist.button, variants.button, ai)),
      el('div', { className: 'settings-row' },
        setting(`Sahifalar (${PAGE_LIMITS[0]}-${PAGE_LIMITS[1]})`, el('div', { className: 'count-pill' }, count)),
        setting('Sahifa shabloni', template),
        setting('Til', el('div', { className: 'select-pill' }, lang)),
        el('label', { className: 'check' }, review, el('span', { textContent: "Avval kadrlarni ko'rib chiqish" }))),
      variants.box, scriptField.root, next);
  }, 'script');
}
