// Small validators shared by the settings normalizers: a bad value always becomes the default.
export const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const HEX = /^#[0-9a-f]{6}$/i;
export const color = (v, d) => (typeof v === 'string' && HEX.test(v.trim()) ? v.trim().toLowerCase() : d);
export const oneOf = (v, list, d) => (list.includes(v) ? v : d);
export const bool = (v, d) => (typeof v === 'boolean' ? v : d);

const toNum = (v) => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v);

// Whole number clamped to [lo, hi].
export function int(v, [lo, hi], d) {
  const n = toNum(v);
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
}

// Number clamped to [lo, hi] and rounded to `step` (e.g. 0.1).
export function dec(v, [lo, hi], step, d) {
  const n = toNum(v);
  if (typeof n !== 'number' || !Number.isFinite(n)) return d;
  const k = Math.round(1 / step);
  return Math.min(hi, Math.max(lo, Math.round(n * k) / k));
}
