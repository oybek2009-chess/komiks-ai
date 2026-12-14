import { getProject, saveProject } from '../store/db.js';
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
export async function projectScreen(container, ctx, title, build) {
  const project = ctx.projectId ? await getProject(ctx.projectId) : null;
  if (!project) {
    container.replaceChildren(el('section', { className: 'card' },
      el('h1', { textContent: 'Loyiha topilmadi' }),
      el('button', { className: 'primary', textContent: 'Loyihalarga qaytish', onclick: () => ctx.navigate('projects') })));
    return undefined;
  }
  let chain = Promise.resolve();
  let disposed = false;
  const persist = () => {
    if (disposed) return chain; // never write the stale whole object after leaving the screen
    chain = chain.then(() => saveProject(project)).catch(() => toast('Saqlab bo\'lmadi', 'error'));
    return chain;
  };
  const save = debounce(persist, 500);
  save.isDisposed = () => disposed;
  save.now = () => { save.cancel(); return persist(); };
  const root = el('section', { className: 'card' }, el('h1', { textContent: title }));
  container.replaceChildren(root);
  await build(root, project, save);
  return () => { save.flush(); disposed = true; };
}
