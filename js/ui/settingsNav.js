// Settings screen navigation: collapsible sections that remember open/closed (localStorage),
// a sticky index of jump links and a search box that filters the controls by their label.
// Rows to search carry data-label (and data-hint); sections are <details data-sid data-title>.
import { matchesQuery, loadOpenSections, saveOpenSection } from '../core/uihelpers.js';
import { el } from './common.js';

let searching = false; // while a query is shown, opening/closing is not remembered

// <details> section; open state restored from localStorage (defaultOpen the first time).
export function foldable(id, summary, body, { className = 'cs-section', title, defaultOpen = false } = {}) {
  const saved = loadOpenSections()[id];
  const d = el('details', { className, open: saved ?? defaultOpen }, el('summary', {}, ...summary), body);
  d.dataset.sid = id;
  d.dataset.title = title ?? d.querySelector('summary').textContent;
  d.dataset.defaultOpen = String(defaultOpen);
  d.addEventListener('toggle', () => { if (!searching) saveOpenSection(id, d.open); });
  return d;
}

// Opens a section and scrolls it into view.
function jumpTo(id) {
  const d = document.querySelector(`[data-sid="${id}"]`);
  if (!d) return;
  d.hidden = false;
  d.closest('.settings-card')?.removeAttribute('hidden');
  d.open = true;
  d.scrollIntoView({ block: 'start', behavior: document.documentElement.classList.contains('reduce-motion') ? 'auto' : 'smooth' });
  d.querySelector('summary')?.focus({ preventScroll: true });
}

// Sticky index: one jump link per section; on phones (CSS) a dropdown with the same sections.
export function sectionIndex(items) {
  const nav = el('nav', { className: 'settings-index' });
  nav.setAttribute('aria-label', "Sozlamalar bo'limlari");
  const pick = el('select', { className: 'settings-jump' }, el('option', { value: '', textContent: "Bo'limga o'tish…" }));
  pick.setAttribute('aria-label', "Sozlamalar bo'limiga o'tish");
  pick.onchange = () => { const id = pick.value; pick.value = ''; if (id) jumpTo(id); };
  for (const { id, label } of items) {
    const a = el('a', { href: `#s-${id}`, textContent: label });
    a.onclick = (e) => { e.preventDefault(); jumpTo(id); }; // the hash belongs to the router
    nav.append(a);
    pick.append(el('option', { value: id, textContent: label }));
  }
  return el('div', { className: 'settings-nav' }, nav, pick);
}

// A small dot in a section's summary, shown while the section differs from its defaults.
export function changedDot() {
  const dot = el('span', { className: 'changed-dot', hidden: true, title: 'Standartdan farq qiladi' });
  dot.setAttribute('aria-label', "o'zgartirilgan");
  return dot;
}

// Filters rows and sections under root; an empty query restores the remembered open states.
// changedOnly ("Faqat o'zgartirilganlar"): only rows marked data-changed="true" stay.
export function filterSettings(root, query, { changedOnly = false } = {}) {
  const q = String(query ?? '').trim();
  searching = !!q || changedOnly;
  const open = loadOpenSections();
  let hits = 0;
  for (const sec of root.querySelectorAll('details[data-sid]')) {
    const titleHit = !!q && matchesQuery(sec.dataset.title, q);
    let any = false;
    for (const row of sec.querySelectorAll('[data-label]')) {
      const hit = (!q || titleHit || matchesQuery(`${row.dataset.label} ${row.dataset.hint ?? ''}`, q))
        && (!changedOnly || row.dataset.changed === 'true');
      row.hidden = !hit;
      if (hit) { any = true; hits++; }
    }
    const show = changedOnly ? any : !q || titleHit || any;
    sec.hidden = !show;
    sec.open = searching ? show : (open[sec.dataset.sid] ?? sec.dataset.defaultOpen === 'true');
  }
  for (const card of root.querySelectorAll('.settings-card')) {
    card.hidden = searching && !card.querySelector('details[data-sid]:not([hidden])');
  }
  return hits;
}

export function searchBox(root) {
  const input = el('input', { type: 'search', placeholder: 'Sozlamani qidirish…', spellcheck: false, className: 'settings-search' });
  input.setAttribute('aria-label', 'Sozlamalarni qidirish');
  const count = el('span', { className: 'settings-hits', role: 'status' });
  const only = el('input', { type: 'checkbox' });
  const onlyRow = el('label', { className: 'check settings-only' }, only, el('span', { textContent: "Faqat o'zgartirilganlar" }));
  onlyRow.title = "Faqat standartdan farq qiladigan sozlamalarni ko'rsatish";
  input.oninput = () => {
    const n = filterSettings(root, input.value, { changedOnly: only.checked });
    count.textContent = input.value.trim() || only.checked ? (n ? `${n} ta` : 'Topilmadi') : '';
  };
  only.onchange = () => input.oninput();
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && input.value) { input.value = ''; input.oninput(); } });
  return el('div', { className: 'settings-find' }, input, count, onlyRow);
}
