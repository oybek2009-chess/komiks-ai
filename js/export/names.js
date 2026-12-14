// Pure helpers for export file names.
export function slugify(name) {
  const s = String(name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s || 'komiks';
}
export const pngName = (name, pageIndex) => `${slugify(name)}-sahifa-${pageIndex + 1}.png`;
export const pdfName = (name) => `${slugify(name)}.pdf`;
export const jsonName = (name) => `${slugify(name)}.json`;
