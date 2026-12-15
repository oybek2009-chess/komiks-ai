// A panel's "Kadr amallari" menu (moves between and within pages, redraw with your own words) and
// the small dialog asking what should change in the redrawn picture.
import { cleanChange, CHANGE_MAX } from '../ai/prompts.js';
import { el } from './common.js';

let closeOpen = null; // one panel menu at a time
export function closePanelMenu() { closeOpen?.(); }

// items: [{ label, disabled?, run }]. The menu sits under (or above) the button, on the page body
// so a panel's clip never cuts it; it closes on a pick, an outside press, Escape or a route change.
export function openPanelMenu(button, items) {
  closePanelMenu();
  const menu = el('div', { className: 'menu panel-menu', role: 'menu' });
  for (const it of items) {
    const b = el('button', { type: 'button', textContent: it.label, disabled: !!it.disabled, onclick: () => { close(); it.run(); } });
    b.setAttribute('role', 'menuitem');
    menu.append(b);
  }
  document.body.append(menu);
  const r = button.getBoundingClientRect();
  const below = r.bottom + menu.offsetHeight + 8 <= window.innerHeight;
  Object.assign(menu.style, {
    left: `${Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, r.left))}px`,
    top: `${below ? r.bottom + 6 : Math.max(8, r.top - menu.offsetHeight - 6)}px`,
  });
  button.setAttribute('aria-expanded', 'true');
  const onDown = (e) => { if (!menu.contains(e.target) && e.target !== button && !button.contains(e.target)) close(); };
  const onKey = (e) => { if (e.key === 'Escape') { close(); button.focus(); } };
  function close() {
    if (closeOpen !== close) return;
    closeOpen = null;
    menu.remove();
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onDown, true);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', close);
    window.removeEventListener('scroll', close, true);
  }
  closeOpen = close;
  document.addEventListener('pointerdown', onDown, true);
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', close);
  window.addEventListener('scroll', close, true);
  menu.querySelector('button:not(:disabled)')?.focus();
}

// "O'zgartirib qayta chizish": asks what should change, then onSubmit(text) (cleaned, <= 200 chars).
export function openChangeDialog(onSubmit) {
  const overlay = el('div', { className: 'overlay' });
  const dialog = el('div', { className: 'dialog', role: 'dialog' });
  dialog.setAttribute('aria-modal', 'true');
  const text = el('textarea', { rows: 3, maxLength: CHANGE_MAX, placeholder: "masalan: endi yomg'ir yog'sin" });
  const go = el('button', { type: 'button', className: 'primary', textContent: 'Qayta chizish', disabled: true });
  text.oninput = () => { go.disabled = !cleanChange(text.value); };
  const close = () => {
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('hashchange', close);
    overlay.remove();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  go.onclick = () => {
    const change = cleanChange(text.value);
    if (!change) return;
    close();
    onSubmit(change);
  };
  dialog.append(
    el('h2', { textContent: "O'zgartirib qayta chizish" }),
    el('label', { className: 'field' }, el('span', { textContent: 'Rasmda nima o\'zgarsin? Faqat shu kadr qayta chiziladi, eski rasm yangisi tayyor bo\'lguncha qoladi.' }), text),
    el('div', { className: 'actions' }, el('button', { type: 'button', textContent: 'Bekor qilish', onclick: close }), go));
  overlay.append(dialog);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', close);
  document.body.append(overlay);
  text.focus();
}
