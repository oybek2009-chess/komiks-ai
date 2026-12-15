// "Ovozli o'qish": speechSynthesis reads the current page's lines (core/reader.js
// readAloudQueue) one by one, highlighting each, then turns the page and goes on.
// Pause cancels the speech and keeps the position, so play resumes at the same line.
import { pickVoice, clampRate } from '../core/reader.js';
import { speechLang } from '../core/voice.js';

// getQueue() -> the current page's lines; onLine(item | null) highlights; nextPage() -> true when
// it turned to another page; onState(playing).
export function createReadAloud({ win = window, lang, getQueue, onLine, nextPage, onState }) {
  const synth = win.speechSynthesis;
  let playing = false, queue = null, pos = 0, rate = 1, gen = 0;

  const setPlaying = (v) => { playing = v; onState(v); };
  function cancel() { gen++; synth.cancel(); }

  function speakNext() {
    if (!playing) return;
    queue ??= getQueue();
    if (pos >= queue.length) {
      onLine(null);
      queue = null; pos = 0;
      if (nextPage()) { const my = gen; setTimeout(() => { if (my === gen) speakNext(); }, 400); } else setPlaying(false);
      return;
    }
    const item = queue[pos];
    const u = new win.SpeechSynthesisUtterance(item.text);
    u.lang = speechLang(lang);
    const voice = pickVoice(synth.getVoices?.() ?? [], lang); // else the browser's default voice
    if (voice) u.voice = voice;
    u.rate = rate;
    const my = ++gen;
    const next = () => { if (my !== gen) return; pos++; speakNext(); };
    u.onend = next;
    u.onerror = next; // a line that cannot be spoken is skipped
    onLine(item);
    synth.speak(u);
  }

  return {
    get playing() { return playing; },
    play() { if (playing) return; synth.cancel(); setPlaying(true); speakNext(); },
    pause() { if (!playing) return; cancel(); setPlaying(false); },
    toggle() { if (playing) this.pause(); else this.play(); },
    setRate(v) { rate = clampRate(v); },
    // the page was changed by the reader: start again at its first line
    pageChanged() { cancel(); queue = null; pos = 0; onLine(null); if (playing) speakNext(); },
    dispose() { playing = false; cancel(); },
  };
}
