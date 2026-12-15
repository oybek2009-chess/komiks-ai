import { DEFAULTS } from '../core/defaults.js';
import { formatBytes, storageSegments } from '../core/uihelpers.js';
import { loadSettings } from '../store/settings.js';
import { el } from './common.js';

const SEGMENTS = 20;
let serverCheck = null; // one reachability check per page load

// Any response (even opaque) counts as online; 5 s timeout, no retries.
function checkServer() {
  if (!serverCheck) {
    const base = (loadSettings().proxyUrl || DEFAULTS.proxyUrl).replace(/\/+$/, '');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    serverCheck = fetch(`${base}/`, { mode: 'no-cors', cache: 'no-store', signal: ctrl.signal })
      .then(() => true, () => false)
      .finally(() => clearTimeout(timer));
  }
  return serverCheck;
}

// "TIZIM HOLATI" card for the Projects screen: project count, storage use, server reachability.
export function statusCard() {
  const value = (text) => el('span', { className: 'v', textContent: text });
  const count = value('—');
  const storage = value('—');
  const server = value('tekshirilmoqda…');
  const row = (k, v) => el('div', { className: 'kv' }, el('span', { className: 'k', textContent: k }), el('span', { className: 'dots' }), v);
  const segs = Array.from({ length: SEGMENTS }, () => el('span'));
  const bar = el('div', { className: 'seg-bar' }, ...segs);
  bar.setAttribute('aria-hidden', 'true');
  const foot = el('p', { className: 'status-foot', textContent: 'Tekshirilmoqda…' });
  const card = el('aside', { className: 'card status-card' },
    el('h2', { textContent: 'Tizim holati' }), row('Loyihalar', count), row('Xotira', storage), row('Server', server), bar, foot);
  card.setAttribute('aria-label', 'Tizim holati');

  navigator.storage?.estimate?.().then(({ usage, quota }) => {
    storage.textContent = `${formatBytes(usage)} / ${formatBytes(quota)}`;
    const n = storageSegments(usage, quota, SEGMENTS);
    segs.forEach((s, i) => s.classList.toggle('on', i < n));
  }, () => {});
  checkServer().then((online) => {
    server.textContent = online ? 'ONLINE' : 'OFFLINE';
    server.classList.toggle('bad', !online);
    foot.textContent = online ? 'Barcha tizimlar ishlayapti' : "Server bilan aloqa yo'q";
    foot.classList.toggle('bad', !online);
  });

  return { el: card, setCount: (n) => { count.textContent = String(n); } };
}
