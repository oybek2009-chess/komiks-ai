import { buildIdeaPrompt } from '../ai/prompts.js';
import { makeRng, randomSeed, drawIngredients, loadIdeas, saveIdea, shouldInterceptTab, cleanIdea } from '../core/ideaseeds.js';
import { loadSettings } from '../store/settings.js';
import { textTemperature } from '../core/genopts.js';
import { makeChain } from './aiRun.js';
import { toast } from './dialogs.js';
import { el, reducedMotion } from './common.js';

const HINT = "Tab — AI g'oya yozadi · 🎲 — yangisi";
const HINT_NO_TAB = "🎲 — AI g'oya yozadi";
const tabOn = () => loadSettings().general.ideaTab; // Umumiy: "Tab bilan g'oya"
const BUSY = "G'OYA YOZILMOQDA…";


// "Tab writes an idea" for an idea textarea. Tab (empty field, or an untouched AI idea) and the
// 🎲 button ask the AI for a fresh idea; text the user typed is sent as a seed to expand.
// getLanguage() -> 'uz'|'en'|'ru'. The textarea gets a normal 'input' event once the idea is in,
// so screens that autosave on input keep working. Returns { button, live } to place in the UI.
// getStory() (optional) -> the story options to use (a project's tone/audience, sequel summary).
export function attachIdeaAssist(textarea, { getLanguage, getStory = () => loadSettings().comic.story }) {
  const placeholder = textarea.placeholder;
  let aiFilled = false;
  let edited = false;
  let typing = false;
  let rerolls = 0; // Tab rerolls of an untouched AI idea (see shouldInterceptTab)
  let pending = null; // AbortController of the running request
  let typer = 0;

  const live = el('span', { className: 'visually-hidden', role: 'status' });
  live.setAttribute('aria-live', 'polite');
  const button = el('button', { type: 'button', className: 'idea-dice', textContent: "🎲 G'OYA" });
  button.title = "AI g'oya yozadi (Tab)";
  button.setAttribute('aria-label', "AI bilan g'oya yozish");

  const showHint = () => {
    if (pending) return;
    textarea.placeholder = document.activeElement === textarea && !textarea.value.trim() ? (tabOn() ? HINT : HINT_NO_TAB) : placeholder;
  };

  function setBusy(on) {
    textarea.classList.toggle('is-generating', on);
    textarea.readOnly = on;
    textarea.setAttribute('aria-busy', String(on));
    button.disabled = on;
    if (on) { textarea.value = ''; textarea.placeholder = BUSY; } else showHint();
  }

  function finish(text) {
    aiFilled = true;
    edited = false;
    typing = false;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    live.textContent = `G'oya tayyor: ${text}`;
  }

  function typeIn(text) {
    cancelAnimationFrame(typer);
    if (reducedMotion()) { textarea.value = text; finish(text); return; }
    typing = true;
    const start = performance.now();
    const dur = Math.min(900, 12 * text.length);
    const step = (now) => {
      const n = Math.ceil(text.length * Math.min(1, (now - start) / dur));
      textarea.value = text.slice(0, n);
      if (n < text.length) typer = requestAnimationFrame(step);
      else finish(text);
    };
    typer = requestAnimationFrame(step);
  }

  async function generate() {
    if (pending) return;
    const before = textarea.value;
    const seedText = aiFilled && !edited ? '' : before.trim();
    const ingredients = drawIngredients(makeRng(randomSeed()));
    const prompt = buildIdeaPrompt({ language: getLanguage(), seedText, avoid: loadIdeas(), ingredients, story: getStory() });
    pending = new AbortController();
    const { signal } = pending;
    live.textContent = BUSY;
    setBusy(true);
    let text = '';
    try {
      const settings = loadSettings();
      const chain = makeChain(settings, { onSwitch: (from, to) => toast(`${from} ishlamadi, ${to} ishlatilmoqda`) });
      const { value } = await chain.run('text', (p) => p.generateText(prompt, { settings, signal, temperature: textTemperature(settings.comic) ?? 1.0 }));
      text = cleanIdea(value);
      if (!text) throw new Error('empty');
    } catch (e) {
      text = '';
      if (!signal.aborted) toast(e && e.name === 'ProviderError' && e.message ? e.message : "G'oya yozilmadi", 'error');
    } finally {
      pending = null;
      setBusy(false);
    }
    if (!text) {
      textarea.value = before;
      live.textContent = signal.aborted ? 'Bekor qilindi' : '';
      return;
    }
    saveIdea(text);
    typeIn(text);
  }

  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pending) { e.preventDefault(); pending.abort(); return; }
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
    if (pending) { if (!e.shiftKey) e.preventDefault(); return; }
    if (!shouldInterceptTab({ value: textarea.value, aiFilled, edited, shift: e.shiftKey, rerolls, enabled: tabOn() })) return;
    e.preventDefault();
    if (textarea.value.trim()) rerolls++;
    generate();
  });
  textarea.addEventListener('input', (e) => {
    if (typing || !e.isTrusted) return;
    edited = true;
    rerolls = 0;
    if (!textarea.value.trim()) aiFilled = false;
    showHint();
  });
  textarea.addEventListener('focus', showHint);
  textarea.addEventListener('blur', showHint);
  button.addEventListener('click', () => { textarea.focus(); generate(); });

  return { button, live, cancel: () => { pending?.abort(); cancelAnimationFrame(typer); } };
}
