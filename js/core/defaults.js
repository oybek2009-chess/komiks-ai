// Set to the deployed worker URL, e.g. https://komiks-ai-proxy.<subdomain>.workers.dev
export const DEFAULT_PROXY_URL = 'https://komiks-ai-proxy.pb8074685.workers.dev';

export const DEFAULTS = {
  proxyUrl: DEFAULT_PROXY_URL,
  order: ['server', 'gemini', 'openai', 'pollinations'],
  models: {
    gemini: { text: 'gemini-3.5-flash', image: 'gemini-2.5-flash-image' },
    openai: { text: 'gpt-4.1-mini', image: 'gpt-image-1' },
    pollinations: { text: 'openai/gpt-5.4-nano', image: 'black-forest-labs/flux.1-schnell' },
  },
  styles: ['Manga', 'Amerika komiksi', 'Multfilm', 'Realistik', 'Akvarel', 'Piksel art', 'Qora-oq noir'],
  templates: [1, 2, 3, 4, 6],
  language: 'uz',
  askBeforePaid: true,
  comicCaps: false, // "Komiks harflari (BOSH HARF)": uppercase lettering in bubbles
};
