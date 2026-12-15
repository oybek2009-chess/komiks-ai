// Applies the "Komiks ko'rinishi" settings for one project: page geometry and image size go to
// layout.js; returns the drawing look and lettering case for the screen and render.js.
import { loadSettings } from '../store/settings.js';
import { setPageConfig, setImageQuality } from '../core/layout.js';
import { pageConfig, comicLook, qualityLongSide } from '../core/comicsettings.js';

export function useComicLook(project, settings = loadSettings()) {
  setPageConfig(pageConfig(settings.comic, project?.page));
  setImageQuality(qualityLongSide(settings.comic.gen.quality));
  return { look: comicLook(settings.comic, project?.page), caps: settings.comicCaps, comic: settings.comic };
}
