import { DEFAULTS } from '../core/defaults.js';
import { normalizeComicSettings } from '../core/comicsettings.js';
import { obj, oneOf, bool, int } from '../core/norm.js';

export const SETTINGS_KEY = 'komiks-ai:settings';
const PROVIDERS = ['gemini', 'openai', 'pollinations']; // providers with keys/models
const ORDERABLE = ['server', ...PROVIDERS, 'pollinationsFree', 'horde'];

// "Umumiy": defaults of new projects and app behaviour. The defaults are today's behaviour.
export const PAGE_COUNT_LIMITS = [10, 30];
export const GENERAL_DEFAULTS = Object.freeze({
  defaultStyle: DEFAULTS.styles[0], defaultPages: 10, confirmDelete: true, ideaTab: true, reduceMotion: false,
  theme: 'dark', // Qorong'i (the original look) | Yorug' | Tizim (prefers-color-scheme)
});
export const THEMES = ['dark', 'light', 'system'];

function normalizeGeneral(raw) {
  const g = obj(raw), D = GENERAL_DEFAULTS;
  return {
    defaultStyle: oneOf(g.defaultStyle, DEFAULTS.styles, D.defaultStyle),
    defaultPages: int(g.defaultPages, PAGE_COUNT_LIMITS, D.defaultPages),
    confirmDelete: bool(g.confirmDelete, D.confirmDelete),
    ideaTab: bool(g.ideaTab, D.ideaTab),
    reduceMotion: bool(g.reduceMotion, D.reduceMotion),
    theme: oneOf(g.theme, THEMES, D.theme),
  };
}

// Providers the user switched off in "Provayderlar tartibi" (the chain skips them).
const normalizeDisabled = (v) => (Array.isArray(v) ? ORDERABLE.filter((p) => v.includes(p)) : []);

// 'server' is added at the front when missing; Pollinations is always forced last;
// unknown/duplicate entries dropped. Ids missing from an older saved order (pollinationsFree,
// horde) are appended in default order, so they land before Puter (which the chain puts last).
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
  const r = obj(raw);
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
    disabledProviders: normalizeDisabled(r.disabledProviders),
    models,
    language: typeof r.language === 'string' && r.language ? r.language : DEFAULTS.language,
    askBeforePaid: typeof r.askBeforePaid === 'boolean' ? r.askBeforePaid : DEFAULTS.askBeforePaid,
    comicCaps: typeof r.comicCaps === 'boolean' ? r.comicCaps : DEFAULTS.comicCaps,
    // Puter ("user pays"): on by default, used only after the user agreed once
    puter: { enabled: obj(r.puter).enabled !== false, consent: obj(r.puter).consent === true },
    comic: normalizeComicSettings(r.comic), // "Komiks ko'rinishi" (page, panels, SFX, export, quality)
    general: normalizeGeneral(r.general),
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

// ---- settings file (Umumiy: eksport / import / standartga qaytarish) ----
export const SETTINGS_FILE_FORMAT = 'komiks-ai-settings';
const COMIC_FILE_FORMAT = 'komiks-ai-comic-settings'; // older file with the comic block only

// JSON text of the settings WITHOUT the API keys and the Puter sign-in state.
export function exportSettings(settings) {
  const { keys, puter, ...rest } = mergeSettings(settings);
  return JSON.stringify({ format: SETTINGS_FILE_FORMAT, version: 1, ...rest }, null, 2);
}

// Settings from a file's text, validated by mergeSettings; the current keys and Puter state are
// always kept (a file never sets them). Throws on a file that is not a settings file.
export function importSettings(current, text) {
  const data = JSON.parse(text);
  const cur = mergeSettings(current);
  const keep = { keys: cur.keys, puter: cur.puter };
  if (data?.format === COMIC_FILE_FORMAT) {
    return mergeSettings({ ...cur, comic: data.comic, comicCaps: typeof data.comicCaps === 'boolean' ? data.comicCaps : cur.comicCaps });
  }
  if (data?.format !== SETTINGS_FILE_FORMAT) throw new Error('format');
  const { format, version, ...rest } = data;
  return mergeSettings({ ...rest, ...keep });
}

// Which top-level Settings sections differ from the defaults (the keys and the Puter sign-in never
// count): { server, order, models, general }.
export function topChanged(settings) {
  const s = mergeSettings(settings), d = mergeSettings({});
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  return {
    server: s.proxyUrl !== d.proxyUrl,
    order: !eq(s.order, d.order) || !eq(s.disabledProviders, d.disabledProviders),
    models: !eq(s.models, d.models),
    general: !eq(s.general, d.general) || s.language !== d.language || s.askBeforePaid !== d.askBeforePaid,
  };
}

// "Hammasini standartga qaytarish": defaults everywhere, keys and Puter state kept.
export function resetSettings(current) {
  const cur = mergeSettings(current);
  return mergeSettings({ keys: cur.keys, puter: cur.puter });
}
