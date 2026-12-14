import * as projects from './ui/projects.js';
import * as settings from './ui/settings.js';
import * as script from './ui/script.js';
import * as characters from './ui/characters.js';
import * as style from './ui/style.js';
import * as comic from './ui/comic.js';
import { toast } from './ui/dialogs.js';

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

export function parseHash(hash) {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'settings') return { screen: 'settings' };
  if (parts[0] === 'p' && parts[1] && screens[parts[2]] && parts[2] !== 'projects' && parts[2] !== 'settings') {
    return { screen: parts[2], projectId: decodeURIComponent(parts[1]) };
  }
  return { screen: 'projects' };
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
    nav.append(a);
  }
}

async function renderRoute() {
  const { screen, projectId } = parseHash(location.hash);
  const my = ++token;
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null;
  drawNav(screen, projectId);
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

window.addEventListener('hashchange', renderRoute);
renderRoute();
