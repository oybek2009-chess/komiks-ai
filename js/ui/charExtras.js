// Extra fields of a character card (Personajlar): age, role, read-aloud voice with pitch and rate,
// and an optional lettering colour for that character's bubble borders. All optional, off by
// default (core/charopts.js). edited() marks the card changed and autosaves. Text only.
import { CHAR_LIMITS, voicesFor, normalizeCharacterExtras } from '../core/charopts.js';
import { speechSynthAvailable } from '../core/reader.js';
import { el, field } from './common.js';
import { hint } from './csControls.js';

const voiceList = () => {
  try { return globalThis.speechSynthesis?.getVoices?.() ?? []; } catch { return []; }
};

// An emptied field becomes undefined (not deleted) so "Saqlash" (upsertCharacter) also clears it.
function setField(c, key, value) {
  const n = normalizeCharacterExtras({ [key]: value });
  c[key] = key in n ? n[key] : undefined;
}

function numberRow(label, [min, max], step, get, set) {
  const range = el('input', { type: 'range', min, max, step, value: get() });
  const out = el('output', { className: 'cx-out', textContent: get().toFixed(2) });
  range.setAttribute('aria-label', label);
  range.oninput = () => { set(Number(range.value)); out.textContent = Number(range.value).toFixed(2); };
  return el('label', { className: 'field cx-num' }, el('span', { textContent: label }), el('div', { className: 'cx-range' }, range, out));
}

// c: the character (mutated); lang(): the project language; edited(): autosave.
export function characterExtras(c, lang, edited) {
  const age = el('input', { type: 'text', value: c.age ?? '', maxLength: CHAR_LIMITS.age, placeholder: 'masalan: 12 yosh' });
  const role = el('input', { type: 'text', value: c.role ?? '', maxLength: CHAR_LIMITS.role, placeholder: 'masalan: bosh qahramon' });
  age.oninput = () => { setField(c, 'age', age.value); edited(); };
  role.oninput = () => { setField(c, 'role', role.value); edited(); };
  const rows = [
    hint(field('Yoshi', age), "Bo'sh bo'lmasa, rasm tavsifiga (identity) qo'shiladi"),
    hint(field('Roli', role), "Bo'sh bo'lmasa, rasm tavsifiga (identity) qo'shiladi"),
  ];

  // lettering colour: off by default
  const tintOn = el('input', { type: 'checkbox', checked: !!c.bubbleColor });
  const tint = el('input', { type: 'color', value: c.bubbleColor ?? '#e63946', disabled: !c.bubbleColor });
  tint.setAttribute('aria-label', 'Pufak chegarasi rangi');
  const applyTint = () => { setField(c, 'bubbleColor', tintOn.checked ? tint.value : ''); tint.disabled = !tintOn.checked; edited(); };
  tintOn.onchange = applyTint;
  tint.oninput = applyTint;
  rows.push(hint(el('label', { className: 'check cx-tint' }, tintOn, el('span', { textContent: 'Pufak chegarasi rangi' }), tint),
    "Shu personaj gapirgan pufaklar chegarasi shu rangda chiziladi (ekranda va eksportda)"));

  if (speechSynthAvailable(globalThis.window)) {
    const voice = el('select');
    voice.setAttribute('aria-label', 'Ovozi');
    const fillVoices = () => {
      const list = voicesFor(voiceList(), lang());
      voice.replaceChildren(el('option', { value: '', textContent: 'Standart ovoz' }),
        ...list.map((v) => el('option', { value: v.voiceURI, textContent: `${v.name} (${v.lang})` })));
      if (c.voiceURI && !list.some((v) => v.voiceURI === c.voiceURI)) voice.append(el('option', { value: c.voiceURI, textContent: `${c.voiceURI} (bu qurilmada yo'q)` }));
      voice.value = c.voiceURI ?? '';
    };
    fillVoices();
    globalThis.speechSynthesis.addEventListener?.('voiceschanged', fillVoices, { once: true }); // voices load late in Chrome
    voice.onchange = () => { setField(c, 'voiceURI', voice.value); edited(); };
    const pitch = numberRow('Ovoz balandligi', CHAR_LIMITS.pitch, 0.1, () => c.voicePitch ?? 1, (v) => { setField(c, 'voicePitch', v); edited(); });
    const rate = numberRow('Ovoz tezligi', CHAR_LIMITS.rate, 0.05, () => c.voiceRate ?? 1, (v) => { setField(c, 'voiceRate', v); edited(); });
    rows.push(hint(field("Ovozli o'qishdagi ovozi", voice), "O'quvchida \"Ovozli o'qish\" shu personaj gaplarini shu ovozda o'qiydi (loyiha tilidagi ovozlar)"),
      hint(pitch, '0.5 = past, 2 = baland; 1 = standart'), hint(rate, "O'quvchi tezligiga ko'paytiriladi; 1 = standart"));
  }

  const body = el('div', { className: 'cx-body' }, ...rows);
  return el('details', { className: 'cx' }, el('summary', { textContent: "Qo'shimcha: yosh, rol, ovoz, rang" }), body);
}
