// Character reference images are downscaled before upload: the proxy caps request bodies
// at 2 MB, and a full-size portrait (base64 in JSON) would get a 413 and lose the reference.
export const REF_MAX = 512;
export const REF_QUALITY = 0.85;

// Pure: target size with the longest side at most max, aspect kept, never upscaled.
export function refFitSize(w, h, max = REF_MAX) {
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

async function encodeJpeg(bitmap, width, height, quality) {
  if (typeof OffscreenCanvas === 'function') {
    const c = new OffscreenCanvas(width, height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff'; // JPEG has no alpha
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    return c.convertToBlob({ type: 'image/jpeg', quality });
  }
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/jpeg', quality));
}

// JPEG of at most REF_MAX px; the original blob when decoding is unavailable or fails.
export async function shrinkRef(blob, { max = REF_MAX, quality = REF_QUALITY } = {}) {
  if (typeof createImageBitmap !== 'function') return blob;
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
    const { width, height } = refFitSize(bitmap.width, bitmap.height, max);
    const out = await encodeJpeg(bitmap, width, height, quality);
    return out.size && out.size < blob.size ? out : blob;
  } catch {
    return blob;
  } finally {
    bitmap?.close?.();
  }
}

export const shrinkRefs = (refs) => Promise.all((refs ?? []).map((r) => shrinkRef(r)));

// Automatic image check: always a JPEG of at most 512 px (the /cf/check route takes JPEG only).
export async function checkJpeg(blob, max = REF_MAX) {
  const bitmap = await createImageBitmap(blob);
  try {
    const { width, height } = refFitSize(bitmap.width, bitmap.height, max);
    return await encodeJpeg(bitmap, width, height, 0.8);
  } finally {
    bitmap.close?.();
  }
}
