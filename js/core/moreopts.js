// More KOMIKS KO'RINISHI options: the image/text route modes and free-model choices (Yaratish),
// PDF bleed and two-page spreads (Eksport) and the reader (O'qish). Pure: defaults, validation and
// the derived values. Every default reproduces today's behaviour.
import { obj, oneOf, bool, int } from './norm.js';

// "Rasm yo'li": auto = today's chain; quality = no watermarked / low-resolution routes;
// fast = Pollinations (free) first; nopaid = Puter and paid providers are never offered.
export const IMAGE_ROUTES = ['auto', 'quality', 'fast', 'nopaid'];
// "Matn yo'li": quality leaves AI Horde text out; fast puts Pollinations (free) first.
export const TEXT_ROUTES = ['auto', 'fast', 'quality'];
// Watermarked or low-resolution image routes ("Faqat sifatli" never uses them).
export const LOW_IMAGE_ROUTES = ['pollinationsFree', 'horde'];
const FAST_ROUTE = 'pollinationsFree';

// Workers AI models the Komiks server allows (worker/src/cf.js keeps the same lists).
// neurons(steps): the estimated cost of one 1024x1024 image (Workers AI pricing, 2026-12).
export const CF_IMAGE_MODELS = {
  '@cf/black-forest-labs/flux-1-schnell': { label: 'FLUX.1 schnell', neurons: (steps) => 4 * 4.8 + steps * 9.6 },
  '@cf/black-forest-labs/flux-2-klein-4b': { label: 'FLUX.2 klein 4B', neurons: () => 4 * 26.05 },
};
export const CF_TEXT_MODELS = {
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast': { label: 'Llama 3.3 70B' },
  '@cf/mistralai/mistral-small-3.1-24b-instruct': { label: 'Mistral Small 3.1 24B' },
  '@cf/google/gemma-4-26b-a4b-it': { label: 'Gemma 4 26B' },
};
export const CF_DAILY_NEURONS = 10000;
// AI Horde SDXL models (providers/horde.js HORDE_MODELS), the user's preferred one goes first.
export const HORDE_MODEL_CHOICES = ['AlbedoBase XL (SDXL)', 'SDXL 1.0', 'Juggernaut XL', 'DreamShaper XL'];

export const BLEED_MM = [0, 3, 5];
export const READER = {
  transition: ['none', 'slide', 'fade'],
  background: ['black', 'page', 'blur'],
  autoplay: [3, 20],
};

export const MORE_DEFAULTS = Object.freeze({
  gen: Object.freeze({
    imageRoute: 'auto', textRoute: 'auto',
    cfImageModel: Object.keys(CF_IMAGE_MODELS)[0], cfTextModel: Object.keys(CF_TEXT_MODELS)[0],
    hordeModel: HORDE_MODEL_CHOICES[0],
  }),
  export: Object.freeze({ bleed: 0, spread: false }),
  reader: Object.freeze({ transition: 'none', background: 'black', autoplay: false, autoplaySecs: 6, pageNumbers: false }),
});

const D = MORE_DEFAULTS;

export function normalizeMore(raw) {
  const r = obj(raw);
  const g = obj(r.gen), e = obj(r.export), v = obj(r.reader);
  return {
    gen: {
      imageRoute: oneOf(g.imageRoute, IMAGE_ROUTES, D.gen.imageRoute),
      textRoute: oneOf(g.textRoute, TEXT_ROUTES, D.gen.textRoute),
      cfImageModel: oneOf(g.cfImageModel, Object.keys(CF_IMAGE_MODELS), D.gen.cfImageModel),
      cfTextModel: oneOf(g.cfTextModel, Object.keys(CF_TEXT_MODELS), D.gen.cfTextModel),
      hordeModel: oneOf(g.hordeModel, HORDE_MODEL_CHOICES, D.gen.hordeModel),
    },
    export: {
      bleed: oneOf(int(e.bleed, [0, 5], null), BLEED_MM, D.export.bleed),
      spread: bool(e.spread, D.export.spread),
    },
    reader: {
      transition: oneOf(v.transition, READER.transition, D.reader.transition),
      background: oneOf(v.background, READER.background, D.reader.background),
      autoplay: bool(v.autoplay, D.reader.autoplay),
      autoplaySecs: int(v.autoplaySecs, READER.autoplay, D.reader.autoplaySecs),
      pageNumbers: bool(v.pageNumbers, D.reader.pageNumbers),
    },
  };
}

// The generation options of settings (whole settings object), validated.
export const genMore = (settings) => normalizeMore(settings?.comic).gen;

// Provider ids in the order the chain tries them for one capability under the route mode.
// ids: the chain's order (Puter and the keyed Pollinations already last); byId: id -> provider.
export function routeOrder(ids, capability, gen, byId = new Map()) {
  const g = normalizeMore({ gen }).gen;
  const mode = capability === 'text' ? g.textRoute : capability === 'image' ? g.imageRoute : 'auto';
  let out = [...ids];
  if (mode === 'fast' && out.includes(FAST_ROUTE)) out = [FAST_ROUTE, ...out.filter((id) => id !== FAST_ROUTE)];
  if (mode === 'quality') out = out.filter((id) => !(capability === 'text' ? ['horde'] : LOW_IMAGE_ROUTES).includes(id));
  if (mode === 'nopaid') out = out.filter((id) => id !== 'puter' && !byId.get(id)?.paid);
  return out;
}

// Neurons one Workers AI image costs with the chosen model and steps.
export const cfImageNeurons = (model, steps) => (CF_IMAGE_MODELS[model] ?? Object.values(CF_IMAGE_MODELS)[0]).neurons(steps);
// About how many Workers AI images the free daily allocation pays for.
export const cfDailyImages = (model, steps) => Math.floor(CF_DAILY_NEURONS / cfImageNeurons(model, steps));

// AI Horde models with the preferred one first.
export const hordeModels = (pref) => [pref, ...HORDE_MODEL_CHOICES.filter((m) => m !== pref)].filter((m) => HORDE_MODEL_CHOICES.includes(m));

// The reader's options (settings.comic.reader) as the reader screen uses them.
export function readerView(reader, { reduceMotion = false } = {}) {
  const r = normalizeMore({ reader }).reader;
  return {
    transition: reduceMotion ? 'none' : r.transition,
    background: r.background,
    autoplayMs: r.autoplay ? r.autoplaySecs * 1000 : 0,
    pageNumbers: r.pageNumbers,
  };
}

// Auto-play: the next page's index, or null on the last page (auto-play stops there).
export const autoplayNext = (state) => (state.index < state.count - 1 ? state.index + 1 : null);
