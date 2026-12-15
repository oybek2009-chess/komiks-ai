import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRng, drawIngredients, rememberIdea, shouldInterceptTab, cleanIdea, POOLS, IDEAS_KEY } from '../js/core/ideaseeds.js';
import { buildIdeaPrompt } from '../js/ai/prompts.js';
import { buildTextBody } from '../js/ai/providers/gemini.js';

test('drawIngredients is deterministic for a fixed seed and draws from the pools', () => {
  const a = drawIngredients(makeRng(12345));
  const b = drawIngredients(makeRng(12345));
  assert.deepEqual(a, b);
  for (const k of ['genre', 'setting', 'protagonist', 'twist', 'tone']) {
    assert.ok(POOLS[k].includes(a[k]), k);
  }
  const seen = new Set();
  for (let s = 1; s <= 40; s++) seen.add(JSON.stringify(drawIngredients(makeRng(s))));
  assert.ok(seen.size > 30, 'different seeds give different ingredients');
});

test('setting pool has Uzbek / Central Asian places', () => {
  const all = POOLS.setting.join(' | ');
  for (const w of ['Samarkand', 'Chorsu', 'Tashkent metro', 'Chimgan', 'caravanserai', 'cotton field', 'Kyzylkum']) {
    assert.ok(all.includes(w), w);
  }
  assert.ok(POOLS.genre.length >= 12);
});

test('rememberIdea: newest first, de-duplicated, capped at 20', () => {
  let list = [];
  for (let i = 0; i < 25; i++) list = rememberIdea(list, `G'oya ${i}`);
  assert.equal(list.length, 20);
  assert.equal(list[0], "G'oya 24");
  list = rememberIdea(list, "  g'oya 10 ");
  assert.equal(list.length, 20);
  assert.equal(list[0], "g'oya 10");
  assert.equal(list.filter((x) => x.toLowerCase().trim() === "g'oya 10").length, 1);
  assert.deepEqual(rememberIdea(['a'], '   '), ['a']);
  assert.deepEqual(rememberIdea('junk', 'x'), ['x']);
  assert.equal(IDEAS_KEY, 'komiks-ai:ideas');
});

test('buildIdeaPrompt contains ingredients, avoid list, seed text and the rules', () => {
  const ingredients = { genre: 'cyberpunk', setting: 'the Chorsu market', protagonist: 'a retired pilot', twist: 'the map is alive', tone: 'bittersweet' };
  const p = buildIdeaPrompt({ language: 'uz', seedText: 'Mushuk va robot', avoid: ['Eski gʻoya bir', 'Eski gʻoya ikki'], ingredients });
  for (const v of Object.values(ingredients)) assert.ok(p.includes(v), v);
  assert.ok(p.includes('Eski gʻoya bir') && p.includes('Eski gʻoya ikki'));
  assert.ok(p.includes('Mushuk va robot'));
  assert.match(p, /Uzbek/);
  assert.match(p, /4-5 sentences/);
  assert.match(p, /named protagonist/i);
  assert.match(p, /twist/i);
  assert.match(p, /chosen one/i);
  const empty = buildIdeaPrompt({ language: 'en', seedText: '', avoid: [], ingredients });
  assert.ok(!/Keep the user's words/.test(empty));
  assert.match(p, /Keep the user's words/);
});

test('shouldInterceptTab', () => {
  assert.equal(shouldInterceptTab({ value: '', aiFilled: false, edited: false, shift: false }), true);
  assert.equal(shouldInterceptTab({ value: '   ', aiFilled: false, edited: true, shift: false }), true);
  assert.equal(shouldInterceptTab({ value: '', aiFilled: false, edited: false, shift: true }), false);
  assert.equal(shouldInterceptTab({ value: 'AI idea', aiFilled: true, edited: false, shift: false }), true);
  assert.equal(shouldInterceptTab({ value: 'AI idea', aiFilled: true, edited: true, shift: false }), false);
  assert.equal(shouldInterceptTab({ value: 'my text', aiFilled: false, edited: true, shift: false }), false);
  assert.equal(shouldInterceptTab({ value: 'AI idea', aiFilled: true, edited: false, shift: true }), false);
});

test('shouldInterceptTab: an untouched AI idea is rerolled by Tab once; the next Tab moves focus on', () => {
  assert.equal(shouldInterceptTab({ value: 'AI idea', aiFilled: true, edited: false, shift: false, rerolls: 0 }), true);
  assert.equal(shouldInterceptTab({ value: 'AI idea 2', aiFilled: true, edited: false, shift: false, rerolls: 1 }), false);
  assert.equal(shouldInterceptTab({ value: '', aiFilled: false, edited: true, shift: false, rerolls: 1 }), true); // emptied: Tab writes again
});

test('cleanIdea strips quotes, labels and caps length', () => {
  assert.equal(cleanIdea('  "Bir kun Aziz..."  '), 'Bir kun Aziz...');
  assert.equal(cleanIdea("G'oya: Salom dunyo"), 'Salom dunyo');
  assert.ok(cleanIdea('x'.repeat(2000)).length <= 1200);
});

test('gemini text body carries temperature only when given', () => {
  assert.equal(buildTextBody('p').generationConfig, undefined);
  assert.equal(buildTextBody('p', false, 1).generationConfig.temperature, 1);
  const j = buildTextBody('p', true, 1).generationConfig;
  assert.equal(j.responseMimeType, 'application/json');
  assert.equal(j.temperature, 1);
});
