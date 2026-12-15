import test from 'node:test';
import assert from 'node:assert/strict';
import { readerView, autoplayNext } from '../js/core/moreopts.js';
import { readerState } from '../js/core/reader.js';

test('reader view: defaults are today\'s reader (slide, black, no auto-play, no number)', () => {
  assert.deepEqual(readerView(undefined), { transition: 'none', background: 'black', autoplayMs: 0, pageNumbers: false });
});

test('reader view: options change the output; reduce motion turns transitions off', () => {
  const r = { transition: 'fade', background: 'blur', autoplay: true, autoplaySecs: 7, pageNumbers: true };
  assert.deepEqual(readerView(r), { transition: 'fade', background: 'blur', autoplayMs: 7000, pageNumbers: true });
  assert.equal(readerView(r, { reduceMotion: true }).transition, 'none');
  assert.equal(readerView({ autoplay: true, autoplaySecs: 99 }).autoplayMs, 20000);
  assert.equal(readerView({ autoplay: false, autoplaySecs: 5 }).autoplayMs, 0);
});

test('auto-play turns to the next page and stops on the last', () => {
  assert.equal(autoplayNext(readerState(3, 0)), 1);
  assert.equal(autoplayNext(readerState(3, 2)), null);
  assert.equal(autoplayNext(readerState(0, 0)), null);
});
