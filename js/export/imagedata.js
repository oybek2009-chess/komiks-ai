// Pure helpers: make export data URLs that parseProjectFile accepts.
const IMAGE_MIME = /^image\/[a-z0-9.+-]+$/;

export function imageMimeFor(bytes, declaredType) {
  const t = String(declaredType ?? '').toLowerCase();
  if (IMAGE_MIME.test(t)) return t;
  const b = bytes;
  const at = (i, ...v) => v.every((x, k) => b[i + k] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (at(0, 0xff, 0xd8)) return 'image/jpeg';
  if (at(0, 0x47, 0x49, 0x46)) return 'image/gif';
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  return 'image/png';
}

export function bytesToDataUrl(bytes, declaredType) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${imageMimeFor(bytes, declaredType)};base64,${btoa(bin)}`;
}
