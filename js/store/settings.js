import { DEFAULTS } from '../core/defaults.js';
import { normalizeComicSettings } from '../core/comicsettings.js';

export const SETTINGS_KEY = 'komiks-ai:settings';
const PROVIDERS = ['gemini', 'openai', 'pollinations']; // providers with keys/models
const ORDERABLE = ['server', ...PROVIDERS];

// 'server' is added at the front when missing; Pollinations is always forced last;
// unknown/duplicate entries dropped.
export function normalizeOrder(order) {
  const given = Array.isArray(order) ? order : DEFAULTS.order;
  const base = given.includes('server') ? given : ['server', ...given];
  const out = [];
  for (const p of [...base, ...DEFAULTS.order]) {
    if (ORDERABLE.includes(p) && p !== 'pollinations' && !out.includes(p)) out.push(p);
  }
  out.push('pollinations');
  return out;
}

// Merge stored (possibly partial / corrupt) settings over DEFAULTS.
export function mergeSettings(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const keys = {};
  const models = {};
  for (const p of PROVIDERS) {
    keys[p] = typeof obj(r.keys)[p] === 'string' ? r.keys[p] : '';
    models[p] = { ...DEFAULTS.models[p] };
    for (const k of Object.keys(DEFAULTS.models[p])) {
      const v = obj(obj(r.models)[p])[k];
      if (typeof v === 'string' && v.trim()) models[p][k] = v.trim();
    }
  }
  return {
    keys,
    proxyUrl: typeof r.proxyUrl === 'string' && r.proxyUrl.trim() ? r.proxyUrl.trim() : DEFAULTS.proxyUrl,
    order: normalizeOrder(r.order),
    models,
    language: typeof r.language === 'string' && r.language ? r.language : DEFAULTS.language,
    askBeforePaid: typeof r.askBeforePaid === 'boolean' ? r.askBeforePaid : DEFAULTS.askBeforePaid,
    comicCaps: typeof r.comicCaps === 'boolean' ? r.comicCaps : DEFAULTS.comicCaps,
    // Puter ("user pays"): on by default, used only after the user agreed once
    puter: { enabled: obj(r.puter).enabled !== false, consent: obj(r.puter).consent === true },
    comic: normalizeComicSettings(r.comic), // "Komiks ko'rinishi" (page, panels, SFX, export, quality)
  };
}

export function loadSettings() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch { /* corrupt or unavailable */ }
  return mergeSettings(raw);
}

export function saveSettings(s) {
  const merged = mergeSettings(s);
  // Only a custom URL is stored; empty/default keeps following DEFAULT_PROXY_URL.
  if (merged.proxyUrl === DEFAULTS.proxyUrl) delete merged.proxyUrl;
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged));
}
