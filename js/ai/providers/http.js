import { ProviderError, classifyHttp } from '../errors.js';

export const TIMEOUT_MS = 90000;
let timeoutMs = TIMEOUT_MS; // "So'rov muddati" (settings.comic.gen.timeout), set by createChain

export function setRequestTimeout(ms) {
  timeoutMs = Number.isFinite(ms) && ms > 0 ? ms : TIMEOUT_MS;
}
export const getRequestTimeout = () => timeoutMs;

function scrub(text, secrets) {
  let out = String(text ?? '');
  for (const s of secrets) if (s && s.length >= 4) out = out.split(s).join('***');
  return out;
}

const contexts = new WeakMap();

// Maps a fetch/body-read failure to the required error: caller abort is
// rethrown unchanged, timeout -> 'timeout', anything else -> 'network'.
function failure(err, provider, signal, timeout) {
  if (signal?.aborted) return err;
  if (err?.name === 'TimeoutError' || timeout.aborted) {
    return new ProviderError(`${provider}: timeout`, { provider, kind: 'timeout' });
  }
  if (err?.name === 'AbortError') return err;
  return new ProviderError(`${provider}: network error`, { provider, kind: 'network' });
}

// fetch with timeout, error classification and key scrubbing.
// Returns the successful Response.
export async function request(provider, url, init, { signal, secrets = [] } = {}) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let res;
  try {
    res = await fetch(url, { ...init, signal: combined });
  } catch (err) {
    throw failure(err, provider, signal, timeout);
  }
  contexts.set(res, { provider, signal, timeout });
  if (!res.ok) {
    let body = '';
    try { body = await res.text(); } catch { /* ignore */ }
    const e = classifyHttp(provider, res.status, scrub(body, secrets), res.headers);
    e.message = scrub(e.message, secrets);
    throw e;
  }
  return res;
}

// Reads a response body with the same abort/timeout/network classification
// as request(). SyntaxError (bad JSON) is passed through for the caller.
export async function readBody(res, read) {
  const ctx = contexts.get(res);
  try {
    return await read(res);
  } catch (err) {
    if (err instanceof SyntaxError || !ctx) throw err;
    throw failure(err, ctx.provider, ctx.signal, ctx.timeout);
  }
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
  try {
    return await readBody(res, (r) => r.json());
  } catch (err) {
    if (err instanceof SyntaxError) throw blocked(provider, 'invalid response');
    throw err;
  }
}

export const readBlob = (res) => readBody(res, (r) => r.blob());

// An image body; anything else (an HTML error page served with 200) is a server error.
export async function readImage(res, provider) {
  const blob = await readBlob(res);
  if (blob.size && !/^image\//i.test(blob.type)) {
    throw new ProviderError(`${provider}: not an image (${blob.type || 'unknown type'})`, { provider, kind: 'server' });
  }
  return blob;
}
