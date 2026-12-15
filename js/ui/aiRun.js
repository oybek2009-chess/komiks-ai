import { createChain } from '../ai/chain.js';
import { PROVIDERS } from '../ai/providers/index.js';
import { confirmDialog, toast } from './dialogs.js';
import { loadSettings } from '../store/settings.js';
import { confirmPuter } from './puterConsent.js';
import { autoCheck } from '../core/genopts.js';
import { blobToB64 } from '../ai/providers/http.js';
import { checkJpeg } from '../ai/providers/refimage.js';
import { switchMessage } from '../ai/routes.js';
import { projectSettings } from '../core/projectopts.js';

// Toast when the chain moves on, e.g. "Cloudflare limiti tugadi — Pollinations orqali davom etyapti (sekinroq)".
export const switchToast = (from, to, err) => toast(switchMessage(from, to, err));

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
// Resolves with fn's value, or undefined on failure. project: its "Loyiha sozlamalari" apply.
export async function runAi(button, busyLabel, fn, project = null) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = busyLabel;
  try {
    const settings = projectSettings(loadSettings(), project);
    const chain = makeChain(settings, { onSwitch: switchToast });
    return await fn(settings, chain);
  } catch (e) {
    toast(e && e.name === 'ProviderError' && e.message ? e.message : 'Xatolik yuz berdi', 'error');
    return undefined;
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

// "Rasmni avtomatik tekshirish": (blob, question, { signal }) -> answer, through the Komiks
// server's free /cf/check route with a small JPEG; undefined when the setting is off.
export function imageCheckerFor(settings) {
  if (!autoCheck(settings.comic) || !PROVIDERS.server.isConfigured(settings)) return undefined;
  return async (blob, question, { signal } = {}) =>
    PROVIDERS.server.checkImage(await blobToB64(await checkJpeg(blob)), question, { settings, signal });
}
