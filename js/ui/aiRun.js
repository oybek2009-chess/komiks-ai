import { createChain } from '../ai/chain.js';
import { PROVIDERS } from '../ai/providers/index.js';
import { confirmDialog } from './dialogs.js';

export function makeChain(settings, { onSwitch } = {}) {
  return createChain({
    providers: Object.values(PROVIDERS),
    order: settings.order,
    settings,
    confirmPaid: (p) => (settings.askBeforePaid
      ? confirmDialog(`${p.name} pullik xizmat. Davom etilsinmi?`, 'Bu xizmat so\'rov uchun haq olishi mumkin.', 'Davom etish', { danger: false })
      : Promise.resolve(true)),
    ...(onSwitch ? { onSwitch } : {}),
  });
}
