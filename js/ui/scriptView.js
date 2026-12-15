// Script field of the Script screen: a formatted, editable view of the script (KO'RINISH) and
// the raw text (MATN). Every edit in the view rewrites project.script in the clean format
// (scriptdoc.js) and goes through the screen's autosave. Text only: no innerHTML anywhere.
import { parseScriptDoc, serializeScriptDoc } from '../core/scriptdoc.js';
import { el } from './common.js';
import { icon, iconButton } from './icons.js';

const VIEW_KEY = (id) => `komiks:scriptView:${id}`;
const KIND_MENU = [
  ['scene', "Ko'rinish"], ['dialogue', 'Gap'], ['thought', 'Xayol'], ['sfx', 'SFX'], ['caption', 'Izoh'], ['text', 'Matn'],
];
const KIND_LABEL = Object.fromEntries(KIND_MENU);

function loadMode(id) {
  try { return localStorage.getItem(VIEW_KEY(id)) === 'text' ? 'text' : 'view'; } catch { return 'view'; }
}
function storeMode(id, mode) {
  try { localStorage.setItem(VIEW_KEY(id), mode); } catch { /* private mode */ }
}

// A one-line plain-text editor in place (contenteditable plaintext-only where supported).
function editable(tag, className, value, label, onEdit, { placeholder = '' } = {}) {
  const e = el(tag, { className: `sd-edit ${className}`, textContent: value });
  e.contentEditable = 'plaintext-only';
  if (e.contentEditable !== 'plaintext-only') e.contentEditable = 'true';
  e.spellcheck = true;
  e.setAttribute('role', 'textbox');
  e.setAttribute('aria-label', label);
  if (placeholder) e.dataset.placeholder = placeholder;
  e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); e.blur(); } });
  e.addEventListener('paste', (ev) => {
    ev.preventDefault();
    const text = (ev.clipboardData?.getData('text/plain') ?? '').replace(/\s*\n\s*/g, ' ');
    document.execCommand('insertText', false, text);
  });
  e.addEventListener('input', () => onEdit(e.textContent.replace(/\s*\n\s*/g, ' ')));
  return e;
}

// Speaker names end up as "Name: text" labels, so they never hold label punctuation.
const cleanSpeaker = (s) => s.replace(/[:.!?"“”«»]/g, '').replace(/\s+/g, ' ').trim();

// mountScriptField(project, { onChange }) -> { root, textarea, showView(animate), refresh() }
// onChange() is called after project.script changed (the screen saves and updates its CTA).
export function mountScriptField(project, { onChange }) {
  let mode = loadMode(project.id);
  let typingFromEmpty = false; // the empty state keeps the textarea while the user writes
  let doc = parseScriptDoc(project.script);

  const textarea = el('textarea', { rows: 16, value: project.script ?? '', placeholder: 'Ssenariy matni...' });
  textarea.setAttribute('aria-label', 'Ssenariy');
  const view = el('div', { className: 'script-doc' });
  const viewBtn = el('button', { type: 'button', className: 'chip', textContent: "KO'RINISH" });
  const textBtn = el('button', { type: 'button', className: 'chip', textContent: 'MATN' });
  const toggle = el('div', { className: 'seg small sd-toggle', role: 'group' }, viewBtn, textBtn);
  toggle.setAttribute('aria-label', "Ssenariy ko'rinishi");
  const label = el('span', { className: 'sd-label', textContent: 'Ssenariy' });
  const tools = el('div', { className: 'sd-tools-row' }, toggle);
  const root = el('div', { className: 'field script-field' }, el('div', { className: 'sd-head' }, label, tools), view, textarea);

  const has = () => !!project.script?.trim();

  function commit() {
    project.script = serializeScriptDoc(doc);
    textarea.value = project.script;
    onChange();
  }

  function layout() {
    const showView = mode === 'view' && has() && !typingFromEmpty;
    toggle.hidden = !has();
    view.hidden = !showView;
    textarea.hidden = showView;
    viewBtn.setAttribute('aria-pressed', String(showView));
    textBtn.setAttribute('aria-pressed', String(!showView));
  }

  function setMode(next) {
    if (next === 'text') {
      // the raw text holds the clean format (no markdown asterisks)
      if (doc.panels.length || doc.title) {
        const clean = serializeScriptDoc(doc);
        if (clean !== project.script) { project.script = clean; onChange(); }
      }
      textarea.value = project.script ?? '';
    } else {
      doc = parseScriptDoc(project.script);
      drawView(false);
    }
    typingFromEmpty = false;
    mode = next;
    storeMode(project.id, mode);
    layout();
  }
  viewBtn.onclick = () => setMode('view');
  textBtn.onclick = () => setMode('text');

  textarea.addEventListener('input', () => {
    if (!has()) typingFromEmpty = true;
    project.script = textarea.value;
    onChange();
    layout();
  });

  function lineRow(line, list, i) {
    const del = iconButton('trash', "Qatorni o'chirish", { className: 'sd-del', onclick: () => { list.splice(i, 1); commit(); drawView(false); } });
    const text = (cls, ph) => editable('div', cls, line.text ?? '', `${KIND_LABEL[line.kind] ?? 'Matn'} matni`, (v) => { line.text = v; commit(); }, { placeholder: ph });
    const speaker = () => editable('span', 'sd-speaker', line.speaker ?? '', 'Personaj nomi', (v) => { line.speaker = cleanSpeaker(v); commit(); }, { placeholder: 'Personaj' });
    let body;
    if (line.kind === 'scene') {
      body = [el('span', { className: 'sd-ico' }, icon('eye', 16)), text('sd-scene', "Kadrda nima ko'rinadi")];
    } else if (line.kind === 'dialogue') {
      body = [speaker(), text('sd-bubble', 'Gap')];
    } else if (line.kind === 'thought') {
      body = [speaker(), el('div', { className: 'sd-thought' }, el('span', { className: 'sd-cloud', textContent: '☁' }), text('sd-thought-text', 'Xayol'))];
    } else if (line.kind === 'sfx') {
      body = [text('sd-sfx', 'BAM!')];
    } else if (line.kind === 'caption') {
      body = [text('sd-caption', 'Izoh')];
    } else {
      body = [text('sd-text', 'Matn')];
    }
    return el('div', { className: `sd-line sd-${line.kind}-line` }, ...body, del);
  }

  function addLineMenu(list) {
    const menu = el('div', { className: 'sd-menu', hidden: true, role: 'group' });
    menu.setAttribute('aria-label', 'Qator turi');
    const btn = el('button', { type: 'button', className: 'sd-add', textContent: '+ Qator' });
    btn.setAttribute('aria-expanded', 'false');
    btn.onclick = () => { menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden)); };
    for (const [kind, name] of KIND_MENU) {
      menu.append(el('button', { type: 'button', className: 'chip', textContent: name, onclick: () => {
        const line = { kind, text: '' };
        if (kind === 'dialogue' || kind === 'thought') line.speaker = '';
        list.push(line);
        commit();
        drawView(false);
        // focus the new line's first field
        const key = list === doc.intro ? 'intro' : String(doc.panels.findIndex((p) => p.lines === list));
        const rows = view.querySelectorAll(`[data-list="${key}"] .sd-line`);
        rows[rows.length - 1]?.querySelector('.sd-edit')?.focus();
      } }));
    }
    return el('div', { className: 'sd-add-wrap' }, btn, menu);
  }

  function card(title, num, list, i, idx, total) {
    const head = el('div', { className: 'sd-card-head' },
      el('span', { className: 'sd-kadr', textContent: title }),
      num ? el('span', { className: 'sd-num', textContent: num }) : '');
    if (idx != null) {
      const move = (d) => { const [p] = doc.panels.splice(idx, 1); doc.panels.splice(idx + d, 0, p); commit(); drawView(false); };
      head.append(el('span', { className: 'sd-tools' },
        iconButton('up', 'Yuqoriga', { disabled: idx === 0, onclick: () => move(-1) }),
        iconButton('down', 'Pastga', { disabled: idx === total - 1, onclick: () => move(1) }),
        iconButton('trash', "Kadrni o'chirish", { className: 'sd-del', onclick: () => { doc.panels.splice(idx, 1); commit(); drawView(false); } })));
    }
    const c = el('section', { className: 'sd-card' }, head, el('hr', { className: 'sd-rule' }),
      ...list.map((l, k) => lineRow(l, list, k)), addLineMenu(list));
    c.dataset.list = idx == null ? 'intro' : String(idx);
    c.style.setProperty('--i', String(i));
    return c;
  }

  function drawView(animate) {
    const cards = [];
    if (doc.title !== undefined) {
      cards.push(editable('h2', 'sd-title', doc.title, 'Sarlavha', (v) => { doc.title = v; commit(); }, { placeholder: 'Sarlavha' }));
    }
    if (doc.intro?.length) cards.push(card('KIRISH', '', doc.intro, cards.length, null, 0));
    doc.panels.forEach((p, i) => {
      // a chapter heading ("## 1-bob: Nomi") above the panel that opens it; emptied -> removed
      if (p.chapter) cards.push(editable('div', 'sd-chapter', p.chapter, 'Bob sarlavhasi', (v) => { if (v.trim()) p.chapter = v.trim(); else delete p.chapter; commit(); }));
      cards.push(card('KADR', String(i + 1).padStart(2, '0'), p.lines, cards.length, i, doc.panels.length));
    });
    const addPanel = el('button', { type: 'button', className: 'sd-add-panel', textContent: "+ Kadr qo'shish", onclick: () => {
      doc.panels.push({ n: doc.panels.length + 1, lines: [{ kind: 'scene', text: '' }] });
      commit();
      drawView(false);
      view.querySelector('.sd-card:last-of-type .sd-edit')?.focus();
    } });
    view.classList.toggle('sd-anim', !!animate);
    view.replaceChildren(...cards, addPanel);
  }

  drawView(false);
  layout();

  return {
    root,
    textarea,
    addTool(node) { tools.prepend(node); },
    // the raw text (MATN), e.g. before voice input goes in at its cursor
    showText() { if (textarea.hidden) setMode('text'); },
    // after the AI wrote the script: formatted view with the cards animating in
    showView(animate = true) {
      doc = parseScriptDoc(project.script);
      textarea.value = project.script ?? '';
      typingFromEmpty = false;
      mode = 'view';
      storeMode(project.id, mode);
      drawView(animate);
      layout();
    },
  };
}
