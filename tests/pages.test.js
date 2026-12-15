import test from 'node:test';
import assert from 'node:assert/strict';
import { clampPageCount, clampPanelCount } from '../js/core/uihelpers.js';
import { createProject, parseProjectFile, serializeProject, ensurePageCount, normalizeFrame } from '../js/core/project.js';
import { paginate } from '../js/core/layout.js';
import { frameRect, autoFrame, coverRect } from '../js/core/comicmath.js';
import { parsePanels, buildScriptPrompt, buildSplitPrompt } from '../js/ai/prompts.js';
import { generateComic, splitScript } from '../js/core/generate.js';
import { drawPage } from '../js/export/render.js';

// ---- A. page count ----

test('clampPageCount: integer 10..30, default 10', () => {
  assert.equal(clampPageCount(undefined), 10);
  assert.equal(clampPageCount('abc'), 10);
  assert.equal(clampPageCount(3), 10);
  assert.equal(clampPageCount(10), 10);
  assert.equal(clampPageCount('12.4'), 12);
  assert.equal(clampPageCount(30), 30);
  assert.equal(clampPageCount(99), 30);
});

test('clampPanelCount caps at 180', () => {
  assert.equal(clampPanelCount(500), 180);
  assert.equal(clampPanelCount(40), 40);
});

test('createProject: 10 pages, 40 panels by default', () => {
  const p = createProject('T');
  assert.equal(p.pageCountTarget, 10);
  assert.equal(p.panelCountTarget, 40);
});

test('ensurePageCount: old projects derive pageCountTarget >= 10; panels = pages x perPage', () => {
  const old = { panelCountTarget: 8 };
  ensurePageCount(old, 4);
  assert.equal(old.pageCountTarget, 10);
  assert.equal(old.panelCountTarget, 40);
  const big = { panelCountTarget: 60 };
  ensurePageCount(big, 4);
  assert.equal(big.pageCountTarget, 15);
  assert.equal(big.panelCountTarget, 60);
  const six = { pageCountTarget: 12, panelCountTarget: 1 };
  ensurePageCount(six, 6);
  assert.equal(six.pageCountTarget, 12);
  assert.equal(six.panelCountTarget, 72);
  const none = {};
  ensurePageCount(none);
  assert.equal(none.pageCountTarget, 10);
  assert.equal(none.panelCountTarget, 40);
});

test('import: a project without pageCountTarget still imports and gets one', () => {
  const file = JSON.stringify({ format: 'komiks-ai/1', project: { name: 'x', panelCountTarget: 8, pages: [], characters: [] }, images: {} });
  const { project } = parseProjectFile(file);
  assert.equal(project.pageCountTarget, 10);
  const junk = JSON.stringify({ format: 'komiks-ai/1', project: { name: 'x', pageCountTarget: 'lots', pages: [], characters: [] }, images: {} });
  assert.equal(parseProjectFile(junk).project.pageCountTarget, 10);
});

test('paginate with minPages', () => {
  assert.deepEqual(paginate(40, 4), Array(10).fill(4));
  assert.deepEqual(paginate(40, 4, 10), Array(10).fill(4));
  const thirty = paginate(30, 4, 10);
  assert.equal(thirty.length, 10);
  assert.equal(thirty.reduce((a, b) => a + b, 0), 30);
  for (const s of thirty) assert.ok(s >= 2 && s <= 6);
  assert.deepEqual(paginate(12, 4, 10), [2, 2, 2, 2, 2, 2]);
  assert.deepEqual(paginate(9, 4), [5, 4]); // without minPages: unchanged
  for (let n = 2; n <= 180; n++) {
    const sizes = paginate(n, 4, 10);
    assert.equal(sizes.reduce((a, b) => a + b, 0), n);
    assert.ok(sizes.length >= Math.min(10, Math.floor(n / 2)), `${n}: ${sizes}`);
    for (const s of sizes) assert.ok(s >= 2 && s <= 6, `${n}: ${sizes}`);
  }
});

test('parsePanels keeps up to 180 panels', () => {
  const many = (n) => JSON.stringify({ panels: Array.from({ length: n }, (_, i) => ({ description: `d${i}` })) });
  assert.equal(parsePanels(many(200), { characters: [], panelCountTarget: 500 }).length, 180);
  assert.equal(parsePanels(many(60), { characters: [], panelCountTarget: 40 }).length, 40);
});

test('buildScriptPrompt asks for a story long enough for the panels and pages', () => {
  const s = buildScriptPrompt('idea', 'uz', 40, 10);
  assert.match(s, /40 panels/);
  assert.match(s, /10 pages/);
  assert.match(s, /beginning, middle and end/);
});

test('splitScript: consecutive chunks that cover the whole script', () => {
  const paras = Array.from({ length: 9 }, (_, i) => `Paragraph ${i + 1} text.`);
  const script = paras.join('\n\n');
  const chunks = splitScript(script, 3);
  assert.equal(chunks.length, 3);
  assert.deepEqual(chunks.join('\n\n').split(/\n\s*\n/), paras);
  assert.equal(splitScript('one line only. Two sentences here.', 3).length, 2);
});

// Fake text provider: answers each split with exactly the number of panels it asks for.
function splitter() {
  const p = {
    id: 'gemini', name: 'gemini', paid: false, textCalls: [], calls: [],
    isConfigured: () => true,
    async generateText(prompt, opts) {
      p.textCalls.push(prompt);
      if (!opts.json) return 'script';
      const n = Number(/Produce exactly (\d+) panels/.exec(prompt)[1]);
      const k = p.textCalls.length;
      return JSON.stringify({
        characters: [{ name: `Hero${k}`, look: 'a tall man in a red coat' }],
        panels: Array.from({ length: n }, (_, i) => ({ description: `c${k}-p${i + 1}`, characters: ['Hero1'] })),
      });
    },
    async generateImage() { p.calls.push(1); return new Blob(['x'], { type: 'image/png' }); },
  };
  return p;
}

async function runSplit(target, script) {
  const project = createProject('T');
  project.script = script;
  project.panelCountTarget = target;
  project.reviewBeforeImages = true; // stop after the split
  const prov = splitter();
  const progress = [];
  await generateComic(project, {
    settings: { order: ['gemini'], keys: {} }, providers: [prov],
    saveImage: async () => 'i', loadImage: async () => null, saveProject: async () => {},
    onProgress: (e) => progress.push(e), sleep: async () => {},
  });
  return { project, prov, progress };
}

test('chunked split: 40 panels make several split calls, panels in order, 40 total', async () => {
  const script = Array.from({ length: 12 }, (_, i) => `Scene ${i + 1}. Something happens.`).join('\n\n');
  const { project, prov, progress } = await runSplit(40, script);
  assert.ok(prov.textCalls.length >= 3, String(prov.textCalls.length));
  const panels = project.pages.flatMap((pg) => pg.panels);
  assert.equal(panels.length, 40);
  const order = panels.map((p) => p.description.match(/^c(\d+)-p(\d+)$/).slice(1).map(Number));
  for (let i = 1; i < order.length; i++) {
    const [a, b] = order[i - 1], [c, d] = order[i];
    assert.ok(c > a || (c === a && d === b + 1), `${order[i - 1]} -> ${order[i]}`);
  }
  // characters adopted from the first chunk only; later chunks reuse them
  assert.deepEqual(project.characters.map((c) => c.name), ['Hero1']);
  assert.ok(panels.every((p) => p.characterIds.length === 1));
  assert.match(prov.textCalls[1], /Hero1/);
  assert.equal(project.pages.length, 10);
  const splits = progress.filter((e) => e.stage === 'split');
  assert.ok(splits.some((e) => e.message === `split 2/${prov.textCalls.length}`));
});

test('split of <= 16 panels makes exactly one call', async () => {
  const { project, prov } = await runSplit(16, 'A.\n\nB.\n\nC.');
  assert.equal(prov.textCalls.length, 1);
  assert.equal(project.pages.flatMap((pg) => pg.panels).length, 16);
  assert.equal(prov.textCalls[0], buildSplitPrompt({ ...project, characters: [], script: 'A.\n\nB.\n\nC.' }));
});

// ---- B. frameRect ----

test('frameRect equals coverRect at centre / zoom 1', () => {
  for (const [iw, ih, w, h] of [[200, 100, 100, 100], [100, 200, 100, 100], [1024, 1024, 300, 600], [800, 600, 400, 200]]) {
    assert.deepEqual(frameRect(iw, ih, w, h, { x: 0.5, y: 0.5, zoom: 1 }), coverRect(iw, ih, w, h));
  }
  assert.deepEqual(coverRect(200, 100, 100, 100), { sx: 50, sy: 0, sw: 100, sh: 100 });
});

test('frameRect zoom 2 halves the source size', () => {
  const a = frameRect(1000, 1000, 100, 100, { x: 0.5, y: 0.5, zoom: 1 });
  const b = frameRect(1000, 1000, 100, 100, { x: 0.5, y: 0.5, zoom: 2 });
  assert.equal(b.sw, a.sw / 2);
  assert.equal(b.sh, a.sh / 2);
  assert.equal(b.sx, 250);
});

test('frameRect stays inside the image for extreme values', () => {
  for (const f of [{ x: -5, y: 9, zoom: 3 }, { x: 1, y: 0, zoom: 1 }, { x: 0, y: 1, zoom: 99 }, { x: NaN, y: 2, zoom: -1 }]) {
    const r = frameRect(640, 480, 300, 500, f);
    assert.ok(r.sx >= 0 && r.sy >= 0, JSON.stringify(r));
    assert.ok(r.sx + r.sw <= 640 + 1e-9 && r.sy + r.sh <= 480 + 1e-9, JSON.stringify(r));
    assert.ok(r.sw > 0 && r.sh > 0);
  }
});

test('auto frame: upper focus when the crop cuts top and bottom; close-ups 0.42; else centre', () => {
  // a square picture in a wide panel: the crop cuts top and bottom, faces sit in the upper part
  assert.equal(autoFrame(1024, 1024, 800, 400).y, 0.38);
  assert.equal(autoFrame(1024, 1024, 800, 400, 'close-up').y, 0.42);
  assert.equal(autoFrame(1024, 1024, 800, 400, 'extreme-close-up').y, 0.42);
  assert.equal(autoFrame(1024, 1024, 400, 800).y, 0.5); // only the sides are cut
  assert.deepEqual(autoFrame(1024, 768, 400, 800), { x: 0.5, y: 0.5, zoom: 1 });
  // a portrait picture (tall crop of the image) in a square panel
  assert.equal(autoFrame(600, 1200, 500, 500).y, 0.38);
  // frameRect without a frame uses the auto frame
  assert.deepEqual(frameRect(1024, 1024, 800, 400), frameRect(1024, 1024, 800, 400, autoFrame(1024, 1024, 800, 400)));
  assert.deepEqual(frameRect(1024, 1024, 800, 400, undefined, 'close-up'), frameRect(1024, 1024, 800, 400, { x: 0.5, y: 0.42, zoom: 1 }));
});

// ---- C. panel.frame ----

test('normalizeFrame clamps numbers, drops junk', () => {
  assert.deepEqual(normalizeFrame({ x: 0.2, y: 0.9, zoom: 2 }), { x: 0.2, y: 0.9, zoom: 2 });
  assert.deepEqual(normalizeFrame({ x: -1, y: 4, zoom: 10 }), { x: 0, y: 1, zoom: 3 });
  assert.deepEqual(normalizeFrame({ x: 0.5, y: 0.5, zoom: 0.2 }), { x: 0.5, y: 0.5, zoom: 1 });
  for (const bad of [null, 'x', [], { x: 'a', y: 0.5, zoom: 1 }, { x: 0.5, y: 0.5 }, { x: Infinity, y: 0, zoom: 1 }]) {
    assert.equal(normalizeFrame(bad), null, JSON.stringify(bad));
  }
});

test('import validates panel.frame', () => {
  const p = createProject('T');
  p.pages = [{ id: 'g', template: 4, panels: [
    { id: 'a', frame: { x: 2, y: 0.3, zoom: 1.5 } },
    { id: 'b', frame: { x: 'no' } },
    { id: 'c' },
  ] }];
  const { project } = parseProjectFile(serializeProject(p, new Map()));
  const [a, b, c] = project.pages[0].panels;
  assert.deepEqual(a.frame, { x: 1, y: 0.3, zoom: 1.5 });
  assert.equal('frame' in b, false);
  assert.equal('frame' in c, false);
});

test('regenerating a panel image clears its frame', async () => {
  const project = createProject('T');
  project.script = 's';
  project.characters = [];
  project.pages = [{ id: 'g', template: 1, panels: [{ id: 'p1', description: 'd', dialogue: [], imageId: 'old', status: 'done', frame: { x: 0.1, y: 0.2, zoom: 2 } }] }];
  const prov = splitter();
  await generateComic(project, {
    settings: { order: ['gemini'], keys: {} }, providers: [prov], panelIds: ['p1'],
    saveImage: async () => 'new', loadImage: async () => null, saveProject: async () => {}, sleep: async () => {},
  });
  const panel = project.pages[0].panels[0];
  assert.equal(panel.imageId, 'new');
  assert.equal('frame' in panel, false);
});

function mockCtx() {
  const calls = [];
  return new Proxy({}, {
    get(t, k) {
      if (k === 'calls') return calls;
      if (k in t) return t[k];
      return (...a) => { calls.push([k, ...a]); };
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}

test('render.js draws the image through the panel frame', () => {
  const bmp = { width: 1000, height: 1000 };
  const measure = (t, px) => t.length * px * 0.55;
  const draw = (frame) => {
    const ctx = mockCtx();
    drawPage(ctx, { template: 1, panels: [{ id: 'p', imageId: 'i', dialogue: [], ...(frame ? { frame } : {}) }] }, { bitmaps: new Map([['i', bmp]]), measure });
    return ctx.calls.find((c) => c[0] === 'drawImage').slice(2, 6);
  };
  const auto = draw(null);
  const framed = draw({ x: 0, y: 0, zoom: 2 });
  assert.notDeepEqual(framed, auto);
  assert.equal(framed[0], 0);
  assert.equal(framed[1], 0);
});
