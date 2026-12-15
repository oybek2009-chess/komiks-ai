import { DEFAULTS } from '../core/defaults.js';
import { getProject, saveProject } from '../store/db.js';
import { loadSettings } from '../store/settings.js';
import { ensurePageCount } from '../core/project.js';
import { debounce } from '../core/uihelpers.js';
import { toast } from './dialogs.js';

export function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...children);
  return e;
}

export function field(label, control) {
  return el('label', { className: 'field' }, el('span', { textContent: label }), control);
}

// Loads the project and builds the screen; handles "not found" and debounced autosave.
// build(root, project, save) -> save() schedules a 500 ms autosave; save.now() persists immediately.
// root is <section class="screen screen-<variant>"> starting with the <h1> title.
// The last screen's flushed autosave; the next screen waits for it so it never loads a stale copy
// (e.g. a checkbox toggled < 500 ms before navigating) and later overwrites the change.
let lastWrite = Promise.resolve();
// Makes the next screen also wait for `promise` (e.g. a generation run that saves once more
// after being aborted by navigation). Its failure never blocks navigation.
export function trackWrite(promise) {
  lastWrite = Promise.all([lastWrite, Promise.resolve(promise).catch(() => {})]).then(() => {});
  return promise;
}
export async function projectScreen(container, ctx, title, build, variant = '') {
  await lastWrite;
  const project = ctx.projectId ? await getProject(ctx.projectId) : null;
  // pages are what the user edits; old projects get pageCountTarget (>= 10) derived here
  if (project) ensurePageCount(project, loadSettings().comic.panel.perPage);
  if (!project) {
    container.replaceChildren(el('section', { className: 'empty-state' },
      el('h2', { textContent: 'Loyiha topilmadi' }),
      el('button', { className: 'primary', textContent: 'Loyihalarga qaytish', onclick: () => ctx.navigate('projects') })));
    return undefined;
  }
  let chain = Promise.resolve();
  let disposed = false;
  const persisted = new Set(); // fn(startedAt) after each successful autosave write
  const persist = () => {
    if (disposed) return chain; // never write the stale whole object after leaving the screen
    chain = chain.then(async () => {
      const startedAt = performance.now();
      await saveProject(project);
      for (const fn of persisted) fn(startedAt);
    }).catch(() => toast('Saqlab bo\'lmadi', 'error'));
    return chain;
  };
  const save = debounce(persist, 500);
  save.isDisposed = () => disposed;
  save.now = () => { save.cancel(); return persist(); };
  // Edits made before startedAt (performance.now()) are on disk once fn runs.
  save.onPersisted = (fn) => { persisted.add(fn); return () => persisted.delete(fn); };
  const root = el('section', { className: `screen${variant ? ` screen-${variant}` : ''}` }, screenTitle(title));
  if (SECTION_NUMS[title]) root.dataset.scn = SECTION_NUMS[title];
  container.replaceChildren(root);
  await build(root, project, save);
  return () => { save.flush(); trackWrite(chain); disposed = true; };
}

// Segmented chip group (buttons with aria-pressed). onPick(value) is called on change.
// Project-level page template chips: the legacy grids plus DINAMIK (dynamic layouts, the default).
export function templateChips() {
  return [...DEFAULTS.templates.map((n) => [n, String(n)]), ['dyn', 'DINAMIK']];
}

export function chipGroup(label, options, current, onPick, { small = false, disabled = false } = {}) {
  const group = el('div', { className: `seg${small ? ' small' : ''}`, role: 'group' });
  group.setAttribute('aria-label', label);
  const buttons = options.map(([value, text]) => {
    const b = el('button', { type: 'button', className: 'chip', textContent: text, disabled });
    b.setAttribute('aria-pressed', String(value === current));
    b.onclick = () => {
      for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
      onPick(value);
    };
    return b;
  });
  group.append(...buttons);
  return group;
}


// Screen <h1> with its nav-order section number (rendered as a "/0N" prefix by CSS).
const SECTION_NUMS = { Loyihalar: '01', Ssenariy: '02', Personajlar: '03', Uslub: '04', Komiks: '05', Sozlamalar: '06' };
export function screenTitle(text, num = SECTION_NUMS[text]) {
  const h = el('h1', { textContent: text });
  if (num) h.dataset.num = num;
  return h;
}

// One-shot "start generating when the Komiks screen opens" intent (in memory, so a reload
// never re-triggers it). takeAutoStart() clears it.
let autoStart = null;
export function requestAutoStart(projectId) { autoStart = projectId; }
export function takeAutoStart(projectId) {
  const hit = autoStart === projectId;
  autoStart = null;
  return hit;
}

// Tells the shell (nav hints) that a project's script/images changed.
export function projectChanged(project) {
  window.dispatchEvent(new CustomEvent('komiks:project-changed', { detail: { project } }));
}

// Decorative mono subline under a screen title ("> 3 LOYIHA // MAHALLIY XOTIRA").
export function subline(text = '') {
  const p = el('p', { className: 'subline', textContent: text });
  p.setAttribute('aria-hidden', 'true');
  return p;
}

// "Harakatni kamaytirish" (Umumiy): a class on <html> that switches CSS animations off; JS
// animations check reducedMotion(), which also follows the system preference.
export function applyMotionSetting(on) {
  document.documentElement.classList.toggle('reduce-motion', !!on);
}
export const reducedMotion = () => document.documentElement.classList.contains('reduce-motion')
  || !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// "Mavzu" (Umumiy): dark = the original look (no attribute), light, or system (CSS follows
// prefers-color-scheme). The colours are CSS variables (css/base.css).
export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'system') root.dataset.theme = theme; else delete root.dataset.theme;
  const light = theme === 'light' || (theme === 'system' && !!globalThis.matchMedia?.('(prefers-color-scheme: light)').matches);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#f4f3ee' : '#0b0b0b');
}
