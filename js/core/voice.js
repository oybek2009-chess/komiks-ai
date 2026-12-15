// Voice input (Web Speech API): availability and language are pure so they can be tested.
export const SPEECH_LANGS = { uz: 'uz-UZ', ru: 'ru-RU', en: 'en-US', tr: 'tr-TR', kk: 'kk-KZ', ky: 'ky-KG', tg: 'tg-TJ' };

// The recognition constructor of a window-like object, else null.
export function speechCtor(win) {
  const C = win?.SpeechRecognition ?? win?.webkitSpeechRecognition;
  return typeof C === 'function' ? C : null;
}
export const speechAvailable = (win) => speechCtor(win) !== null;
export const speechLang = (code) => SPEECH_LANGS[code] ?? SPEECH_LANGS.uz;

// text put in place of value[start..end), with a space on each side where words would touch.
export function insertAt(value, start, end, text) {
  const v = String(value ?? '');
  const a = Math.max(0, Math.min(v.length, start ?? v.length)), b = Math.max(a, Math.min(v.length, end ?? a));
  const t = String(text ?? '').trim();
  const before = v.slice(0, a), after = v.slice(b);
  const lead = before && !/\s$/.test(before) ? ' ' : '';
  const trail = after && !/^\s/.test(after) ? ' ' : '';
  return { value: before + lead + t + trail + after, caret: (before + lead + t).length };
}
