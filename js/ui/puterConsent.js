// "BEPUL LIMIT TUGADI" dialog shown when the chain reaches Puter without the user's consent.
// The Puter script is loaded, and the sign-in popup opened, only from the button click.
import { loadSettings, saveSettings } from '../store/settings.js';
import { puterSignIn } from '../ai/providers/puter.js';
import { toast } from './dialogs.js';

export function savePuterConsent(consent) {
  const s = loadSettings();
  saveSettings({ ...s, puter: { ...s.puter, consent } });
}

export function confirmPuter() {
  return new Promise((resolve) => {
    const make = (tag, props = {}) => Object.assign(document.createElement(tag), props);
    const overlay = make('div', { className: 'overlay' });
    const box = make('div', { className: 'dialog' });
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    const h = make('h2', { textContent: 'BEPUL LIMIT TUGADI', id: `dlg-${Date.now().toString(36)}` });
    box.setAttribute('aria-labelledby', h.id);
    const p = make('p', { textContent: 'Kunlik bepul rasmlar tugadi. Puter orqali davom etish mumkin: bepul Puter hisobi bilan kirasiz, rasmlar sizning hisobingizdan chiziladi (siz uchun bepul).' });
    const status = make('p', { className: 'muted' });
    status.setAttribute('aria-live', 'polite');
    const cancel = make('button', { type: 'button', textContent: 'Bekor qilish' });
    const ok = make('button', { type: 'button', className: 'primary', textContent: 'Puter bilan davom etish' });
    const row = make('div', { className: 'actions' });
    row.append(cancel, ok);
    box.append(h, p, status, row);
    overlay.append(box);
    const done = (v) => { document.removeEventListener('keydown', onKey); overlay.remove(); resolve(v); };
    const onKey = (e) => {
      if (e.key === 'Escape') done(false);
      else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === ok ? cancel : ok).focus(); }
    };
    cancel.onclick = () => done(false);
    ok.onclick = async () => {
      // inside the click: script load + sign-in popup (a slow load may lose the gesture; then the
      // popup is blocked and a second click, with the script ready, opens it at once)
      ok.disabled = true;
      status.textContent = 'Puter ochilmoqda...';
      try {
        await puterSignIn();
        savePuterConsent(true);
        done(true);
      } catch (e) {
        ok.disabled = false;
        const blockedPopup = /popup_blocked/.test(e?.message ?? '');
        status.textContent = blockedPopup ? 'Kirish oynasi ochilmadi — tugmani yana bosing.' : "Puter'ga kirilmadi.";
        if (!blockedPopup && e?.kind !== 'auth') toast("Puter'ga ulanib bo'lmadi", 'error');
      }
    };
    overlay.addEventListener('click', (e) => { if (e.target === overlay) done(false); });
    document.addEventListener('keydown', onKey);
    document.body.append(overlay);
    ok.focus();
  });
}
