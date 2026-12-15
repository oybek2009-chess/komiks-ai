import { createChain } from '../ai/chain.js';
import { PROVIDERS } from '../ai/providers/index.js';
import { confirmDialog, toast } from './dialogs.js';
import { loadSettings } from '../store/settings.js';
import { confirmPuter } from './puterConsent.js';

export function confirmPaidFor(settings) {
  return (p) => (settings.askBeforePaid
    ? confirmDialog(`${p.name} pullik xizmat. Davom etilsinmi?`, 'Bu xizmat so\'rov uchun haq olishi mumkin.', 'Davom etish', { danger: false })
    : Promise.resolve(true));
}

export function makeChain(settings, { onSwitch } = {}) {
  return createChain({
    providers: Object.values(PROVIDERS),
    order: settings.order,
    settings,
    confirmPaid: confirmPaidFor(settings),
    confirmConsent: confirmPuter,
    ...(onSwitch ? { onSwitch } : {}),
  });
}

// Shared AI-call pattern: loads settings, builds a chain (with a default switch toast),
// disables/relabels the button while fn(settings, chain) runs, toasts Uzbek errors, restores.
// Resolves with fn's value, or undefined on failure.
export async function runAi(button, busyLabel, fn) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = busyLabel;
  try {
    const settings = loadSettings();
    const chain = makeChain(settings, { onSwitch: (from, to) => toast(`${from} ishlamadi, ${to} ishlatilmoqda`) });
    return await fn(settings, chain);
  } catch (e) {
    toast(e && e.name === 'ProviderError' && e.message ? e.message : 'Xatolik yuz berdi', 'error');
    return undefined;
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}
