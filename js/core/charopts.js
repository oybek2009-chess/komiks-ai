// Per-character extras: read-aloud voice (voiceURI, voicePitch, voiceRate), a lettering colour for
// that character's bubble borders (bubbleColor) and age / role for the identity text. Every field is
// optional and absent by default, so a character without them behaves exactly as before.
import { color, dec } from './norm.js';
import { pickVoice } from './reader.js';

export const CHAR_LIMITS = { pitch: [0.5, 2], rate: [0.75, 1.5], age: 40, role: 60, voice: 200 };
const L = CHAR_LIMITS;
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// The character with its extras validated (invalid or empty ones removed). Other fields untouched.
export function normalizeCharacterExtras(c) {
  const out = { ...c };
  const set = (k, v) => { if (v === null || v === '' || v === undefined) delete out[k]; else out[k] = v; };
  if ('voiceURI' in c) set('voiceURI', text(c.voiceURI, L.voice));
  if ('voicePitch' in c) set('voicePitch', dec(c.voicePitch, L.pitch, 0.1, null));
  if ('voiceRate' in c) set('voiceRate', dec(c.voiceRate, L.rate, 0.05, null));
  if ('bubbleColor' in c) set('bubbleColor', color(c.bubbleColor, null));
  if ('age' in c) set('age', text(c.age, L.age));
  if ('role' in c) set('role', text(c.role, L.role));
  return out;
}

// " (age: 12; role: hero)" for the identity prompt; '' when neither is set.
export function charDetails(c) {
  const parts = [];
  if (text(c?.age, L.age)) parts.push(`age: ${text(c.age, L.age)}`);
  if (text(c?.role, L.role)) parts.push(`role: ${text(c.role, L.role)}`);
  return parts.length ? ` (${parts.join('; ')})` : '';
}

// { characterId: '#rrggbb' } of the characters with a lettering colour, or null when none has one.
export function characterTints(characters) {
  const out = {};
  for (const c of Array.isArray(characters) ? characters : []) {
    const tint = color(c?.bubbleColor, null);
    if (tint && c.id != null) out[c.id] = tint;
  }
  return Object.keys(out).length ? out : null;
}

// speechSynthesis voices of the project language ('uz' matches uz-UZ / uz_UZ).
export const voicesFor = (voices, lang) => (Array.isArray(voices) ? voices : [])
  .filter((v) => String(v?.lang ?? '').toLowerCase().replace('_', '-').split('-')[0] === String(lang ?? '').toLowerCase());

// Voice, pitch and rate of one read-aloud line: the speaking character's own voice settings,
// else the language's first voice, pitch 1 and the reader's rate (today's behaviour).
export function utteranceOptions(item, characters, { voices = [], lang, rate = 1 } = {}) {
  const c = item?.characterId != null ? (characters ?? []).find((x) => x?.id === item.characterId) : null;
  const own = c?.voiceURI ? (voices ?? []).find((v) => v?.voiceURI === c.voiceURI) : null;
  const pitch = dec(c?.voicePitch, L.pitch, 0.1, 1);
  const k = dec(c?.voiceRate, L.rate, 0.05, 1);
  return { voice: own ?? pickVoice(voices, lang), pitch, rate: Math.round(rate * k * 100) / 100 };
}
