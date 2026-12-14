import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHash } from '../js/core/route.js';

test('parseHash routes', () => {
  assert.deepEqual(parseHash(''), { screen: 'projects' });
  assert.deepEqual(parseHash('#/settings'), { screen: 'settings' });
  assert.deepEqual(parseHash('#/p/abc%20d/comic'), { screen: 'comic', projectId: 'abc d' });
  assert.deepEqual(parseHash('#/p/abc/bogus'), { screen: 'projects' });
  assert.deepEqual(parseHash('#/p/abc/settings'), { screen: 'projects' });
});

test('parseHash malformed escape falls back to projects', () => {
  assert.deepEqual(parseHash('#/p/%E0%A4%A/script'), { screen: 'projects' });
});
