import test from 'node:test';
import assert from 'node:assert/strict';
import { formatClock, formatBytes, storageSegments } from '../js/core/uihelpers.js';

const fakeDate = (h, m, s, offsetMin) => ({
  getHours: () => h, getMinutes: () => m, getSeconds: () => s, getTimezoneOffset: () => offsetMin,
});

test('formatClock: local time and UTC offset', () => {
  assert.deepEqual(formatClock(fakeDate(23, 47, 2, -300)), { time: '23:47:02', tz: 'UTC+5' });
  assert.deepEqual(formatClock(fakeDate(4, 5, 6, 0)), { time: '04:05:06', tz: 'UTC+0' });
  assert.deepEqual(formatClock(fakeDate(9, 0, 0, -330)), { time: '09:00:00', tz: 'UTC+5:30' });
  assert.deepEqual(formatClock(fakeDate(9, 0, 0, 240)), { time: '09:00:00', tz: 'UTC-4' });
});

test('formatBytes uses B/KB/MB/GB with one decimal', () => {
  assert.equal(formatBytes(0), '0 B');
  assert.equal(formatBytes(1536), '1.5 KB');
  assert.equal(formatBytes(12.3 * 1024 * 1024), '12.3 MB');
  assert.equal(formatBytes(2 * 1024 ** 3), '2.0 GB');
  assert.equal(formatBytes(undefined), '—');
});

test('storageSegments: filled segments out of n, at least 1 when anything is used', () => {
  assert.equal(storageSegments(0, 100, 20), 0);
  assert.equal(storageSegments(1, 1000, 20), 1);
  assert.equal(storageSegments(50, 100, 20), 10);
  assert.equal(storageSegments(200, 100, 20), 20);
  assert.equal(storageSegments(5, 0, 20), 0);
});
