import * as projects from './ui/projects.js';
import * as settings from './ui/settings.js';
import * as script from './ui/script.js';
import * as characters from './ui/characters.js';
import * as style from './ui/style.js';
import * as comic from './ui/comic.js';
import { parseHash } from './core/route.js';
import { toast } from './ui/dialogs.js';
import { applyMotionSetting, applyTheme } from './ui/common.js';
import { loadSettings } from './store/settings.js';
import { getProject, sweepOrphanImagesSoon } from './store/db.js';
import { needsDrawing, formatClock } from './core/uihelpers.js';

// Screen registry: later tasks replace the modules in js/ui/ (each exports render(container, ctx)).
export const screens = { projects, settings, script, characters, style, comic };

const TABS = [
  ['projects', 'Loyihalar', false],
  ['script', 'Ssenariy', true],
  ['characters', 'Personajlar', true],
  ['style', 'Uslub', true],
  ['comic', 'Komiks', true],
  ['settings', 'Sozlamalar', false],
];

export function navigate(screen, projectId) {
  const hash = screen === 'projects' || screen === 'settings'
    ? `#/${screen}`
    : `#/p/${projectId}/${screen}`;
  if (location.hash === hash) renderRoute(); else location.hash = hash;
}

let cleanup = null;
let token = 0;

function drawNav(screen, projectId) {
  const nav = document.getElementById('nav');
  nav.replaceChildren();
  for (const [id, label, needsProject] of TABS) {
    const a = document.createElement('a');
    a.textContent = label;
    a.className = 'tab';
    const disabled = needsProject && !projectId;
    if (disabled) { a.classList.add('disabled'); a.setAttribute('aria-disabled', 'true'); }
    else {
      a.href = id === 'projects' || id === 'settings' ? `#/${id}` : `#/p/${projectId}/${id}`;
    }
    if (id === screen) { a.classList.add('active'); a.setAttribute('aria-current', 'page'); }
    if (id === 'comic') a.dataset.tab = 'comic';
    nav.append(a);
  }
}

async function renderRoute() {
  const { screen, projectId } = parseHash(location.hash);
  const my = ++token;
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null;
  drawNav(screen, projectId);
  if (projectId) getProject(projectId).then((p) => { if (my === token) setComicDot(p); }, () => {});
  const view = document.getElementById('view');
  view.replaceChildren();
  try {
    const result = await screens[screen].render(view, { projectId, navigate });
    if (my !== token) { if (typeof result === 'function') result(); return; }
    cleanup = result;
  } catch (e) {
    toast(`Xatolik: ${e?.message ?? e}`, 'error');
  }
}

applyMotionSetting(loadSettings().general.reduceMotion); // Umumiy: "Harakatni kamaytirish"
applyTheme(loadSettings().general.theme); // Umumiy: "Mavzu"
globalThis.matchMedia?.('(prefers-color-scheme: light)').addEventListener?.('change', () => applyTheme(loadSettings().general.theme));
window.addEventListener('hashchange', renderRoute);
const topbar = document.querySelector('.topbar');
const onScroll = () => topbar?.classList.toggle('scrolled', window.scrollY > 4);
window.addEventListener('scroll', onScroll, { passive: true });
// --topbar-h: sticky bars below the header (the settings index) sit right under it
const setTopbarH = () => document.documentElement.style.setProperty('--topbar-h', `${topbar?.offsetHeight ?? 0}px`);
if (topbar && globalThis.ResizeObserver) new ResizeObserver(setTopbarH).observe(topbar);
setTopbarH();
onScroll();
renderRoute();
sweepOrphanImagesSoon(); // free blobs left by redraws/deletes in earlier sessions

// Lime dot on the Komiks tab while a script exists but nothing has been drawn yet.
function setComicDot(project) {
  const tab = document.querySelector('#nav [data-tab="comic"]');
  if (!tab) return;
  const on = needsDrawing(project);
  tab.classList.toggle('has-dot', on);
  if (on) tab.setAttribute('aria-description', 'rasmlar hali chizilmagan');
  else tab.removeAttribute('aria-description');
}
window.addEventListener('komiks:project-changed', (e) => {
  const { projectId } = parseHash(location.hash);
  if (e.detail?.project?.id === projectId) setComicDot(e.detail.project);
});

// Decorative header clock: ticks once a second, paused while the tab is hidden.
const clockEl = document.getElementById('sys-clock');
const tzEl = document.getElementById('sys-tz');
let clockTimer = null;
function tick() {
  const { time, tz } = formatClock(new Date());
  if (clockEl) clockEl.textContent = time;
  if (tzEl) tzEl.textContent = tz;
}
function syncClock() {
  clearInterval(clockTimer);
  clockTimer = null;
  if (document.hidden || !clockEl) return;
  tick();
  clockTimer = setInterval(tick, 1000);
}
document.addEventListener('visibilitychange', syncClock);
syncClock();
