// "Yaratish" options (settings.comic.gen) as the values generation uses. Pure.
import { normalizeComicSettings } from './comicsettings.js';

const gen = (comic) => normalizeComicSettings(comic).gen;

// Text temperature for creative calls (idea, script); undefined = "Standart" (nothing sent).
export function textTemperature(comic) {
  const t = gen(comic).temperature;
  return t === 'auto' ? undefined : t;
}

// Panel images drawn at the same time (1 = one after another, the original behaviour).
export const imageConcurrency = (comic) => gen(comic).concurrency;

// Request timeout of every provider call, in ms.
export const requestTimeoutMs = (comic) => gen(comic).timeout * 1000;

// Free text added to every image prompt: { style: "Style details", avoid: "Avoid:" words }.
export function imageExtras(comic) {
  const g = gen(comic);
  return { style: g.styleExtra, avoid: g.negative };
}

export const lockSeed = (comic) => gen(comic).lockSeed;

// "Rasmni avtomatik tekshirish": each new panel image is checked by a free vision model.
export const autoCheck = (comic) => gen(comic).autoCheck;
