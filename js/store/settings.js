import { DEFAULTS } from '../core/defaults.js';

export const SETTINGS_KEY = 'komiks-ai:settings';
const PROVIDERS = ['gemini', 'openai', 'pollinations'];

// Pollinations is always forced last; unknown/duplicate entries dropped.
export function normalizeOrder(order) {
  const base = Array.isArray(order) ? order : DEFAULTS.order;
  const out = [];
  for (const p of [...base, ...DEFAULTS.order]) {
    if (PROVIDERS.includes(p) && p !== 'pollinations' && !out.includes(p)) out.push(p);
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
    order: normalizeOrder(r.order),
    models,
    language: typeof r.language === 'string' && r.language ? r.language : DEFAULTS.language,
    askBeforePaid: typeof r.askBeforePaid === 'boolean' ? r.askBeforePaid : DEFAULTS.askBeforePaid,
  };
}

export function loadSettings() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(SETTINGS_KEY)); } catch { /* corrupt or unavailable */ }
  return mergeSettings(raw);
}

export function saveSettings(s) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(mergeSettings(s)));
}
