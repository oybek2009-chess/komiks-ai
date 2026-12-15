import test from 'node:test';
import assert from 'node:assert/strict';
import { nameFromIdea } from '../js/core/uihelpers.js';
import { runSteps, stageLabel, confirmPlan } from '../js/core/comicmath.js';

test('nameFromIdea: trimmed, cut at 40 chars on a word boundary, fallback', () => {
  assert.equal(nameFromIdea('  Mushuk oyga uchadi  '), 'Mushuk oyga uchadi');
  const long = "1000-darajali qahramon qayta tug'ilib, 1-sinfga boradi va hammani hayron qoldiradi";
  const n = nameFromIdea(long);
  assert.ok(n.length <= 41, n);
  assert.equal(n, "1000-darajali qahramon qayta tug'ilib,…");
  assert.equal(nameFromIdea('a'.repeat(60)), `${'a'.repeat(40)}…`);
  assert.equal(nameFromIdea('Line one\nline two'), 'Line one line two');
  assert.equal(nameFromIdea('   '), 'Yangi komiks');
  assert.equal(nameFromIdea(undefined), 'Yangi komiks');
});

test('runSteps: full run (no script) has 4 steps, otherwise fewer', () => {
  assert.deepEqual(runSteps({ script: '' }, 'all'), ['script', 'split', 'characters', 'images']);
  assert.deepEqual(runSteps({ script: 'x' }, 'all'), ['split', 'characters', 'images']);
  assert.deepEqual(runSteps({ script: 'x' }, 'missing'), ['characters', 'images']);
  assert.deepEqual(runSteps({ script: '' }, 'images'), ['characters', 'images']);
});

test('stageLabel: Uzbek uppercase labels with a step counter', () => {
  const steps = ['script', 'split', 'characters', 'images'];
  assert.equal(stageLabel({ stage: 'script', done: 0, total: 1 }, steps), '1/4 SSENARIY YOZILMOQDA');
  assert.equal(stageLabel({ stage: 'split', done: 0, total: 1 }, steps), "2/4 KADRLARGA BO'LINMOQDA");
  assert.equal(stageLabel({ stage: 'characters', done: 1, total: 2 }, steps), '3/4 PERSONAJLAR CHIZILMOQDA');
  assert.equal(stageLabel({ stage: 'images', done: 3, total: 8 }, steps), '4/4 RASMLAR 3/8');
  assert.equal(stageLabel({ stage: 'images', done: 0, total: 1 }, ['characters', 'images']), '2/2 RASMLAR 0/1');
  assert.equal(stageLabel({ stage: 'weird', done: 0, total: 1 }, steps), 'WEIRD');
});

test('confirmPlan: a run that also writes the script says so', () => {
  const project = { script: '', idea: 'g', panelCountTarget: 8, pages: [{ panels: [] }], characters: [] };
  const plan = confirmPlan(project, { askBeforePaid: false, order: [] }, {}, 'all');
  assert.match(plan.message, /^Ssenariy yoziladi va 8 ta rasm chiziladi\./);
});

test('confirmPlan: review mode still warns that existing panels and images are replaced', () => {
  const base = { script: 's', panelCountTarget: 8, reviewBeforeImages: true, characters: [] };
  const withPanels = confirmPlan({ ...base, pages: [{ panels: [{ id: 'p' }] }] }, { order: [] }, {}, 'all');
  assert.match(withPanels.message, /to'xtaydi/);
  assert.match(withPanels.message, /\nMavjud kadrlar va rasmlar qayta yaratiladi\.$/);
  const empty = confirmPlan({ ...base, pages: [{ panels: [] }] }, { order: [] }, {}, 'all');
  assert.doesNotMatch(empty.message, /Mavjud kadrlar/);
});
