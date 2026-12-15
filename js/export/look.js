// Applies the "Komiks ko'rinishi" settings for one project: page geometry and image size go to
// layout.js; returns the drawing look and lettering case for the screen and render.js.
import { loadSettings } from '../store/settings.js';
import { setPageConfig, setImageQuality } from '../core/layout.js';
import { pageConfig, comicLook, qualityLongSide } from '../core/comicsettings.js';
import { characterTints } from '../core/charopts.js';

export function useComicLook(project, settings = loadSettings()) {
  setPageConfig(pageConfig(settings.comic, project?.page));
  setImageQuality(qualityLongSide(settings.comic.gen.quality));
  const look = comicLook(settings.comic, project?.page);
  // characters' lettering colours (Personajlar): only when one is set, so the look is unchanged otherwise
  const tints = characterTints(project?.characters);
  if (tints) look.letter = { ...look.letter, tints };
  return { look, caps: settings.comicCaps, comic: settings.comic };
}
