// The comic screen's editor: undo/redo over project snapshots (Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z and
// two toolbar buttons), the page tools (add / duplicate / delete a page) and the panel moves.
// Every edit goes through commit(): the state before it is kept in the history (structure only:
// the pages with their image ids, never the blobs; at most 50 steps, per open screen, not saved).
import { createHistory } from '../core/history.js';
import { movePanelToPage, reorderPanel, addPage, deletePage, duplicatePage } from '../core/pageops.js';
import { layoutAllow } from '../core/comicsettings.js';
import { loadSettings } from '../store/settings.js';
import { confirmDialog } from './dialogs.js';
import { iconButton } from './icons.js';
import { el } from './common.js';

// isLocked(): a run or an export is busy; redraw(): draws the screen again (it calls baseline()).
export function createEditor({ project, save, isLocked, redraw }) {
  const history = createHistory();
  const snap = () => JSON.stringify(project.pages);
  let committed = snap(); // the state the last edit (or draw) left

  const undoBtn = iconButton('undo', 'Bekor qilish (Ctrl+Z)', { className: 'light', onclick: () => step('undo') });
  const redoBtn = iconButton('redo', 'Qaytarish (Ctrl+Y)', { className: 'light', onclick: () => step('redo') });
  const refresh = () => {
    undoBtn.disabled = isLocked() || !history.canUndo();
    redoBtn.disabled = isLocked() || !history.canRedo();
  };

  // After a draw: its fitting of the lettering is part of the state, not an edit.
  function baseline() { committed = snap(); refresh(); }

  // After an edit was applied to the project: record the state before it, then save.
  function commit() {
    const now = snap();
    if (now !== committed) { history.push(committed); committed = now; }
    save();
    refresh();
  }

  function step(dir) {
    if (isLocked()) return;
    const state = history[dir](snap());
    if (state === null) return;
    project.pages = JSON.parse(state);
    committed = state;
    save();
    redraw();
  }

  // A generation run replaced pictures (and their old blobs may be swept): start over.
  function reset() { history.clear(); baseline(); }

  // opts of the page operations: re-chosen templates follow the KADR and DINAMIK settings
  const fitOpts = () => ({ allow: layoutAllow(loadSettings().comic), preferDynamic: project.defaultTemplate === 'dyn' });
  function setPages(pages) {
    if (!pages || isLocked()) return;
    project.pages = pages;
    commit();
    redraw();
  }
  const panelMoves = (panelId) => {
    const o = fitOpts();
    return {
      prevPage: movePanelToPage(project.pages, panelId, -1, o),
      nextPage: movePanelToPage(project.pages, panelId, +1, o),
      earlier: reorderPanel(project.pages, panelId, -1),
      later: reorderPanel(project.pages, panelId, +1),
    };
  };

  async function removePage(index) {
    const page = project.pages[index];
    if (!page || isLocked()) return;
    if (loadSettings().general.confirmDelete && page.panels.length) {
      const ok = await confirmDialog("Sahifani o'chirish?",
        `Sahifa va undagi ${page.panels.length} ta kadr o'chiriladi. Ctrl+Z bilan qaytarish mumkin.`, "O'chirish");
      if (!ok) return;
    }
    const i = project.pages.indexOf(page); // the pages may have changed while asking
    if (i >= 0) setPages(deletePage(project.pages, i));
  }

  // Buttons of a page's header: add an empty page after it, duplicate it, delete it.
  function pageTools(index) {
    const off = isLocked();
    const page = project.pages[index];
    return el('div', { className: 'page-tools' },
      iconButton('plus', "Keyingi bo'sh sahifa qo'shish", { className: 'light', disabled: off, onclick: () => setPages(addPage(project.pages, project.pages.indexOf(page))) }),
      iconButton('copy', 'Sahifani nusxalash', { className: 'light', disabled: off || !page.panels.length, onclick: () => setPages(duplicatePage(project.pages, project.pages.indexOf(page))) }),
      iconButton('trash', "Sahifani o'chirish", { className: 'light danger', disabled: off, onclick: () => removePage(project.pages.indexOf(page)) }));
  }

  // Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z outside text fields and dialogs (e.code: any keyboard layout).
  function onKey(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.code === 'KeyZ' ? 'z' : e.code === 'KeyY' ? 'y' : String(e.key).toLowerCase();
    if (k !== 'z' && k !== 'y') return;
    if (e.target?.closest?.('input, textarea, select, [contenteditable="true"]') || document.querySelector('.overlay')) return;
    e.preventDefault();
    step(k === 'y' || e.shiftKey ? 'redo' : 'undo');
  }
  document.addEventListener('keydown', onKey);

  return {
    commit, baseline, reset, setPages, panelMoves, pageTools, refresh,
    undo: () => step('undo'), redo: () => step('redo'),
    buttons: el('div', { className: 'undo-bar', role: 'group' }, undoBtn, redoBtn),
    dispose: () => document.removeEventListener('keydown', onKey),
  };
}
