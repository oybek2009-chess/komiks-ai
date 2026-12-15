// Reader options (Sozlamalar → O'qish): page transition, background (black / page colour /
// blurred page), auto-play every N seconds and the page number. Defaults: today's reader.
import { readerView, autoplayNext } from '../core/moreopts.js';
import { el } from './common.js';

const reduced = () => document.documentElement.classList.contains('reduce-motion')
  || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

// overlay / stage / sheet: the reader's elements; bar: its toolbar; canvasFor(i) -> Promise<canvas>;
// getState() -> { index, count }; turn(i): shows page i (page mode).
export function readerExtras({ reader, bg, overlay, stage, sheet, bar, canvasFor, getState, turn }) {
  const v = readerView(reader, { reduceMotion: reduced() });
  overlay.classList.add(`reader-bg-${v.background}`);
  if (v.background === 'page') overlay.style.setProperty('--reader-bg', bg);

  // blurred copy of the current page behind it
  const backdrop = v.background === 'blur' ? el('canvas', { className: 'reader-backdrop', width: 48, height: 64 }) : null;
  if (backdrop) { backdrop.setAttribute('aria-hidden', 'true'); stage.prepend(backdrop); }

  const pageNo = v.pageNumbers ? el('span', { className: 'reader-pageno', ariaHidden: 'true' }) : null;
  if (pageNo) stage.append(pageNo);

  // auto-play (only when switched on in Settings): a pause/resume toggle in the bar; any other
  // input on the page stops it
  let timer = 0, playing = false;
  const auto = el('button', { type: 'button', className: 'chip reader-auto', textContent: `Avto ${Math.round((v.autoplayMs || 6000) / 1000)}s` });
  auto.title = "Avtomatik varaqlash (Sozlamalar → O'qish)";
  const schedule = () => {
    clearTimeout(timer);
    if (!playing) return;
    const next = autoplayNext(getState());
    if (next === null) { setPlaying(false); return; }
    timer = setTimeout(() => { if (playing) turn(next); }, v.autoplayMs || 6000);
  };
  function setPlaying(on) {
    playing = on;
    auto.setAttribute('aria-pressed', String(on));
    schedule();
  }
  auto.onclick = () => setPlaying(!playing);
  if (v.autoplayMs) bar.append(auto);
  const stopOnInput = (e) => { if (playing && !auto.contains(e.target)) setPlaying(false); };
  stage.addEventListener('pointerdown', stopOnInput);
  document.addEventListener('keydown', stopOnInput);

  let last = getState().index;
  return {
    // page i is now shown (page mode: animated by the transition setting)
    shown(i, pageMode) {
      const s = getState();
      if (pageNo) pageNo.textContent = `${s.index + 1} / ${s.count}`;
      if (pageMode && v.transition !== 'none' && i !== last) {
        const cls = v.transition === 'fade' ? 'turn-fade' : i > last ? 'turn-next' : 'turn-prev';
        sheet.classList.remove('turn-fade', 'turn-next', 'turn-prev');
        void sheet.offsetWidth; // restart the animation
        sheet.classList.add(cls);
      }
      last = i;
      if (backdrop) {
        canvasFor(i).then((c) => {
          if (!c.width || getState().index !== i) return;
          const ctx = backdrop.getContext('2d');
          ctx.drawImage(c, 0, 0, backdrop.width, backdrop.height);
        });
      }
      schedule();
    },
    start() { if (v.autoplayMs) setPlaying(true); },
    dispose() {
      playing = false;
      clearTimeout(timer);
      document.removeEventListener('keydown', stopOnInput);
    },
  };
}
