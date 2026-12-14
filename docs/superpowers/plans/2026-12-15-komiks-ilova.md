# Komiks AI ilova — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A static browser app (GitHub Pages) where the user writes or AI-generates a script, defines characters/style/locations, and one button produces a full multi-page comic using Gemini → OpenAI → Pollinations with automatic fallback; text bubbles are overlaid by the app.

**Architecture:** Plain ES modules, no build. Pure logic (errors, fallback chain, prompts/parsing, layout, project model, orchestrator) lives in `js/core/` and `js/ai/` and is unit-tested with `node --test` using mocked `fetch`. Browser-only parts (IndexedDB, DOM screens, canvas export) live in `js/store/`, `js/ui/`, `js/export/` and are verified manually in the browser pane.

**Tech Stack:** HTML/CSS/vanilla JS (ES2022 modules), IndexedDB, localStorage, Canvas 2D, jsPDF via CDN (`https://cdn.jsdelivr.net/npm/jspdf@2/dist/jspdf.umd.min.js`), Node 26 `node:test` for tests, `gh` CLI for the repo.

**Spec:** `docs/superpowers/specs/2026-12-15-komiks-ilova-design.md`

## Global Constraints

- No build step, no npm runtime dependencies; app must run by opening via GitHub Pages (relative paths only).
- API keys only in `localStorage`; never written into the repo, project export files, or logs.
- AI image prompts always include: `no text, no letters, no speech bubbles, no captions`.
- UI copy in Uzbek (Latin). Default generation language `uz`.
- Default provider order: `["gemini", "openai", "pollinations"]`; Pollinations always forced last.
- Model names editable in settings; defaults live only in `js/core/defaults.js`.
- Panel templates: 1, 2, 3, 4, 6 panels per page; per-page, default from project.
- Every finished panel image is persisted to IndexedDB immediately (not at end of run).
- Repo: public GitHub repo `komiks-ai` on account `oybek2009-chess`, Pages from `main` / root.

## Review Focus

1. LLM returns panel JSON wrapped in ```` ```json ```` fences or with trailing prose → `parsePanels` must still extract it; truly invalid → clear Uzbek error, no crash. (Task 3)
2. No keys entered at all → Gemini/OpenAI skipped silently, Pollinations used, no paid-confirm dialog. (Task 2, Task 6)
3. Browser tab closed mid-generation → panels finished so far are there on reopen; "Qolganlarini chizish" resumes only missing ones. (Task 6)
4. Long Uzbek dialogue (with `oʻ`, `gʻ`, `'`) → bubble wraps and shrinks font down to a 10px minimum, never overflows panel; renders identically in PNG export. (Task 4, Task 9)
5. Importing a corrupt or foreign `.json` → error message, existing projects untouched. (Task 1)

---

## File Structure

```
index.html                  app shell, tab nav, <main id="view">
css/style.css
js/app.js                   bootstrap, router between screens
js/core/defaults.js         default models, order, styles list, templates
js/core/project.js          project model, export/import validation
js/core/layout.js           page templates → panel rects, aspect helpers
js/core/bubbles.js          bubble text fitting (pure, measure fn injected)
js/ai/errors.js             ProviderError + HTTP classification
js/ai/chain.js              fallback runner
js/ai/prompts.js            prompt builders + panel JSON parser
js/ai/providers/gemini.js
js/ai/providers/openai.js
js/ai/providers/pollinations.js
js/ai/providers/index.js    registry
js/core/generate.js         one-button orchestrator
js/store/db.js              IndexedDB projects + images
js/store/settings.js        localStorage settings
js/ui/*.js                  screens (projects, script, characters, style, comic, settings, dialogs)
js/export/render.js         page → canvas (images + bubbles)
js/export/export.js         PNG / PDF / project JSON download
tests/*.test.js
README.md
```

---

### Task 1: Repo scaffold, defaults, project model

**Files:**
- Create: `index.html`, `css/style.css`, `js/app.js` (empty shell showing "Komiks AI"), `js/core/defaults.js`, `js/core/project.js`, `tests/project.test.js`, `.gitignore`, `package.json` (only `{"type":"module","scripts":{"test":"node --test tests/"}}`)

**Interfaces:**
- Produces:
  - `DEFAULTS = { order, models: {gemini:{text,image}, openai:{text,image}, pollinations:{text,image}}, styles: string[], templates: [1,2,3,4,6], language: 'uz', askBeforePaid: true }`
  - `createProject(name: string) -> Project` where `Project = { id, name, createdAt, updatedAt, idea, script, language, style, locations: [{id,name,description}], characters: [{id,name,description,refImageId|null,seed:number}], defaultTemplate: number, panelCountTarget: number, reviewBeforeImages: boolean, pages: [{id, template, panels: [{id, description, characterIds, locationId|null, dialogue:[{characterId|null, text, kind:'speech'|'thought'|'shout'|'narration', x, y, w, h}], imageId|null, provider|null, status:'empty'|'done'|'error', error|null}]}] }`
  - `serializeProject(project, images: Map<id, dataURL>) -> string` (JSON, `format: "komiks-ai/1"`)
  - `parseProjectFile(text: string) -> {project, images}` — throws `Error("Fayl noto'g'ri formatda")` on bad input; assigns a fresh `id`.

- [ ] **Step 1: Write failing tests** in `tests/project.test.js`: `createProject('Test')` has `pages.length === 1`, `defaultTemplate === 4`, `language === 'uz'`; round-trip `parseProjectFile(serializeProject(p, imgs))` keeps name, characters, images and yields a different id; `parseProjectFile('{')`, `parseProjectFile('{"format":"other"}')` and `parseProjectFile('[]')` each throw `"Fayl noto'g'ri formatda"`.
- [ ] **Step 2:** `node --test tests/` → FAIL (module missing).
- [ ] **Step 3:** Implement `defaults.js` and `project.js`. Default models: Gemini text `gemini-2.5-flash`, image `gemini-2.5-flash-image`; OpenAI text `gpt-4.1-mini`, image `gpt-image-1`; Pollinations text `openai`, image `flux`. (Verify current names against provider docs at build time; adjust defaults only.)
- [ ] **Step 4:** `node --test tests/` → PASS.
- [ ] **Step 5:** `git init`, commit "scaffold and project model".

### Task 2: Provider errors and fallback chain

**Files:** Create `js/ai/errors.js`, `js/ai/chain.js`, `tests/chain.test.js`

**Interfaces:**
- Produces:
  - `class ProviderError extends Error { provider, kind: 'quota'|'auth'|'server'|'network'|'blocked'|'timeout'|'badrequest', retryAfter: number|null }`
  - `classifyHttp(provider, status, bodyText, headers) -> ProviderError` (429→quota, 401/403→auth, 400 with safety/blocked wording→blocked, other 400→badrequest, ≥500→server)
  - `createChain({ providers: Provider[], order: string[], settings, confirmPaid: (provider)=>Promise<boolean>, onSwitch: (from,to,err)=>void, sleep=(ms)=>Promise })` returning `{ run(capability: 'text'|'image', fn: (provider)=>Promise<T>) -> Promise<{value:T, provider:string}>, exhausted: Set<string> }`
- Behavior: providers not `isConfigured(settings)` skipped; Pollinations forced last; on `quota` retry once after `min(retryAfter ?? 5, 20)` s, then mark exhausted; `auth`/`server`/`network`/`timeout` mark exhausted immediately; `blocked`/`badrequest` do **not** exhaust the provider but try next provider for this call only. Exhausted providers stay skipped for the chain's lifetime (sticky → rest of comic moves on). Before first use of a `paid` provider, `await confirmPaid(p)`; false → treat as exhausted. All exhausted → throw `ProviderError` kind of last error with message `"Hech bir xizmat ishlamadi"`.

- [ ] **Step 1: Failing tests** with fake providers: (a) first succeeds → provider `gemini`; (b) gemini 429 twice → one retry (sleep called with 5000) then openai used, and a second `run` goes straight to openai; (c) no keys → only pollinations called, `confirmPaid` never called; (d) `confirmPaid` returns false → openai skipped; (e) gemini `blocked` → openai used for this call, next call tries gemini again; (f) all fail → rejects with "Hech bir xizmat ishlamadi"; (g) order `['pollinations','gemini']` → gemini tried first.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** run → PASS. **Step 5:** commit "fallback chain".

### Task 3: Prompts and panel parsing

**Files:** Create `js/ai/prompts.js`, `tests/prompts.test.js`

**Interfaces:**
- Produces:
  - `buildScriptPrompt(idea: string, language: string, panelCountTarget: number) -> string`
  - `buildSplitPrompt(project) -> string` — asks for JSON only: `{"panels":[{"description": "<English scene>", "characters":["<name>"], "location":"<name>|null", "dialogue":[{"character":"<name>|null","text":"<in project.language>","kind":"speech|thought|shout|narration"}]}]}`, exactly `project.panelCountTarget` panels.
  - `parsePanels(text: string, project) -> Panel[]` — strips code fences / surrounding prose (first `{` … matching last `}`), maps character/location names to ids (case-insensitive; unknown names dropped), assigns default bubble boxes; throws `Error("AI javobini tushunib bo'lmadi")` if no valid panels.
  - `buildImagePrompt(panel, project) -> string` — English; includes style, location description, each present character's description, and the no-text clause from Global Constraints.
  - `buildCharacterSheetPrompt(character, style) -> string`

- [ ] **Step 1: Failing tests:** fenced JSON parses; JSON followed by "Hope this helps" parses; character "ali" maps to character "Ali"; unknown character dropped; `parsePanels('salom')` throws the Uzbek message; `buildImagePrompt` contains `no text` and the character description; split prompt contains the panel count.
- [ ] **Steps 2–5:** run FAIL → implement → PASS → commit "prompts".

### Task 4: Layout and bubble fitting

**Files:** Create `js/core/layout.js`, `js/core/bubbles.js`, `tests/layout.test.js`

**Interfaces:**
- Produces:
  - `PAGE = { width: 1600, height: 2263, margin: 48, gutter: 24 }` (A4 ratio)
  - `panelRects(template: 1|2|3|4|6) -> [{x,y,w,h}]` in page pixels (1: full; 2: stacked; 3: one wide top + two bottom; 4: 2×2; 6: 2×3)
  - `imageSizeFor(rect, provider) -> {width, height, aspect}` — nearest supported: OpenAI `1024x1024|1536x1024|1024x1536`; Gemini aspect strings `1:1|3:4|4:3|16:9|9:16`; Pollinations exact `w,h` scaled so long side = 1024.
  - `fitText(text, box:{w,h}, measure:(text,fontPx)=>number, {max=32,min=10,lineHeight=1.2}) -> {fontPx, lines: string[], overflow: boolean}`

- [ ] **Step 1: Failing tests:** `panelRects(4).length === 4` and rects don't overlap and stay inside margins; `panelRects(6).length === 6`; wide rect → OpenAI `1536x1024`; `fitText` of a 400-char Uzbek string with `oʻ` into 200×80 using `measure = (t,f)=>t.length*f*0.55` returns `fontPx >= 10` and `overflow` only when min reached; short text returns `fontPx === 32`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit "layout and bubble fitting".

### Task 5: Providers

**Files:** Create `js/ai/providers/{gemini,openai,pollinations,index}.js`, `tests/providers.test.js`

**Interfaces:**
- Consumes: `classifyHttp`, `ProviderError` (Task 2); `imageSizeFor` (Task 4).
- Produces: each module default-exports `Provider = { id, name, paid: boolean, isConfigured(settings) -> boolean, generateText(prompt, {settings, json?: boolean, signal}) -> Promise<string>, generateImage(prompt, {settings, refs: Blob[], rect, seed, signal}) -> Promise<Blob> }`; `index.js` exports `PROVIDERS: Record<id, Provider>`.
- Endpoints (verify against current docs; adjust if changed):
  - Gemini: `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, header `x-goog-api-key`; image via `responseModalities:["IMAGE"]`, `imageConfig.aspectRatio`, refs as `inlineData` parts; image result in `candidates[0].content.parts[].inlineData`.
  - OpenAI: text `POST https://api.openai.com/v1/chat/completions`; image without refs `POST /v1/images/generations`, with refs `POST /v1/images/edits` (multipart `image[]`); `Authorization: Bearer`; result `data[0].b64_json`. `paid: true`.
  - Pollinations: image `GET https://image.pollinations.ai/prompt/{encoded}?width&height&seed&model&nologo=true`; text `POST https://text.pollinations.ai/openai`; optional `Authorization: Bearer {token}` when `settings.keys.pollinations` set. `isConfigured` always true. `paid: false`.
  - Every request: 90 s timeout via `AbortSignal.any([signal, AbortSignal.timeout(90000)])` → `timeout` kind; `fetch` TypeError → `network`.

- [ ] **Step 1: Failing tests** with `globalThis.fetch` mocked: Gemini image request has the key header and aspect ratio and returns a Blob from base64; OpenAI with refs hits `/images/edits`; OpenAI 429 → `ProviderError` kind `quota` with `retryAfter` from header; Pollinations URL contains `seed=` and `nologo=true`; Gemini/OpenAI `isConfigured` false with empty key; Gemini response with no image part → kind `blocked`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit "providers".

### Task 6: One-button orchestrator

**Files:** Create `js/core/generate.js`, `tests/generate.test.js`

**Interfaces:**
- Consumes: `createChain` (2), prompts (3), `panelRects`/template (4), `PROVIDERS` (5).
- Produces: `generateComic(project, { settings, providers=PROVIDERS, saveImage:(blob)=>Promise<id>, loadImage:(id)=>Promise<Blob>, saveProject:(p)=>Promise, confirmPaid, onProgress:({stage,done,total,provider,message})=>void, signal, mode: 'all'|'missing'|'images'|'allOneProvider' }) -> Promise<{project, failed: number}>`
- Behavior: stages `script` (only if `project.script` empty and `idea` set) → `split` (unless mode `missing`/`images`) → `characters` (create ref sheet for characters without `refImageId`, via image chain; failure non-fatal) → `images` (sequential; per panel set `imageId`, `provider`, `status`, then `saveProject` immediately) → stop after `split` when `reviewBeforeImages` and mode is `all`. Panels are distributed into pages using `project.defaultTemplate`. `missing` regenerates only `status !== 'done'`. `allOneProvider` uses a chain whose order is just `[project-wide first available provider]`. One chain instance per run (sticky exhaustion). On total failure, remaining panels get `status:'error'` with message; already done panels kept.

- [ ] **Step 1: Failing tests** with fake providers + in-memory save fns: full run yields panels with `status:'done'` across `ceil(n/template)` pages and `saveProject` called after every panel; `reviewBeforeImages:true` stops with no images; provider exhausted at panel 3 → panels 3+ use next provider; all providers failing at panel 2 → panel 1 done, rest `error`, `failed === n-1`; `mode:'missing'` only calls image gen for error panels; empty script and idea → rejects `"Ssenariy yoki g'oya kiriting"`.
- [ ] **Steps 2–5:** FAIL → implement → PASS → commit "generate orchestrator".

### Task 7: Storage + app shell + projects & settings screens

**Files:** Create `js/store/db.js`, `js/store/settings.js`, `js/ui/projects.js`, `js/ui/settings.js`, `js/ui/dialogs.js`; modify `index.html`, `js/app.js`, `css/style.css`

**Interfaces:**
- Produces:
  - `db`: `listProjects() -> Promise<ProjectSummary[]>`, `getProject(id)`, `saveProject(project)` (sets `updatedAt`), `deleteProject(id)` (also its images), `saveImage(blob) -> Promise<id>`, `getImage(id) -> Promise<Blob>`, `imageURL(id) -> Promise<string>` (cached object URL). DB `komiks-ai`, stores `projects`, `images`.
  - `settings`: `loadSettings() -> Settings`, `saveSettings(s)`; `Settings = { keys:{gemini,openai,pollinations}, order, models, language, askBeforePaid }` merged over `DEFAULTS`. localStorage key `komiks-ai:settings`.
  - `dialogs`: `confirmDialog(title, message, okLabel) -> Promise<boolean>`, `toast(message, kind)`.
  - `app.js`: `navigate(screen: 'projects'|'script'|'characters'|'style'|'comic'|'settings', projectId?)`; hash routing `#/p/{id}/{screen}`.
- Screens: Projects (list with Yaratish / Ochish / Nusxa / O'chirish(confirm) / Import .json). Settings (3 key fields, type=password with show toggle, order list with up/down buttons — Pollinations pinned last, model name fields, language select, askBeforePaid checkbox, note "Kalitlar faqat shu brauzerda saqlanadi").

- [ ] **Step 1:** Implement.
- [ ] **Step 2: Manual verify** in browser pane via `npx http-server -p 5173` (or `python -m http.server 5173`): create project, reload → still listed; save settings, reload → kept; delete asks confirm; import of `{` shows "Fayl noto'g'ri formatda" and list unchanged.
- [ ] **Step 3:** `node --test tests/` still PASS. Commit "storage, shell, projects and settings".

### Task 8: Script, characters, style screens

**Files:** Create `js/ui/script.js`, `js/ui/characters.js`, `js/ui/style.js`

**Interfaces:**
- Consumes: db, settings, `createChain`, prompts, `PROVIDERS`.
- Script: idea textarea + "AI bilan yozish" (text chain, `buildScriptPrompt`), script textarea, panel count (1–24, default 8), template select, "Avval kadrlarni ko'rib chiqish" checkbox. Autosave on input (debounced 500 ms).
- Characters: cards with name, description, ref image (upload file → `saveImage`, or "Rasm yaratish" → image chain with `buildCharacterSheetPrompt`), seed shown, delete.
- Style: style select (from `DEFAULTS.styles`) + free text, locations list (name, description).

- [ ] **Step 1:** Implement.
- [ ] **Step 2: Manual verify:** with no keys, "AI bilan yozish" fills script via Pollinations; character upload shows thumbnail after reload; edits persist after reload.
- [ ] **Step 3:** Commit "script, characters, style screens".

### Task 9: Comic screen + generate button + page renderer

**Files:** Create `js/ui/comic.js`, `js/ui/bubbleEditor.js`, `js/export/render.js`

**Interfaces:**
- Consumes: `generateComic` (6), `panelRects`, `fitText` (4), db.
- Produces: `renderPage(page, project, {getImage, scale=1}) -> Promise<HTMLCanvasElement>` used by both screen thumbnails and export.
- UI: big **GENERATSIYA** button. Before run: `confirmDialog` showing image count and, if a configured paid provider is in order and `askBeforePaid`, "OpenAI pullik — taxminan N ta rasm". Progress bar + stage text + Bekor qilish (AbortController). Pages shown as DOM grid using `panelRects` (percent-positioned), each panel: image (`object-fit: cover`), provider badge, buttons Qayta chizish / Tahrir (description + dialogue modal). Bubbles are absolutely positioned divs, draggable + resizable, kind-specific shape (speech: rounded + tail, thought: cloud-ish, shout: jagged, narration: rectangle), text fitted with `fitText`. Page template select per page. After a run with failures: "Qolganlarini chizish" (`mode:'missing'`) and "Hammasini bitta xizmatda qayta chizish" (`allOneProvider`). When stopped for review: "Rasmlarni chizish" (`mode:'images'`).

- [ ] **Step 1:** Implement.
- [ ] **Step 2: Manual verify** (Pollinations only, 4 panels): one click → script split → 4 images with bubbles; drag a bubble, reload → position kept; close tab mid-run, reopen → finished panels present, "Qolganlarini chizish" completes the rest; long Uzbek text shrinks inside the bubble.
- [ ] **Step 3:** Commit "comic screen and generation".

### Task 10: Export (PNG, PDF, project JSON)

**Files:** Create `js/export/export.js`; modify `js/ui/comic.js`, `js/ui/projects.js`

**Interfaces:**
- Consumes: `renderPage` (9), `serializeProject` (1), db.
- Produces: `downloadPagePNG(project, pageIndex)`, `downloadPDF(project)` (lazy-loads jsPDF from CDN; one A4 page per comic page), `downloadProjectJSON(project)`.

- [ ] **Step 1:** Implement; canvas bubble text uses same `fitText` and a font with Uzbek Latin glyphs (`system-ui, "Segoe UI", Arial`).
- [ ] **Step 2: Manual verify:** PNG matches screen (bubbles in same places, `oʻ` renders); PDF has all pages; exported JSON re-imports as a new project with images.
- [ ] **Step 3:** Commit "export".

### Task 11: README and GitHub publish

**Files:** Create `README.md` (Uzbek: what it is, how to get Gemini/OpenAI keys, keys stay in browser, free path not guaranteed, how to run locally)

- [ ] **Step 1:** Write README; `node --test tests/` → PASS.
- [ ] **Step 2:** `gh repo create komiks-ai --public --source . --push`
- [ ] **Step 3:** Enable Pages: `gh api -X POST repos/oybek2009-chess/komiks-ai/pages -f "source[branch]=main" -f "source[path]=/"`
- [ ] **Step 4: Verify:** open `https://oybek2009-chess.github.io/komiks-ai/` in browser pane once deployed; app loads, creating a project works. `git grep -i "sk-\|AIza"` → no matches.
