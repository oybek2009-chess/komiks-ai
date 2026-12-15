// Set to the deployed worker URL, e.g. https://komiks-ai-proxy.<subdomain>.workers.dev
export const DEFAULT_PROXY_URL = 'https://komiks-ai-proxy.pb8074685.workers.dev';

export const DEFAULTS = {
  proxyUrl: DEFAULT_PROXY_URL,
  // free browser-direct routes (pollinationsFree, horde) come after the keyed ones; Puter and the
  // keyed Pollinations are appended by the chain
  order: ['server', 'gemini', 'openai', 'pollinationsFree', 'horde', 'pollinations'],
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

// Preset styles: Style-screen card text and the prompt fragment that image prompts use, so the
// pictures match the preview (assets/styles/<key>.jpg). Labels are the values stored in project.style.
export const STYLE_INFO = {
  manga: {
    label: 'Manga',
    desc: "Yaponcha uslub: qora-oq tush, nuqtali soyalar, katta ko'zlar",
    prompt: 'Japanese manga style, black and white ink, screentone shading dots, dramatic speed lines, big expressive eyes, clean line art',
  },
  amerika: {
    label: 'Amerika komiksi',
    desc: 'Qalin qora chiziqlar, yorqin tekis ranglar, qahramonona',
    prompt: 'classic American superhero comic book style, bold black ink outlines, flat saturated primary colors, Ben-Day halftone dots, heroic pose',
  },
  multfilm: {
    label: 'Multfilm',
    desc: 'Yumaloq shakllar, iliq ranglar, mehribon qahramonlar',
    prompt: '3D animated cartoon movie style, rounded friendly shapes, bright pastel colors, soft lighting, cute proportions',
  },
  realistik: {
    label: 'Realistik',
    desc: "Kino kabi yorug'lik, tabiiy ranglar, mayda detallar",
    prompt: 'realistic digital painting, cinematic lighting, natural muted color palette, detailed textures, photographic depth of field',
  },
  akvarel: {
    label: 'Akvarel',
    desc: "Yumshoq bo'yoq dog'lari, qog'oz teksturasi",
    prompt: 'soft watercolor painting, bleeding pigment washes, visible paper texture, gentle pastel tones, loose brush edges',
  },
  piksel: {
    label: 'Piksel art',
    desc: "Retro o'yin: katta piksellar, cheklangan palitra",
    prompt: '16-bit pixel art, chunky visible pixels, limited retro game palette, crisp pixel edges, no anti-aliasing',
  },
  noir: {
    label: 'Qora-oq noir',
    desc: 'Keskin qora-oq, chuqur soyalar, jalyuzi chiziqlari',
    prompt: 'film noir graphic novel style, stark high-contrast black and white, deep hard shadows, venetian blind light stripes, rain',
  },
};

// The prompt text for a project's style: a preset's full fragment, else the user's own words.
export function stylePrompt(style) {
  return Object.values(STYLE_INFO).find((i) => i.label === style)?.prompt ?? style;
}
