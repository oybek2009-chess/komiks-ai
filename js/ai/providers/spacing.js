// Client-side spacing for rate-limited free routes. The time of the latest reserved call is kept
// in localStorage, so the spacing holds across tabs and reloads; reserving is synchronous, so
// calls made in one tab run in the order they were made.

export function abortableSleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
    const done = () => { signal?.removeEventListener('abort', stop); resolve(); };
    const t = setTimeout(done, ms);
    const stop = () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); };
    signal?.addEventListener('abort', stop, { once: true });
  });
}

const MAX_AHEAD = 10; // a stored time further ahead than this many gaps is a clock change: ignore it

export function createSpacer({ key, gapMs, storage = globalThis.localStorage, now = () => Date.now() }) {
  let mem = 0;
  const read = () => {
    let v = mem;
    try { const s = Number(storage?.getItem(key)); if (Number.isFinite(s) && s > v) v = s; } catch { /* storage unavailable */ }
    return v > now() + gapMs * MAX_AHEAD ? 0 : v;
  };
  const write = (t) => {
    mem = t;
    try { storage?.setItem(key, String(t)); } catch { /* storage unavailable */ }
  };
  return {
    // Takes the next free slot (at least minWaitMs from now); returns how long to wait for it.
    reserve(minWaitMs = 0) {
      const t = now();
      const last = read();
      const slot = Math.max(t + minWaitMs, last ? last + gapMs : t);
      write(slot);
      return slot - t;
    },
    // Gives back an unused slot (an aborted call) when no later call took one after it.
    release(slot) {
      if (read() === slot) write(slot - gapMs);
    },
    last: read,
  };
}
