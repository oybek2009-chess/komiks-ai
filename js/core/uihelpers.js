export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

// Trailing debounce with flush() (run pending call now) and cancel().
export function debounce(fn, ms, { setT = setTimeout, clearT = clearTimeout } = {}) {
  let id = null;
  let pending = null;
  const run = () => { id = null; const a = pending; pending = null; if (a) fn(...a); };
  const d = (...args) => {
    pending = args;
    if (id !== null) clearT(id);
    id = setT(run, ms);
  };
  d.flush = () => { if (id !== null) { clearT(id); run(); } };
  d.cancel = () => { if (id !== null) clearT(id); id = null; pending = null; };
  return d;
}

// Returns an Uzbek error message, or null when the file is acceptable.
export function validateImageFile(file) {
  if (!file || typeof file.type !== 'string' || !file.type.startsWith('image/')) return 'Faqat rasm fayli yuklash mumkin';
  if (file.size > MAX_IMAGE_BYTES) return 'Rasm hajmi 8 MB dan oshmasligi kerak';
  return null;
}

export function clampPanelCount(v) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return 8;
  return Math.min(24, Math.max(1, n));
}

// Pure project mutators (used inside db.updateProject). Return false when nothing changed.
export function setCharacterImage(project, characterId, imageId) {
  const c = (project.characters ?? []).find((x) => x.id === characterId);
  if (!c) return false;
  c.refImageId = imageId;
  return true;
}

export function setScript(project, text) {
  project.script = text;
  return true;
}

// Gives seedless characters a random seed; returns true if any changed.
export function ensureSeeds(characters, rand = Math.random) {
  let changed = false;
  for (const c of characters) {
    if (!Number.isInteger(c.seed)) { c.seed = 1 + Math.floor(rand() * 999999); changed = true; }
  }
  return changed;
}

// Blank/whitespace style input is ignored (returns null).
export function normalizeStyle(text) {
  const t = String(text ?? '').trim();
  return t ? t : null;
}

// Project card cover: the first panel image that exists, else null.
export function coverImageId(project) {
  for (const pg of project?.pages ?? []) {
    for (const p of pg.panels ?? []) if (p.imageId) return p.imageId;
  }
  return null;
}

// Letter for the placeholder cover (first character, uppercased); 'K' when blank.
export function projectInitial(name) {
  const first = Array.from(String(name ?? '').trim())[0];
  return first ? first.toUpperCase() : 'K';
}

// Explicit "Saqlash" of one character (used inside db.updateProject): updates the stored
// character in place or appends a copy. A stored image is never cleared by a stale null.
export function upsertCharacter(project, character) {
  project.characters ??= [];
  const i = project.characters.findIndex((x) => x.id === character.id);
  if (i < 0) { project.characters.push({ ...character }); return true; }
  const prev = project.characters[i];
  project.characters[i] = { ...prev, ...character, refImageId: character.refImageId ?? prev.refImageId ?? null };
  return true;
}

// Nav hint: a script exists but no panel image has been drawn yet.
export function needsDrawing(project) {
  return !!project?.script?.trim() && !coverImageId(project);
}

// Komiks screen phase: 'none' (no panels), 'review' (review mode, panels split but nothing drawn),
// 'drawing' (some panels still without an image), 'done' (every panel has an image).
export function reviewState(project) {
  const panels = (project?.pages ?? []).flatMap((p) => p.panels ?? []);
  if (!panels.length) return 'none';
  const drawn = panels.filter((p) => p.imageId).length;
  if (drawn === panels.length) return 'done';
  return !drawn && project.reviewBeforeImages ? 'review' : 'drawing';
}
