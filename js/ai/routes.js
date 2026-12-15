// Names of the AI routes as the user sees them (Settings provider list, switch toasts).
export const PROVIDER_LABELS = {
  server: 'Komiks server',
  gemini: 'Gemini',
  openai: 'OpenAI',
  pollinationsFree: 'Pollinations (bepul, kalitsiz)',
  horde: 'AI Horde (bepul, navbat)',
  puter: 'Puter',
  pollinations: 'Pollinations',
};

// Short limit notes shown next to the free browser-direct routes.
export const PROVIDER_NOTES = {
  pollinationsFree: '15 soniyada 1 rasm, kichik belgi bilan',
  horde: 'sekin, cheksiz',
};

// Free routes that are much slower than the Komiks server (rate-limited or queued).
export const SLOW_ROUTES = new Set(['pollinationsFree', 'horde']);

// Short names for toasts: the Komiks server's free routes are Cloudflare's.
const SHORT = { server: 'Cloudflare', pollinationsFree: 'Pollinations', horde: 'AI Horde' };
const short = (id) => SHORT[id] ?? PROVIDER_LABELS[id] ?? id;

// Toast text when the chain moves from one provider to the next after err.
export function switchMessage(from, to, err) {
  if (SLOW_ROUTES.has(to)) {
    const why = err?.kind === 'quota' ? 'limiti tugadi' : 'ishlamadi';
    return `${short(from)} ${why} — ${short(to)} orqali davom etyapti (sekinroq)`;
  }
  return `${PROVIDER_LABELS[from] ?? from} ishlamadi, ${PROVIDER_LABELS[to] ?? to} ishlatilmoqda`;
}
