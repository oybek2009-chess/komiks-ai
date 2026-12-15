// "Bugungi sarf": today's successful images and texts per provider with a small bar for
// Cloudflare's share of the free daily allocation (store/usage.js). Text only: no innerHTML.
import { el } from './common.js';
import { readUsage, usageSummary } from '../store/usage.js';
import { CF_STEPS } from '../ai/providers/server.js';

// getGen() -> the current settings.comic.gen; returns a { row, sync } control.
export function usageMeter(getGen) {
  const line = el('span', { className: 'usage-line', role: 'status' });
  const bar = el('progress', { className: 'usage-bar', max: 1, value: 0 });
  bar.setAttribute('aria-label', "Cloudflare bepul kunlik limitidan ishlatilgani");
  const note = el('small', { className: 'muted', textContent: "Hisob har kuni 00:00 UTC da (Toshkent vaqti 05:00) nolga tushadi. Cloudflare soni taxminiy: \"Rasm sifati\" qadamlari va tanlangan modelga qarab hisoblanadi." });
  const sync = () => {
    const g = getGen();
    const s = usageSummary(readUsage(), { model: g.cfImageModel, steps: CF_STEPS[g.quality] ?? CF_STEPS.balanced });
    line.textContent = s.text;
    bar.value = s.share;
    bar.title = `${Math.round(s.share * 100)}%`;
  };
  sync();
  const row = el('div', { className: 'cs-row usage-row' }, el('span', { className: 'cs-label', textContent: 'Bugungi sarf' }),
    el('div', { className: 'usage-box' }, line, bar, note));
  row.dataset.label = 'Bugungi sarf kunlik hisob limit';
  return { row, sync };
}
