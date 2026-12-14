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
