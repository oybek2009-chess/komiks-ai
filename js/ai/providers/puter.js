// Puter.js ("user pays"): each user signs in to their own free Puter account and the images are
// drawn on that account. Last free route before Pollinations, and only after the user agreed
// (settings.puter.consent). The third-party script is loaded on first use, never at page load
// (the page keeps API keys in localStorage), and Puter only ever gets the prompt.
import { ProviderError } from '../errors.js';

const ID = 'puter';
export const PUTER_SCRIPT = 'https://js.puter.com/v2/';
const IMAGE_MODEL = 'black-forest-labs/flux-schnell'; // developer.puter.com "free-unlimited-flux-api"
const LOAD_TIMEOUT = 20000;

let loading = null;
export function resetPuterLoader() { loading = null; } // tests

// Adds the <script> once; resolves with window.puter.
export function loadPuter() {
  if (globalThis.puter?.ai) return Promise.resolve(globalThis.puter);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      const fail = () => { clearTimeout(timer); loading = null; reject(new ProviderError("Puter yuklanmadi", { provider: ID, kind: 'network' })); };
      const timer = setTimeout(fail, LOAD_TIMEOUT);
      s.src = PUTER_SCRIPT;
      s.async = true;
      s.onload = () => { clearTimeout(timer); if (globalThis.puter?.ai) resolve(globalThis.puter); else fail(); };
      s.onerror = fail;
      document.head.append(s);
    });
  }
  return loading;
}

// Puter rejects with { error: code, msg } or { error: { code, message } } or an Error.
export function puterError(err) {
  const code = String(err?.error?.code ?? err?.error ?? err?.code ?? '');
  const text = `${code} ${err?.msg ?? ''} ${err?.error?.message ?? ''} ${err?.message ?? ''}`;
  let kind = 'server';
  if (/auth_window_closed|popup_blocked|unsupported_origin|sign.?in|not.?signed|unauthori[sz]ed|verification_required/i.test(text)) kind = 'auth';
  else if (/insufficient|funds|credit|quota|usage|limit|balance|429/i.test(text)) kind = 'quota';
  return new ProviderError(`Puter: ${text.replace(/\s+/g, ' ').trim().slice(0, 200) || 'xatolik'}`, { provider: ID, kind });
}

async function signedIn() {
  const p = await loadPuter();
  let ok = false;
  try { ok = !!(await p.auth.isSignedIn()); } catch { ok = false; }
  if (!ok) throw new ProviderError('Puter: hisobga kirilmagan', { provider: ID, kind: 'auth' });
  return p;
}

// The <img> Puter returns -> Blob (its src is a data: or blob: URL; canvas as a fallback).
async function imageBlob(img) {
  try {
    const res = await fetch(img.src);
    const blob = await res.blob();
    if (blob.size && blob.type.startsWith('image/')) return blob;
  } catch { /* fall through */ }
  if (!img.complete && img.decode) await img.decode();
  const c = document.createElement('canvas');
  c.width = img.naturalWidth || img.width;
  c.height = img.naturalHeight || img.height;
  c.getContext('2d').drawImage(img, 0, 0);
  const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
  if (!blob) throw new ProviderError('Puter: rasm yo\'q', { provider: ID, kind: 'server' });
  return blob;
}

export default {
  id: ID,
  name: 'Puter',
  paid: false,
  isConfigured: (settings) => settings?.puter?.enabled !== false,
  // asked again when the user agreed before but is signed out now (sign-in needs a click)
  needsConsent: (settings) => !settings?.puter?.consent
    || (typeof globalThis.puter?.auth?.isSignedIn === 'function' && !globalThis.puter.auth.isSignedIn()),

  async generateImage(prompt, { signal } = {}) {
    const p = await signedIn();
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    let img;
    try { img = await p.ai.txt2img(String(prompt), { model: IMAGE_MODEL }); } catch (e) { throw puterError(e); }
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (!img?.src) throw new ProviderError("Puter: rasm yo'q", { provider: ID, kind: 'server' });
    return imageBlob(img);
  },

  async generateText(prompt) {
    const p = await signedIn();
    let out;
    try { out = await p.ai.chat(String(prompt)); } catch (e) { throw puterError(e); }
    const c = out?.message?.content;
    const text = typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x?.text ?? '').join('') : typeof out === 'string' ? out : '';
    if (!text) throw new ProviderError("Puter: javob yo'q", { provider: ID, kind: 'server' });
    return text;
  },
};

// Called from the consent dialog's click (a user gesture, so the sign-in popup may open).
export async function puterSignIn() {
  const p = await loadPuter();
  try {
    if (!(await p.auth.isSignedIn())) await p.auth.signIn();
  } catch (e) { throw puterError(e); }
  return true;
}

export async function puterSignOut() {
  if (!globalThis.puter?.auth) return;
  try { await globalThis.puter.auth.signOut(); } catch { /* already signed out */ }
}

// 'ulangan' | 'ulanmagan' without loading the script unless it is already there.
export async function puterStatus() {
  if (!globalThis.puter?.auth) return false;
  try { return !!(await globalThis.puter.auth.isSignedIn()); } catch { return false; }
}
