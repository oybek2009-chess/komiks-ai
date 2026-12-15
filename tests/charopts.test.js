import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeCharacterExtras, characterTints, utteranceOptions, voicesFor, charDetails, CHAR_LIMITS,
} from '../js/core/charopts.js';
import { charSource } from '../js/ai/identity.js';
import { identityTargets } from '../js/ai/identitygen.js';
import { readAloudQueue } from '../js/core/reader.js';
import { bubbleLayout, letterStyle } from '../js/core/comicmath.js';
import { parseProjectFile } from '../js/core/project.js';

test('character extras: nothing set stays nothing; junk dropped; numbers clamped', () => {
  const plain = { id: 'a', name: 'Ali', description: 'boy' };
  assert.deepEqual(normalizeCharacterExtras({ ...plain }), plain);
  const c = normalizeCharacterExtras({
    ...plain, voiceURI: 7, voicePitch: 9, voiceRate: 0.1, bubbleColor: 'red', age: '  12 yosh  ', role: 'x'.repeat(200),
  });
  assert.equal('voiceURI' in c, false);
  assert.equal(c.voicePitch, 2);
  assert.equal(c.voiceRate, 0.75);
  assert.equal('bubbleColor' in c, false);
  assert.equal(c.age, '12 yosh');
  assert.equal(c.role.length, CHAR_LIMITS.role);
  const d = normalizeCharacterExtras({ ...plain, voiceURI: 'Google uz', voicePitch: '1.26', voiceRate: 1, bubbleColor: '#FF0000', age: '', role: ' ' });
  assert.equal(d.voiceURI, 'Google uz');
  assert.equal(d.voicePitch, 1.3);
  assert.equal(d.bubbleColor, '#ff0000');
  assert.equal('age' in d, false);
  assert.equal('role' in d, false);
});

test('project import validates the character extras', () => {
  const file = JSON.stringify({ format: 'komiks-ai/1', images: {}, project: { name: 'T', pages: [], characters: [{ id: 'c', name: 'A', voicePitch: 'loud', bubbleColor: '#12345g', age: 5 }] } });
  const c = parseProjectFile(file).project.characters[0];
  assert.equal('voicePitch' in c, false);
  assert.equal('bubbleColor' in c, false);
  assert.equal('age' in c, false);
});

test('age and role feed the identity text only when set', () => {
  const plain = { name: 'Ali', description: 'tall boy' };
  assert.equal(charSource(plain), 'tall boy');
  assert.equal(charDetails(plain), '');
  const set = { ...plain, age: '12', role: 'qahramon' };
  assert.equal(charSource(set), 'tall boy\nYosh: 12\nRol: qahramon');
  assert.equal(identityTargets({ characters: [set], locations: [] })[0].text, 'tall boy (age: 12; role: qahramon)');
  assert.equal(identityTargets({ characters: [plain], locations: [] })[0].text, 'tall boy');
  // an identity made before age/role were set goes stale once they are set
  const made = { ...plain, identity: 'x', identitySource: 'tall boy' };
  assert.equal(identityTargets({ characters: [made], locations: [] }).length, 0);
  assert.equal(identityTargets({ characters: [{ ...made, age: '30' }], locations: [] }).length, 1);
});

test('lettering colour tints only that character\'s speech bubble border', () => {
  const tints = characterTints([{ id: 'a', bubbleColor: '#ff0000' }, { id: 'b' }]);
  assert.deepEqual(tints, { a: '#ff0000' });
  assert.equal(characterTints([{ id: 'b' }]), null);
  const measure = (t, px) => t.length * px * 0.5;
  const style = letterStyle({ letter: { tints } });
  const box = { x: 0.1, y: 0.1, w: 0.4, h: 0.3, text: 'Salom' };
  assert.equal(bubbleLayout({ ...box, kind: 'speech', characterId: 'a' }, 500, 500, measure, { style }).borderInk, '#ff0000');
  assert.equal(bubbleLayout({ ...box, kind: 'speech', characterId: 'b' }, 500, 500, measure, { style }).borderInk, undefined);
  assert.equal(bubbleLayout({ ...box, kind: 'caption', characterId: 'a' }, 500, 500, measure, { style }).borderInk, undefined);
  assert.equal(bubbleLayout({ ...box, kind: 'speech', characterId: 'a' }, 500, 500, measure, {}).borderInk, undefined);
});

const V = [
  { voiceURI: 'ru-1', lang: 'ru-RU', name: 'Ru' }, { voiceURI: 'uz-1', lang: 'uz-UZ', name: 'Uz A' }, { voiceURI: 'uz-2', lang: 'uz_UZ', name: 'Uz B' },
];

test('voices offered are those of the project language', () => {
  assert.deepEqual(voicesFor(V, 'uz').map((v) => v.voiceURI), ['uz-1', 'uz-2']);
  assert.deepEqual(voicesFor(V, 'en'), []);
});

test('read-aloud queue carries the speaker; the speaker\'s voice, pitch and rate go to the utterance', () => {
  const q = readAloudQueue({ panels: [{ dialogue: [{ text: 'Hi', kind: 'speech', characterId: 'a', x: 0, y: 0 }, { text: 'Bir kuni', kind: 'caption', x: 0, y: 0 }] }] });
  assert.equal(q.find((x) => x.text === 'Hi').characterId, 'a');
  assert.equal(q.find((x) => x.caption).characterId, null);
  const chars = [{ id: 'a', voiceURI: 'uz-2', voicePitch: 1.5, voiceRate: 1.2 }];
  const o = utteranceOptions(q.find((x) => x.text === 'Hi'), chars, { voices: V, lang: 'uz', rate: 1.25 });
  assert.equal(o.voice.voiceURI, 'uz-2');
  assert.equal(o.pitch, 1.5);
  assert.equal(o.rate, 1.5);
  // narrator / no settings: today's behaviour (first voice of the language, pitch 1, the reader's rate)
  const n = utteranceOptions(q.find((x) => x.caption), chars, { voices: V, lang: 'uz', rate: 1 });
  assert.deepEqual([n.voice.voiceURI, n.pitch, n.rate], ['uz-1', 1, 1]);
  // a saved voice that this browser lacks falls back to the language voice
  const gone = utteranceOptions({ characterId: 'a' }, [{ id: 'a', voiceURI: 'nope' }], { voices: V, lang: 'uz', rate: 1 });
  assert.equal(gone.voice.voiceURI, 'uz-1');
  assert.equal(utteranceOptions({}, [], { voices: [], lang: 'uz', rate: 1 }).voice, null);
});

test('read-aloud passes the speaker\'s voice, pitch and rate to each utterance', async () => {
  const { createReadAloud } = await import('../js/ui/readAloud.js');
  const spoken = [];
  class U { constructor(t) { this.text = t; } }
  const win = { SpeechSynthesisUtterance: U, speechSynthesis: { cancel() {}, getVoices: () => V, speak(u) { spoken.push(u); } } };
  const queue = [{ text: 'Salom', characterId: 'a' }, { text: 'Bir kuni', characterId: null }];
  const ra = createReadAloud({
    win, lang: 'uz', getQueue: () => queue, onLine() {}, nextPage: () => false, onState() {},
    characters: () => [{ id: 'a', voiceURI: 'uz-2', voicePitch: 0.5, voiceRate: 1.5 }],
  });
  ra.setRate(1);
  ra.play();
  spoken[0].onend();
  assert.equal(spoken[0].voice.voiceURI, 'uz-2');
  assert.equal(spoken[0].pitch, 0.5);
  assert.equal(spoken[0].rate, 1.5);
  assert.equal(spoken[1].voice.voiceURI, 'uz-1');
  assert.equal(spoken[1].pitch, undefined, 'the narrator keeps the default pitch');
  assert.equal(spoken[1].rate, 1);
  ra.dispose();
});
