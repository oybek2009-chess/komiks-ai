import test from 'node:test';
import assert from 'node:assert/strict';
import { readUsage, recordUsage, usageSummary, utcDay, USAGE_KEY } from '../js/store/usage.js';

const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
const T = Date.UTC(2026, 11, 15, 18, 59, 0); // 23:59 Tashkent

test('counts successes per provider and capability on the UTC day', () => {
  const storage = mem();
  recordUsage('server', 'image', { storage, now: T });
  recordUsage('server', 'image', { storage, now: T });
  recordUsage('horde', 'image', { storage, now: T });
  recordUsage('server', 'text', { storage, now: T });
  recordUsage('bad id!', 'image', { storage, now: T });
  recordUsage('server', 'video', { storage, now: T });
  assert.deepEqual(readUsage({ storage, now: T }), { day: '2026-12-15', image: { server: 2, horde: 1 }, text: { server: 1 } });
});

test('resets at 00:00 UTC (05:00 Tashkent), not at local midnight', () => {
  const storage = mem();
  const before = Date.UTC(2026, 11, 15, 23, 59, 59);
  const after = Date.UTC(2026, 11, 16, 0, 0, 1);
  assert.equal(utcDay(before), '2026-12-15');
  recordUsage('server', 'image', { storage, now: before });
  assert.equal(readUsage({ storage, now: before }).image.server, 1);
  assert.deepEqual(readUsage({ storage, now: after }).image, {});
  recordUsage('server', 'image', { storage, now: after });
  assert.deepEqual(JSON.parse(storage.m.get(USAGE_KEY)), { day: '2026-12-16', image: { server: 1 }, text: {} });
});

test('corrupt or missing storage never throws', () => {
  const storage = mem();
  storage.setItem(USAGE_KEY, '{not json');
  assert.deepEqual(readUsage({ storage, now: T }).image, {});
  storage.setItem(USAGE_KEY, JSON.stringify({ day: '2026-12-15', image: { server: -3, horde: 'x', pollinationsFree: 2 } }));
  assert.deepEqual(readUsage({ storage, now: T }).image, { pollinationsFree: 2 });
  recordUsage('server', 'image', { storage: null, now: T });
  const full = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  recordUsage('server', 'image', { storage: full, now: T });
});

test('summary line uses the steps of "Rasm sifati" for the Cloudflare estimate', () => {
  const u = { image: { server: 37, pollinationsFree: 12, horde: 3 }, text: {} };
  const s = usageSummary(u, { model: '@cf/black-forest-labs/flux-1-schnell', steps: 6 });
  assert.equal(s.text, 'Bugun: Cloudflare ≈ 37 / ~130 rasm · Pollinations 12 · AI Horde 3');
  assert.equal(s.cap, 130);
  assert.ok(Math.abs(s.share - 37 / 130) < 1e-9);
  assert.equal(usageSummary(u, { model: '@cf/black-forest-labs/flux-1-schnell', steps: 4 }).cap, 173);
  const t = usageSummary({ image: {}, text: { server: 2 } }, { steps: 6 });
  assert.equal(t.text, 'Bugun: Cloudflare ≈ 0 / ~130 rasm · matn: Cloudflare 2');
  assert.equal(usageSummary({ image: { server: 500 } }, { steps: 6 }).share, 1);
});
