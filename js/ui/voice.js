// Microphone button (Web Speech API) for a text field: the words heard go in at the cursor.
// Hidden when the browser has no speech recognition. The language follows the project.
import { speechCtor, speechLang, insertAt } from '../core/voice.js';
import { iconButton } from './icons.js';
import { toast } from './dialogs.js';

// getTarget() -> the <textarea>/<input> to write into; before() runs first (e.g. show the field).
export function micButton(getTarget, { getLanguage, before } = {}) {
  const Rec = speechCtor(globalThis);
  const btn = iconButton('mic', 'Ovoz bilan yozish', { className: 'mic-btn' });
  btn.setAttribute('aria-pressed', 'false');
  if (!Rec) { btn.hidden = true; return btn; }
  let rec = null;
  const stop = () => { rec?.stop(); };
  const setOn = (on) => {
    btn.setAttribute('aria-pressed', String(on));
    btn.classList.toggle('is-recording', on);
    const label = on ? "Yozib olishni to'xtatish" : 'Ovoz bilan yozish';
    btn.setAttribute('aria-label', label);
    btn.title = label;
  };
  btn.onclick = () => {
    if (rec) { stop(); return; }
    before?.();
    const field = getTarget();
    if (!field || field.readOnly || field.disabled) return;
    let start = field.selectionStart ?? field.value.length;
    let end = field.selectionEnd ?? start;
    rec = new Rec();
    rec.lang = speechLang(getLanguage?.());
    rec.interimResults = false;
    rec.continuous = true;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (!e.results[i].isFinal) continue;
        const { value, caret } = insertAt(field.value, start, end, e.results[i][0].transcript);
        field.value = value;
        start = end = caret;
        field.setSelectionRange?.(caret, caret);
        field.dispatchEvent(new Event('input', { bubbles: true })); // the screen's autosave
      }
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast("Mikrofonga ruxsat berilmadi", 'error');
      else if (e.error !== 'no-speech' && e.error !== 'aborted') toast("Ovozni tanib bo'lmadi", 'error');
    };
    rec.onend = () => { rec = null; setOn(false); };
    try { rec.start(); setOn(true); field.focus(); } catch { rec = null; setOn(false); toast("Ovozni tanib bo'lmadi", 'error'); }
  };
  return btn;
}
