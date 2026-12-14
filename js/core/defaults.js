export const DEFAULTS = {
  order: ['gemini', 'openai', 'pollinations'],
  models: {
    gemini: { text: 'gemini-2.5-flash', image: 'gemini-2.5-flash-image' },
    openai: { text: 'gpt-4.1-mini', image: 'gpt-image-1' },
    pollinations: { text: 'openai', image: 'flux' },
  },
  styles: ['Manga', 'Amerika komiksi', 'Multfilm', 'Realistik', 'Akvarel', 'Piksel art', 'Qora-oq noir'],
  templates: [1, 2, 3, 4, 6],
  language: 'uz',
  askBeforePaid: true,
};
