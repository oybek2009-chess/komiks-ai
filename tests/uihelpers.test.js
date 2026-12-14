import { test } from 'node:test';
import assert from 'node:assert/strict';
import { debounce, validateImageFile, clampPanelCount, MAX_IMAGE_BYTES } from '../js/core/uihelpers.js';

function fakeTimers() {
  let now = 0; let seq = 0; const t = new Map();
  return {
    setT: (fn, ms) => { t.set(++seq, { fn, at: now + ms }); return seq; },
    clearT: (id) => t.delete(id),
    advance(ms) {
      now += ms;
      for (const [id, x] of [...t]) if (x.at <= now) { t.delete(id); x.fn(); }
    },
  };
}

test('debounce coalesces calls and uses the last arguments', () => {
  const ft = fakeTimers(); const calls = [];
  const d = debounce((v) => calls.push(v), 500, ft);
  d(1); ft.advance(300); d(2); ft.advance(300);
  assert.deepEqual(calls, []);
  ft.advance(200);
  assert.deepEqual(calls, [2]);
});

test('debounce flush runs pending call immediately, once; no-op when idle', () => {
  const ft = fakeTimers(); const calls = [];
  const d = debounce((v) => calls.push(v), 500, ft);
  d.flush(); assert.deepEqual(calls, []);
  d('a'); d.flush(); ft.advance(1000);
  assert.deepEqual(calls, ['a']);
});

test('debounce cancel drops pending call', () => {
  const ft = fakeTimers(); const calls = [];
  const d = debounce((v) => calls.push(v), 500, ft);
  d(1); d.cancel(); ft.advance(1000);
  assert.deepEqual(calls, []);
});

test('validateImageFile accepts image/* up to 8 MB only', () => {
  assert.equal(validateImageFile({ type: 'image/png', size: 100 }), null);
  assert.equal(validateImageFile({ type: 'image/jpeg', size: MAX_IMAGE_BYTES }), null);
  assert.match(validateImageFile({ type: 'application/pdf', size: 10 }), /rasm/i);
  assert.match(validateImageFile({ type: '', size: 10 }), /rasm/i);
  assert.match(validateImageFile({ type: 'image/png', size: MAX_IMAGE_BYTES + 1 }), /8 MB/);
  assert.match(validateImageFile(null), /rasm/i);
});

test('clampPanelCount clamps to 1..24, default 8 for junk', () => {
  assert.equal(clampPanelCount('12'), 12);
  assert.equal(clampPanelCount(0), 1);
  assert.equal(clampPanelCount(99), 24);
  assert.equal(clampPanelCount('abc'), 8);
  assert.equal(clampPanelCount(5.7), 6);
});
