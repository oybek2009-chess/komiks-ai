// "Changed from the default" checks for the Settings screen: a dot on sections that differ and
// the "Faqat o'zgartirilganlar" filter. Pure.
import { COMIC_DEFAULTS } from './comicsettings.js';

export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const pathGet = (o, path) => String(path).split('.').reduce((x, k) => x?.[k], o);

// True when any of the comic groups differs from its default.
export const sectionChanged = (comic, groups, defaults = COMIC_DEFAULTS) => groups.some((g) => !same(comic?.[g], defaults[g]));

// True when the value at 'group.key' differs from its default.
export const rowChanged = (comic, path, defaults = COMIC_DEFAULTS) => !same(pathGet(comic, path), pathGet(defaults, path));
