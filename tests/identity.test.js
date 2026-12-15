import test from 'node:test';
import assert from 'node:assert/strict';
import { createProject } from '../js/core/project.js';
import { generateComic } from '../js/core/generate.js';
import { buildImagePrompt, buildCharacterSheetPrompt, PROMPT_MAX } from '../js/ai/prompts.js';
import { charIdentity, locIdentity } from '../js/ai/identity.js';
import { buildIdentityPrompt, parseIdentities, identityTargets } from '../js/ai/identitygen.js';

const ALI = 'short spiky black hair, brown eyes, light olive skin, 10-year-old boy, slim, red hoodie with a white star and blue jeans, yellow backpack';
const PARK = 'bright green lawns, warm afternoon sunlight, a red wooden bridge over a pond';

function project() {
  return {
    style: 'Manga',
    characters: [
      { id: 'a', name: 'Ali', description: 'qizil kofta kiygan bola', identity: ALI, identitySource: 'qizil kofta kiygan bola' },
      { id: 'b', name: 'Vali', description: 'tall man' },
    ],
    locations: [{ id: 'l', name: 'Park', description: 'city park', identity: PARK, identitySource: 'Park\ncity park' }],
  };
}

test('identity: the exact same identity text is in every panel prompt, early, before the scene', () => {
  const p = project();
  const panels = [
    { scene: 'Ali runs across the park', characterIds: ['a'], locationId: 'l', shot: 'wide' },
    { scene: 'Ali and Vali talk on the bridge', characterIds: ['b', 'a'], locationId: 'l' },
    { scene: 'close view of Ali laughing', characterIds: ['a'], shot: 'close-up' },
  ];
  for (const panel of panels) {
    const prompt = buildImagePrompt(panel, p);
    assert.ok(prompt.includes(ALI), prompt);
    assert.ok(prompt.indexOf(ALI) < prompt.indexOf('Scene:'));
    assert.ok(prompt.indexOf(ALI) < 400, 'identity is near the start, right after the style');
    assert.ok(prompt.length <= PROMPT_MAX);
  }
  assert.ok(buildImagePrompt(panels[0], p).includes(`Location: ${PARK}.`));
  assert.ok(buildCharacterSheetPrompt(p.characters[0], 'Manga').includes(ALI));
});

test('identity: a character without one keeps its old look; a stale identity (description edited) is not used', () => {
  const p = project();
  const prompt = buildImagePrompt({ scene: 'x', characterIds: ['b'] }, p);
  assert.match(prompt, /tall man/);
  p.characters[0].description = 'now a girl in green';
  assert.equal(charIdentity(p.characters[0]), '');
  assert.ok(!buildImagePrompt({ scene: 'x', characterIds: ['a'] }, p).includes(ALI));
  assert.equal(locIdentity(p.locations[0]), PARK);
});

test('identity: the prompt stays within 2000 characters; the scene is trimmed and the identity kept', () => {
  const p = project();
  const long = ALI.slice(0, 280);
  p.characters.push(...[1, 2, 3].map((i) => ({ id: `x${i}`, name: `N${i}`, description: `d${i}`, identity: `${long} ${i}`, identitySource: `d${i}` })));
  const scene = 'The children walk slowly along the river bank under tall trees while birds fly overhead. '.repeat(10);
  const panel = { scene, characterIds: ['a', 'x1', 'x2', 'x3'], locationId: 'l', shot: 'wide' };
  const prompt = buildImagePrompt(panel, p, { style: 'warm golden light', avoid: 'blur' }, 'make it rain');
  assert.ok(prompt.length <= PROMPT_MAX, String(prompt.length));
  assert.ok(prompt.includes(ALI));
  for (const i of [1, 2, 3]) assert.ok(prompt.includes(`${long} ${i}`));
  assert.ok(prompt.includes(PARK));
  assert.match(prompt, /Scene: The children walk/);
  assert.ok(!prompt.includes(scene.trim().slice(0, 500)), 'scene was trimmed');
  assert.match(prompt, /Pure artwork, no lettering/);
  assert.match(prompt, /Change: make it rain\./);
});

test('identity prompt and parse: one JSON call, names stripped, one line, junk ignored', () => {
  const p = project();
  delete p.characters[0].identity;
  const items = identityTargets(p, p.characters, p.locations);
  assert.deepEqual(items.map((x) => x.key), ['C1', 'C2']); // the park already has one
  const prompt = buildIdentityPrompt(items);
  assert.match(prompt, /hair/);
  assert.match(prompt, /signature item/);
  assert.match(prompt, /C1: Ali/);
  const text = 'Sure!\n```json\n{"C1": "Ali: short black hair,\\n brown eyes, \\"red\\" hoodie", "C2": "", "Z9": "x y z"}\n```';
  const got = parseIdentities(text, items);
  assert.equal(got.get('C1'), 'short black hair, brown eyes, red hoodie');
  assert.equal(got.has('C2'), false);
  assert.equal(parseIdentities('{"panels":[]}', items).size, 0);
  assert.equal(parseIdentities('nonsense', items).size, 0);
  assert.ok(parseIdentities(JSON.stringify({ C1: 'word '.repeat(200) }), items).get('C1').length <= 300);
});

function fakeProvider(identityJson) {
  const p = {
    id: 'gemini', name: 'gemini', paid: false, calls: [], textCalls: [],
    isConfigured: () => true,
    async generateText(prompt, opts) {
      p.textCalls.push(prompt);
      if (prompt.startsWith('Write a fixed visual identity')) return identityJson(prompt);
      return opts.json
        ? JSON.stringify({ panels: [{ description: 'Ali walks in the park', scene: 'Ali walks in the park', characters: ['Ali'], location: 'Park', dialogue: [] }, { description: 'Ali sits', scene: 'Ali sits', characters: ['Ali'], location: 'Park', dialogue: [] }] })
        : 'english look';
    },
    async generateImage(prompt) { p.calls.push(prompt); return new Blob(['i'], { type: 'image/png' }); },
  };
  return p;
}
function setup(provider) {
  const pr = createProject('T');
  pr.script = 'story';
  pr.panelCountTarget = 2;
  pr.characters = [{ id: 'c1', name: 'Ali', description: 'boy in red', visual: 'boy in red', visualSource: 'boy in red', seed: 3, refImageId: 'ref' }];
  pr.locations = [{ id: 'l1', name: 'Park', description: 'city park' }];
  let n = 0;
  const opts = {
    settings: { order: ['gemini'], keys: {} }, providers: [provider],
    saveImage: async () => `img${++n}`, loadImage: async () => null, saveProject: async () => {},
    confirmPaid: async () => true, sleep: async () => {},
  };
  return { project: pr, opts };
}
const identityCalls = (p) => p.textCalls.filter((t) => t.startsWith('Write a fixed visual identity')).length;

test('lazy migration: identities are made once on first draw, stored, reused, and used in every panel', async () => {
  const gem = fakeProvider(() => JSON.stringify({ C1: ALI, L1: PARK }));
  const { project: pr, opts } = setup(gem);
  await generateComic(pr, opts);
  assert.equal(identityCalls(gem), 1);
  assert.equal(pr.characters[0].identity, ALI);
  assert.equal(pr.characters[0].identitySource, 'boy in red');
  assert.equal(pr.locations[0].identity, PARK);
  assert.equal(gem.calls.length, 2);
  assert.ok(gem.calls.every((c) => c.includes(ALI) && c.includes(PARK)));
  await generateComic(pr, { ...opts, mode: 'images' });
  assert.equal(identityCalls(gem), 1, 'an existing identity is reused, not regenerated');
  assert.equal(gem.calls.length, 4);
  assert.ok(gem.calls.every((c) => c.includes(ALI)));
});

test('lazy migration: a failed identity call never blocks drawing', async () => {
  const gem = fakeProvider(() => { throw new Error('down'); });
  const { project: pr, opts } = setup(gem);
  const { failed } = await generateComic(pr, opts);
  assert.equal(failed, 0);
  assert.equal(pr.characters[0].identity, undefined);
  assert.ok(gem.calls.every((c) => c.includes('boy in red')));
});
