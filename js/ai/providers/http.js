import { ProviderError, classifyHttp } from '../errors.js';

export const TIMEOUT_MS = 90000;

function scrub(text, secrets) {
  let out = String(text ?? '');
  for (const s of secrets) if (s && s.length >= 4) out = out.split(s).join('***');
  return out;
}

// fetch with timeout, error classification and key scrubbing.
// Returns the successful Response.
export async function request(provider, url, init, { signal, secrets = [] } = {}) {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let res;
  try {
    res = await fetch(url, { ...init, signal: combined });
  } catch (err) {
    if (signal?.aborted) throw err;
    if (err?.name === 'TimeoutError' || (err?.name === 'AbortError' && timeout.aborted)) {
      throw new ProviderError(`${provider}: timeout`, { provider, kind: 'timeout' });
    }
    if (err?.name === 'AbortError') throw err;
    throw new ProviderError(`${provider}: network error`, { provider, kind: 'network' });
  }
  if (!res.ok) {
    let body = '';
    try { body = await res.text(); } catch { /* ignore */ }
    const e = classifyHttp(provider, res.status, scrub(body, secrets), res.headers);
    e.message = scrub(e.message, secrets);
    throw e;
  }
  return res;
}

export function blocked(provider, why) {
  return new ProviderError(`${provider}: ${why}`, { provider, kind: 'blocked' });
}

export function b64ToBlob(b64, type = 'image/png') {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

export async function blobToB64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function readJson(res, provider) {
  try { return await res.json(); } catch { throw blocked(provider, 'invalid response'); }
}
