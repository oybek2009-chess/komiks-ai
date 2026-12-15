import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readerState, navReader, pageCounter, swipeAction, keyAction, lazyWindow, readAloudQueue,
  pickVoice, clampRate, speechSynthAvailable, canShareFiles, shareSupported, zoomStep,
} from '../js/core/reader.js';

test('reader navigation clamps to the pages and counts from 1', () => {
  let s = readerState(3);
  assert.deepEqual(s, { index: 0, count: 3 });
  assert.equal(pageCounter(s), '1 / 3');
  s = navReader(s, 'prev');
  assert.equal(s.index, 0);
  s = navReader(navReader(s, 'next'), 'next');
  assert.equal(s.index, 2);
  assert.equal(pageCounter(s), '3 / 3');
  assert.equal(navReader(s, 'next').index, 2);
  assert.equal(navReader(s, 'first').index, 0);
  assert.equal(navReader(readerState(5), 'last').index, 4);
  assert.equal(navReader(readerState(5), 3).index, 3);
  assert.equal(navReader(readerState(5), 99).index, 4);
  assert.equal(navReader(readerState(5), -2).index, 0);
  assert.equal(readerState(4, 9).index, 3);
  assert.deepEqual(readerState(0), { index: 0, count: 0 });
  assert.equal(pageCounter(readerState(0)), '0 / 0');
  assert.equal(navReader(s, 'bogus'), s);
});

test('swipes, keys and double-tap zoom map to reader actions', () => {
  assert.equal(swipeAction(-80, 5), 'next');
  assert.equal(swipeAction(80, -10), 'prev');
  assert.equal(swipeAction(30, 0), null); // too short
  assert.equal(swipeAction(-80, 120), null); // mostly vertical
  assert.equal(keyAction('ArrowRight'), 'next');
  assert.equal(keyAction('PageDown'), 'next');
  assert.equal(keyAction(' '), 'next');
  assert.equal(keyAction('ArrowLeft'), 'prev');
  assert.equal(keyAction('PageUp'), 'prev');
  assert.equal(keyAction('Home'), 'first');
  assert.equal(keyAction('End'), 'last');
  assert.equal(keyAction('Escape'), 'close');
  assert.equal(keyAction('a'), null);
  assert.equal(zoomStep(1), 2);
  assert.equal(zoomStep(2), 1);
  assert.equal(zoomStep(3.4), 1);
});

test('webtoon lazy window: pages near the viewport, clamped', () => {
  const g = { pageH: 1000, gap: 20, count: 10, viewportH: 800 };
  assert.deepEqual(lazyWindow({ ...g, scrollTop: 0, margin: 0 }), { first: 0, last: 0 });
  assert.deepEqual(lazyWindow({ ...g, scrollTop: 0 }), { first: 0, last: 1 }); // margin 1 by default
  assert.deepEqual(lazyWindow({ ...g, scrollTop: 900, margin: 0 }), { first: 0, last: 1 });
  assert.deepEqual(lazyWindow({ ...g, scrollTop: 5100 }), { first: 4, last: 6 });
  assert.deepEqual(lazyWindow({ ...g, scrollTop: 99999 }), { first: 8, last: 9 });
  assert.deepEqual(lazyWindow({ ...g, scrollTop: -50, margin: 2 }), { first: 0, last: 2 });
  assert.deepEqual(lazyWindow({ ...g, count: 0, scrollTop: 0 }), { first: 0, last: -1 });
  assert.deepEqual(lazyWindow({ ...g, pageH: 0, scrollTop: 0 }), { first: 0, last: 9 }); // not laid out yet
});

test('read-aloud queue: per panel captions first, then bubbles in reading order', () => {
  const page = {
    panels: [
      {
        dialogue: [
          { text: 'Pastdagi', kind: 'speech', x: 0.1, y: 0.7, w: 0.3, h: 0.2 },
          { text: "O'ngdagi", kind: 'speech', x: 0.6, y: 0.12, w: 0.3, h: 0.2 },
          { text: 'Chapdagi', kind: 'thought', x: 0.05, y: 0.1, w: 0.3, h: 0.2 },
          { text: 'Ertasi kuni', kind: 'caption', x: 0, y: 0.8, w: 1, h: 0.1 },
          { text: '   ', kind: 'speech', x: 0, y: 0, w: 0.2, h: 0.2 },
        ],
      },
      { dialogue: [{ text: 'Shahar uyg\'ondi', kind: 'narration', x: 0, y: 0, w: 1, h: 0.1 }, { text: 'Salom', kind: 'shout' }] },
      { description: 'no lines' },
    ],
  };
  const q = readAloudQueue(page);
  assert.deepEqual(q.map((it) => it.text), ['Ertasi kuni', 'Chapdagi', "O'ngdagi", 'Pastdagi', "Shahar uyg'ondi", 'Salom']);
  assert.deepEqual(q.map((it) => [it.panel, it.line]), [[0, 3], [0, 2], [0, 1], [0, 0], [1, 0], [1, 1]]);
  assert.equal(q[0].caption, true);
  assert.equal(q[1].caption, false);
});

test('read-aloud queue gives page boxes when slots are known', () => {
  const page = { panels: [{ dialogue: [{ text: 'Hi', kind: 'speech', x: 0.5, y: 0.25, w: 0.5, h: 0.5 }] }] };
  const slots = [{ box: { x: 100, y: 200, w: 400, h: 800 } }];
  const [it] = readAloudQueue(page, slots);
  assert.deepEqual(it.box, { x: 300, y: 400, w: 200, h: 400 });
  assert.equal(readAloudQueue(page)[0].box, null);
});

test('voice follows the project language, else the default voice', () => {
  const voices = [
    { name: 'En', lang: 'en-US', default: true },
    { name: 'Ru', lang: 'ru_RU' },
    { name: 'Uz', lang: 'uz-UZ' },
  ];
  assert.equal(pickVoice(voices, 'uz').name, 'Uz');
  assert.equal(pickVoice(voices, 'ru').name, 'Ru');
  assert.equal(pickVoice(voices, 'kk'), null);
  assert.equal(pickVoice([], 'uz'), null);
  assert.equal(pickVoice(undefined, 'uz'), null);
  assert.equal(clampRate(2), 1.5);
  assert.equal(clampRate(0.1), 0.75);
  assert.equal(clampRate('1.25'), 1.25);
  assert.equal(clampRate('x'), 1);
});

test('read aloud is hidden without speechSynthesis', () => {
  function SpeechSynthesisUtterance() {}
  assert.equal(speechSynthAvailable({ speechSynthesis: { speak() {} }, SpeechSynthesisUtterance }), true);
  assert.equal(speechSynthAvailable({ SpeechSynthesisUtterance }), false);
  assert.equal(speechSynthAvailable({ speechSynthesis: {} }), false);
  assert.equal(speechSynthAvailable(undefined), false);
});

test('navigator.share with files is detected', () => {
  const file = new File(['x'], 'a.pdf', { type: 'application/pdf' });
  const phone = { share: async () => {}, canShare: (d) => Array.isArray(d?.files) && d.files.length > 0 };
  assert.equal(canShareFiles(phone, [file]), true);
  assert.equal(shareSupported(phone), true);
  assert.equal(canShareFiles(phone, []), false);
  const noFiles = { share: async () => {}, canShare: (d) => !d.files };
  assert.equal(shareSupported(noFiles), false);
  assert.equal(shareSupported({ share: async () => {} }), false); // no canShare: files unsupported
  assert.equal(shareSupported({ canShare: () => true }), false);
  assert.equal(shareSupported(undefined), false);
  const throws = { share: async () => {}, canShare: () => { throw new Error('x'); } };
  assert.equal(shareSupported(throws), false);
});
